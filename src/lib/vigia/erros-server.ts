import "server-only";

import { createHash } from "node:crypto";
import { sama } from "@/lib/vistagem/sama";
import { admin } from "@/lib/vistagem/server";
import { mensagemDosErros, processoDaFila, type ErroDeRobo } from "./erros";
import { enviarAviso, entregue, fecharErros, jaAvisados, reservarErros } from "./registro-server";

/**
 * Os erros de todos os robôs e rotinas, de onde cada um guarda. Uma fonte que não responde não segura as outras.
 * Robô novo: acrescente a fonte aqui.
 */

/** Janela lida a cada rodada: cobre o fim de semana prolongado, quando a rodada de 5 em 5 minutos não roda. */
const JANELA_MS = 5 * 24 * 60 * 60_000;
/** Na primeira rodada da vida, só avisa o que é destas horas para cá. */
const PRIMEIRA_RODADA_MS = 24 * 60 * 60_000;
/**
 * Erro do robô do VIOS (agendamento, pasta) sai na hora. Os outros esperam este tempo desde o último aviso: um lote de
 * downloads que falha manda uma mensagem com todos, e não uma a cada 5 minutos.
 */
const ENTRE_AVISOS_MS = 30 * 60_000;
const LIMITE = 1000;

type Linha = Record<string, unknown>;
type Consulta = PromiseLike<{ data: unknown; error: { message: string } | null }>;

const texto = (valor: unknown): string | null => (valor === null || valor === undefined || valor === "" ? null : String(valor));
const impressao = (valor: unknown) => createHash("sha1").update(String(valor)).digest("hex").slice(0, 12);

export const ROBO_POR_OPERACAO: Record<string, string> = {
  criar: "Agendamento no VIOS",
  cancelar: "Cancelamento de tarefa no VIOS",
  prorrogar: "Prorrogação no VIOS",
  redistribuir: "Redistribuição no VIOS",
  abrir_pasta: "Abertura de pasta no VIOS",
  abrir_atendimento: "Abertura de atendimento no VIOS",
  sintese: "Atualização da síntese no VIOS",
};

interface Fonte {
  nome: string;
  consulta: (desde: string) => Consulta;
  erros: (linha: Linha) => ErroDeRobo[];
}

const um = (robo: string, chave: string, linha: Linha, campos: { processo?: unknown; erro: unknown; em: unknown }): ErroDeRobo[] => [
  { chave: `${chave}:${texto(linha.id)}`, robo, processo: texto(campos.processo), erro: texto(campos.erro) ?? "Erro sem descrição.", em: texto(campos.em) },
];

