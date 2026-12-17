import "server-only";

import { registrarFalhaDaRotina } from "@/lib/vigia/rotina-com-falha";
import { esperaQuemVistou, type PublicacaoDevolvida } from "@/lib/vistagem/devolucao-aviso";
import { admin, falhou } from "@/lib/vistagem/server";
import { idDaContaMicrosoft } from "@/lib/microsoft-mail";
import { chatPrivado, lerConfiguracaoDoTeams, mensagemDoTeams, type ConfiguracaoDoTeams, type ResultadoDoEnvio } from "./avisos-teams";

/**
 * Aviso no chat privado do Teams. O ORQESTRAI põe o aviso na fila (tabela avisos_teams) e chama o n8n, que retira a
 * fila, manda com a conta conectada lá e devolve o resultado (rota /api/cron/avisos-teams). O chamado não leva
 * conteúdo nenhum: quem descobrir o endereço só consegue fazer o n8n olhar a fila.
 */

export const ROTINA = "Aviso no Teams";
const TENTATIVAS = 3;
const MINUTO = 60_000;
/** O n8n retira e responde em segundos; passado isto, o aviso retirado ficou sem resposta. */
const ESPERA_DA_RESPOSTA = 10 * MINUTO;
const LIMITE_DA_CHAMADA_MS = 5_000;

const mensagemDe = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));
/** Antes da migração 20261217120000 a tabela não existe: o Teams está desligado, não quebrado. */
const semTabela = (mensagem: string) => /avisos_teams/.test(mensagem) && /does not exist|could not find/i.test(mensagem);

async function configuracaoDoTeams(): Promise<ConfiguracaoDoTeams | null> {
  const { data, error } = await admin().from("vistagem_configuracoes").select("valor").eq("chave", "avisosNoTeams").maybeSingle();
  if (error) falhou("ler a configuração do Teams", error);
  return lerConfiguracaoDoTeams((data as { valor: unknown } | null)?.valor);
}

async function chamarN8n(endereco: string): Promise<void> {
  const resposta = await fetch(endereco, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(LIMITE_DA_CHAMADA_MS) });
  if (!resposta.ok) throw new Error(`O n8n respondeu ${resposta.status}. O fluxo do Teams está ligado?`);
}

export interface PedidoDeAviso {
  /** Única por aviso: repetir a chave não manda de novo. */
  chave: string;
  /** `users.id` de quem recebe. */
  userId: string;
  publicacaoId: string;
  aviso: { title: string; body: string; url: string };
  validadeHoras?: number;
}

/**
 * Põe o aviso na fila e chama o n8n. Nunca lança: o aviso não pode derrubar o que a pessoa acabou de fazer. Se o n8n
 * não atender, o aviso fica na fila e a rodada de 5 minutos chama de novo.
 */
export async function avisarNoTeams(pedido: PedidoDeAviso): Promise<{ naFila: boolean; motivo?: string }> {
  try {
    const configuracao = await configuracaoDoTeams();
    if (!configuracao) return { naFila: false, motivo: "o Teams está desligado" };
    if (configuracao.somentePara && !configuracao.somentePara.includes(pedido.userId)) return { naFila: false, motivo: "a pessoa está fora do teste" };
    const { data, error } = await admin()
      .from("avisos_teams")
      .upsert(
        {
          chave: pedido.chave,
          user_id: pedido.userId,
          publicacao_id: pedido.publicacaoId,
          html: mensagemDoTeams(pedido.aviso),
          vence_em: new Date(Date.now() + (pedido.validadeHoras ?? 24) * 60 * MINUTO).toISOString(),
        },
        { onConflict: "chave", ignoreDuplicates: true }
      )
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) return { naFila: false, motivo: "este aviso já tinha entrado na fila" };
    await chamarN8n(configuracao.chamada).catch((erro) => console.error("[avisos no Teams] chamar o n8n:", mensagemDe(erro)));
    return { naFila: true };
  } catch (erro) {
    const mensagem = mensagemDe(erro);
    if (semTabela(mensagem)) return { naFila: false, motivo: "o Teams está desligado" };
    console.error("[avisos no Teams]", mensagem);
    await registrarFalhaDaRotina(ROTINA, erro);
    return { naFila: false, motivo: mensagem };
  }
}

