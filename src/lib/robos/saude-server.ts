import "server-only";

import { enviarNoGrupoDeOperacoesLegais } from "@/lib/vistagem/aviso-erro-robo-server";
import { admin } from "@/lib/vistagem/server";
import { mensagemDosEventos, proximoEstado, verificacaoDaResposta, type EventoDoRobo, type RoboVigiado, type Verificacao } from "./saude";

const TEMPO_LIMITE_MS = 8_000;

/** O destino do aviso pode ser trocado por esta variável (número com DDI ou id @g.us); "off" desliga. */
const VARIAVEL_DO_DESTINO = "ROBOS_FORA_DO_AR_WHATSAPP";

interface LinhaDoRobo {
  servico: string;
  nome: string;
  url: string;
  falhas: number;
  fora_desde: string | null;
  ultimo_erro: string | null;
  avisado_em: string | null;
}

async function verificar(url: string): Promise<Verificacao> {
  try {
    const resposta = await fetch(url, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
    await resposta.body?.cancel().catch(() => undefined);
    return verificacaoDaResposta(resposta.status);
  } catch (erro) {
    const tempo = erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError");
    return { ok: false, erro: tempo ? `sem resposta em ${TEMPO_LIMITE_MS / 1000} s` : "sem conexão" };
  }
}

export interface ResultadoDosRobos {
  verificados: number;
  fora: string[];
  eventos: EventoDoRobo["tipo"][];
  /** O texto do aviso da rodada (null: nada a avisar). */
  mensagem: string | null;
  aviso: { enviado: boolean; desligado?: boolean; motivo?: string } | null;
}

/**
 * Confere se os robôs ativos da tabela robos_saude respondem e avisa no WhatsApp de Operações Legais quem caiu e quem
 * voltou. Se o aviso não sair, o estado de quem tinha evento não é gravado: a próxima rodada tenta de novo.
 */
export async function verificarRobos(agora = new Date()): Promise<ResultadoDosRobos> {
  const db = admin();
  const { data, error } = await db
    .from("robos_saude")
    .select("servico, nome, url, falhas, fora_desde, ultimo_erro, avisado_em")
    .eq("ativo", true)
    .order("servico");
  if (error) throw new Error(`robos_saude: ${error.message}`);
  const linhas = (data ?? []) as LinhaDoRobo[];

  const verificacoes = await Promise.all(linhas.map((linha) => verificar(linha.url)));
  const passos = linhas.map((linha, i) => {
    const robo: RoboVigiado = {
      servico: linha.servico,
      nome: linha.nome,
      falhas: linha.falhas,
      foraDesde: linha.fora_desde,
      ultimoErro: linha.ultimo_erro,
      avisadoEm: linha.avisado_em,
    };
    return { linha, ...proximoEstado(robo, verificacoes[i], agora) };
  });

  const eventos = passos.flatMap((passo) => (passo.evento ? [passo.evento] : []));
  const texto = mensagemDosEventos(eventos, agora);
  const aviso = texto ? await enviarNoGrupoDeOperacoesLegais(texto, VARIAVEL_DO_DESTINO) : null;
  const entregue = !aviso || aviso.enviado || Boolean(aviso.desligado);

  const gravar = passos
    .filter((passo) => !passo.evento || entregue)
    .map(({ linha, estado }) => ({
      servico: linha.servico,
      nome: linha.nome,
      url: linha.url,
      falhas: estado.falhas,
      fora_desde: estado.foraDesde,
      ultimo_erro: estado.ultimoErro,
      avisado_em: estado.avisadoEm,
      verificado_em: agora.toISOString(),
    }));
  if (gravar.length) {
    const { error: erroAoGravar } = await db.from("robos_saude").upsert(gravar, { onConflict: "servico" });
    if (erroAoGravar) throw new Error(`robos_saude: ${erroAoGravar.message}`);
  }

  return {
    verificados: linhas.length,
    fora: passos.filter((passo) => passo.estado.falhas > 0).map((passo) => passo.linha.servico),
    eventos: eventos.map((evento) => evento.tipo),
    mensagem: texto,
    aviso,
  };
}