const FONTES: Fonte[] = [
  {
    nome: "fila do VIOS",
    consulta: (desde) =>
      sama().from("vios_agendamentos").select("id, operacao, pasta, erro, tentativas, atualizado_em").eq("status", "erro").eq("simular", false).gte("atualizado_em", desde).order("atualizado_em", { ascending: false }).limit(LIMITE),
    erros: (linha) => {
      // Cancelado pelo próprio Orquestra (a publicação voltou para a Conferência): não é erro.
      if (/^Cancelado antes de o robô/i.test(String(linha.erro ?? ""))) return [];
      const robo = ROBO_POR_OPERACAO[String(linha.operacao)] ?? `VIOS (${linha.operacao})`;
      return [{ chave: `vios:${linha.id}:${linha.tentativas ?? 0}`, robo, processo: processoDaFila(texto(linha.pasta)), erro: texto(linha.erro) ?? "Erro sem descrição.", em: texto(linha.atualizado_em) }];
    },
  },
  {
    // A tarefa que nem chegou à fila do VIOS (as da fila já saem acima).
    nome: "envio da Conferência ao robô",
    consulta: (desde) =>
      admin()
        .from("vistagem_agendamentos")
        .select("id, publicacao_id, envio_erro, envio_atualizado_em, publicacao:vistagem_publicacoes(numero_processo)")
        .eq("envio_status", "erro")
        .is("sama_agendamento_id", null)
        .gte("envio_atualizado_em", desde)
        .limit(LIMITE),
    erros: (linha) => [
      {
        chave: `envio:${linha.id}:${texto(linha.envio_atualizado_em)}`,
        robo: "Envio do agendamento ao robô",
        processo: texto((linha.publicacao as { numero_processo?: string } | null)?.numero_processo),
        erro: texto(linha.envio_erro) ?? "Erro sem descrição.",
        em: texto(linha.envio_atualizado_em),
      },
    ],
  },
  {
    nome: "Fênix",
    consulta: (desde) => sama().from("vios_revisoes_envio").select("id, processo, erro, tentativas, atualizado_em").eq("status", "erro").gte("atualizado_em", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `fenix:${linha.id}:${linha.tentativas ?? 0}`, robo: "Fênix, revisor de peças", processo: processoDaFila(texto(linha.processo)), erro: texto(linha.erro) ?? "Erro sem descrição.", em: texto(linha.atualizado_em) }],
  },
  {
    nome: "Outlook do SAMA",
    consulta: (desde) => sama().from("outlook_sync_logs").select("id, mensagem_erro, sincronizado_em").eq("status", "ERRO").gte("sincronizado_em", desde).limit(LIMITE),
    erros: (linha) => um("Agenda do Outlook no SAMA", "outlook", linha, { erro: linha.mensagem_erro, em: linha.sincronizado_em }),
  },
  {
    nome: "download dos autos",
    consulta: (desde) => admin().from("proc_autos_pedidos").select("id, cnj, erro, tentativas, atualizado_em").eq("status", "erro").gte("atualizado_em", desde).order("atualizado_em", { ascending: false }).limit(LIMITE),
    erros: (linha) => [{ chave: `autos:${linha.id}:${linha.tentativas ?? 0}`, robo: "Download dos autos", processo: processoDaFila(texto(linha.cnj)), erro: texto(linha.erro) ?? "Erro sem descrição.", em: texto(linha.atualizado_em) }],
  },
  {
    nome: "Mala Direta",
    consulta: (desde) =>
      admin().from("mala_direta_itens").select("id, cnj, peca_erro, sharepoint_erro, protocolo_erro, atualizado_em").or("peca_erro.not.is.null,sharepoint_erro.not.is.null,protocolo_erro.not.is.null").gte("atualizado_em", desde).limit(LIMITE),
    erros: (linha) =>
      (["peca_erro", "sharepoint_erro", "protocolo_erro"] as const).flatMap((campo) =>
        linha[campo] ? [{ chave: `mala:${linha.id}:${campo}:${impressao(linha[campo])}`, robo: "Mala Direta", processo: processoDaFila(texto(linha.cnj)), erro: String(linha[campo]), em: texto(linha.atualizado_em) }] : []
      ),
  },
  {
    nome: "Pauta, leitura do PJe",
    consulta: (desde) => admin().from("aud_leituras").select("id, fonte, tribunal, erro, iniciada_em").not("erro", "is", null).gte("iniciada_em", desde).limit(LIMITE),
    erros: (linha) => um("Pauta de Audiências", "pauta", linha, { processo: [texto(linha.fonte)?.toUpperCase(), texto(linha.tribunal)].filter(Boolean).join(" "), erro: linha.erro, em: linha.iniciada_em }),
  },
  {
    nome: "Pauta, convites",
    consulta: (desde) => admin().from("aud_convites").select("id, erro, versao, updated_at").not("erro", "is", null).gte("updated_at", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `convite:${linha.id}:${linha.versao ?? 0}`, robo: "Pauta de Audiências, convite do Outlook", processo: null, erro: String(linha.erro), em: texto(linha.updated_at) }],
  },
  {
    nome: "Pauta, avisos",
    consulta: (desde) => admin().from("aud_avisos").select("id, erro, criado_em").not("erro", "is", null).gte("criado_em", desde).limit(LIMITE),
    erros: (linha) => um("Pauta de Audiências, aviso no WhatsApp", "aviso-pauta", linha, { erro: linha.erro, em: linha.criado_em }),
  },
  {
    nome: "busca no DJEN",
    consulta: (desde) => admin().from("vistagem_djen_buscas").select("id, erro, executada_em").not("erro", "is", null).gte("executada_em", desde).limit(LIMITE),
    erros: (linha) => um("Busca no DJEN", "djen", linha, { erro: linha.erro, em: linha.executada_em }),
  },
  {
    nome: "arquivo da Kurier",
    consulta: (desde) => admin().from("vistagem_kurier_arquivos").select("id, nome_arquivo, erro, updated_at").eq("status", "erro").gte("updated_at", desde).limit(LIMITE),
    erros: (linha) => um("Importação da Kurier", "kurier", linha, { processo: linha.nome_arquivo, erro: linha.erro, em: linha.updated_at }),
  },
  {
    nome: "Central do SharePoint",
    consulta: (desde) => admin().from("vistagem_publicacoes").select("id, numero_processo, central_erro, central_tentativa_em").not("central_erro", "is", null).gte("central_tentativa_em", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `central:${linha.id}:${impressao(linha.central_erro)}`, robo: "Envio para a Central do SharePoint", processo: texto(linha.numero_processo), erro: String(linha.central_erro), em: texto(linha.central_tentativa_em) }],
  },
  {
    nome: "Controle Processual",
    consulta: (desde) => admin().from("proc_sync_execucoes").select("id, origem, erro, iniciado_em").eq("status", "erro").gte("iniciado_em", desde).limit(LIMITE),
    erros: (linha) => um("Atualização do Controle Processual", "processos", linha, { erro: linha.erro, em: linha.iniciado_em }),
  },
  {
    nome: "correções no VIOS",
    consulta: (desde) => admin().from("proc_vios_envios").select("id, ci, erro, atualizado_em").eq("status", "erro").eq("simulado", false).gte("atualizado_em", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `proc-vios:${linha.id}:${impressao(linha.erro)}`, robo: "Correção do processo no VIOS", processo: processoDaFila(texto(linha.ci)), erro: texto(linha.erro) ?? "Erro sem descrição.", em: texto(linha.atualizado_em) }],
  },
];