interface NaFila {
  id: string;
  user_id: string;
  publicacao_id: string | null;
  html: string;
  criado_em: string;
  vence_em: string;
  tentativas: number;
  retirado_em: string | null;
}

async function lerFila(): Promise<NaFila[]> {
  const { data, error } = await admin()
    .from("avisos_teams")
    .select("id, user_id, publicacao_id, html, criado_em, vence_em, tentativas, retirado_em")
    .is("enviado_em", null)
    .is("encerrado_em", null)
    .order("criado_em", { ascending: true })
    .limit(50);
  if (error) falhou("ler a fila do Teams (avisos_teams)", error);
  return (data ?? []) as NaFila[];
}

async function encerrar(id: string, erro: string, agora: Date): Promise<void> {
  const { error } = await admin().from("avisos_teams").update({ encerrado_em: agora.toISOString(), erro }).eq("id", id).is("enviado_em", null);
  if (error) falhou("encerrar o aviso do Teams", error);
}

export interface AvisoParaMandar {
  id: string;
  chat: ReturnType<typeof chatPrivado>;
  mensagem: { body: { contentType: "html"; content: string } };
}

/**
 * O que o n8n deve mandar agora. Confere de novo antes de entregar: se a pessoa já vistou, o aviso sai da fila sem
 * mandar. Cada aviso é reservado no banco, então dois chamados ao mesmo tempo não mandam em dobro.
 */
export async function retirarAvisosDoTeams(agora = new Date()): Promise<AvisoParaMandar[]> {
  const configuracao = await configuracaoDoTeams();
  if (!configuracao) return [];
  // Retirado sem resposta não volta: pode ter saído, e a pessoa receberia de novo. Quem fecha é a rodada de 5 minutos.
  const fila = (await lerFila()).filter((aviso) => !aviso.retirado_em);
  if (!fila.length) return [];

  const db = admin();
  const publicacoes = fila.map((aviso) => aviso.publicacao_id).filter((id): id is string => Boolean(id));
  const [achadas, pessoas, remetenteId] = await Promise.all([
    db.from("vistagem_publicacoes").select("id, status, vistado_por, revistado_por, revistado_em, reaberta_em, transferido_em, devolvido_em").in("id", publicacoes),
    db.from("users").select("id, email, is_active").in("id", [...new Set(fila.map((aviso) => aviso.user_id))]),
    idDaContaMicrosoft(configuracao.remetente),
  ]);
  if (achadas.error) falhou("conferir as vistagens devolvidas", achadas.error);
  if (pessoas.error) falhou("carregar quem recebe no Teams", pessoas.error);
  const pendentes = new Set(((achadas.data ?? []) as PublicacaoDevolvida[]).filter(esperaQuemVistou).map((publicacao) => publicacao.id));
  const porId = new Map(((pessoas.data ?? []) as { id: string; email: string | null; is_active: boolean | null }[]).map((pessoa) => [pessoa.id, pessoa]));

  const paraMandar: AvisoParaMandar[] = [];
  for (const aviso of fila) {
    const pessoa = porId.get(aviso.user_id);
    if (new Date(aviso.vence_em) <= agora) await encerrar(aviso.id, "venceu antes de sair", agora);
    else if (aviso.publicacao_id && !pendentes.has(aviso.publicacao_id)) await encerrar(aviso.id, "não precisa mais: já foi vistada de novo", agora);
    else if (!pessoa?.email || pessoa.is_active === false) await encerrar(aviso.id, "a pessoa não está mais ativa", agora);
    else {
      let destinatarioId: string;
      try {
        destinatarioId = await idDaContaMicrosoft(pessoa.email);
      } catch (erro) {
        // Uma conta que não se acha não pode segurar o aviso dos outros.
        await encerrar(aviso.id, mensagemDe(erro), agora);
        await registrarFalhaDaRotina(ROTINA, erro);
        continue;
      }
      if (destinatarioId === remetenteId) {
        await encerrar(aviso.id, "é a própria conta que manda os avisos", agora);
        continue;
      }
      const { data, error } = await db
        .from("avisos_teams")
        .update({ retirado_em: agora.toISOString(), tentativas: aviso.tentativas + 1 })
        .eq("id", aviso.id)
        .is("retirado_em", null)
        .select("id");
      if (error) falhou("reservar o aviso do Teams", error);
      if (data?.length) paraMandar.push({ id: aviso.id, chat: chatPrivado(remetenteId, destinatarioId), mensagem: { body: { contentType: "html", content: aviso.html } } });
    }
  }
  return paraMandar;
}