/** Só lê: os erros desde a data, e as fontes que não responderam. */
export async function coletarErros(desde: Date): Promise<{ erros: ErroDeRobo[]; semResposta: string[] }> {
  const respostas = await Promise.allSettled(
    FONTES.map(async (fonte) => {
      const { data, error } = await fonte.consulta(desde.toISOString());
      if (error) throw new Error(error.message);
      return ((data ?? []) as Linha[]).flatMap(fonte.erros);
    })
  );
  const semResposta: string[] = [];
  const erros = respostas.flatMap((resposta, i) => {
    if (resposta.status === "fulfilled") return resposta.value;
    semResposta.push(FONTES[i].nome);
    console.error(`[vigia] erros de ${FONTES[i].nome}:`, resposta.reason instanceof Error ? resposta.reason.message : resposta.reason);
    return [];
  });
  return { erros, semResposta };
}

export interface RodadaDosErros {
  lidos: number;
  avisados: number;
  semResposta: string[];
  enviado: boolean;
  motivo?: string;
}

/**
 * Avisa no grupo os erros que ainda não saíram. Roda de 5 em 5 minutos (com os lembretes da Pauta) e sempre que a fila
 * do VIOS mexe. Se o WhatsApp não aceitar, a próxima rodada tenta de novo.
 */
export async function avisarErrosDosRobos(agora = new Date()): Promise<RodadaDosErros> {
  const { erros, semResposta } = await coletarErros(new Date(agora.getTime() - JANELA_MS));
  const base = { lidos: erros.length, semResposta };
  const { avisados, ultimoAviso } = erros.length ? await jaAvisados(erros.map((erro) => erro.chave)) : { avisados: new Set<string>(), ultimoAviso: null };
  const novos = erros.filter((erro) => !avisados.has(erro.chave));
  if (!novos.length) return { ...base, avisados: 0, enviado: false };
  const naHora = novos.some((erro) => erro.chave.startsWith("vios:"));
  if (!naHora && ultimoAviso && agora.getTime() - Date.parse(ultimoAviso) < ENTRE_AVISOS_MS) return { ...base, avisados: 0, enviado: false, motivo: "Espera para juntar num aviso só." };
  const corte = agora.getTime() - PRIMEIRA_RODADA_MS;
  // Nenhum aviso até hoje: é a primeira rodada, e o que é antigo entra como já avisado.
  const antigos = ultimoAviso ? new Set<string>() : new Set(novos.filter((erro) => !erro.em || Date.parse(erro.em) < corte).map((erro) => erro.chave));
  const reservados = await reservarErros(
    novos.map((erro) => ({ chave: erro.chave, robo: erro.robo, processo: erro.processo, detalhe: erro.erro, ocorridoEm: erro.em })),
    agora,
    antigos
  );
  const mensagem = mensagemDosErros(novos.filter((erro) => reservados.has(erro.chave)), agora);
  if (!mensagem) return { ...base, avisados: 0, enviado: false };
  const envio = await enviarAviso(mensagem);
  await fecharErros(reservados, entregue(envio));
  return { ...base, avisados: reservados.size, enviado: envio.enviado, ...(envio.motivo ? { motivo: envio.motivo } : {}) };
}