/** O resultado que o n8n devolve. Recusa volta para a fila até 3 tentativas; depois disso o vigia avisa no grupo. */
export async function registrarEnviosDoTeams(resultados: ResultadoDoEnvio[], agora = new Date()): Promise<{ enviados: number; falhas: number }> {
  const db = admin();
  const total = { enviados: 0, falhas: 0 };
  for (const resultado of resultados) {
    const { data, error } = await db.from("avisos_teams").select("tentativas").eq("id", resultado.id).is("enviado_em", null).maybeSingle();
    if (error) falhou("ler o aviso do Teams", error);
    const aviso = data as { tentativas: number } | null;
    if (!aviso) continue;
    const desistir = !resultado.ok && aviso.tentativas >= TENTATIVAS;
    const mudanca = resultado.ok
      ? { enviado_em: agora.toISOString(), encerrado_em: null, erro: null }
      : { retirado_em: null, erro: resultado.erro, ...(desistir ? { encerrado_em: agora.toISOString() } : {}) };
    const { error: erroGravar } = await db.from("avisos_teams").update(mudanca).eq("id", resultado.id);
    if (erroGravar) falhou("gravar o resultado do Teams", erroGravar);
    if (resultado.ok) total.enviados += 1;
    else total.falhas += 1;
    if (desistir) await registrarFalhaDaRotina(ROTINA, `A mensagem não saiu depois de ${TENTATIVAS} tentativas: ${resultado.erro}`);
  }
  return total;
}

/**
 * Rodada de 5 minutos: chama o n8n de novo se sobrou aviso na fila e fecha o que ele retirou e não respondeu. Com a
 * fila vazia é uma consulta só.
 */
export async function cobrarAvisosDoTeams(agora = new Date()): Promise<{ naFila: number; semResposta: number }> {
  const parado = { naFila: 0, semResposta: 0 };
  let fila: NaFila[];
  try {
    fila = await lerFila();
  } catch (erro) {
    if (semTabela(mensagemDe(erro))) return parado;
    throw erro;
  }
  if (!fila.length) return parado;
  const semResposta = fila.filter((aviso) => aviso.retirado_em && agora.getTime() - new Date(aviso.retirado_em).getTime() > ESPERA_DA_RESPOSTA);
  for (const aviso of semResposta) await encerrar(aviso.id, "o n8n retirou e não disse se mandou", agora);
  if (semResposta.length) await registrarFalhaDaRotina(ROTINA, "O n8n retirou a mensagem da fila e não disse se mandou. Confira a última execução do fluxo.");

  const esperando = fila.filter((aviso) => !aviso.retirado_em);
  const configuracao = esperando.length ? await configuracaoDoTeams() : null;
  if (configuracao) {
    try {
      await chamarN8n(configuracao.chamada);
    } catch (erro) {
      await registrarFalhaDaRotina(ROTINA, erro);
    }
  }
  return { naFila: esperando.length, semResposta: semResposta.length };
}
