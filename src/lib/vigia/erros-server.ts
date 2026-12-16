import "server-only";

import { mensagemDosErros, type ErroDeRobo } from "./erros";
import { FONTES, type LinhaDaFonte } from "./fontes-server";
import { enviarAviso, entregue, fecharErros, jaAvisados, reservarErros } from "./registro-server";

/** Lê os erros de todas as fontes (`fontes-server.ts`) e avisa no grupo. Uma fonte que não responde não segura as outras. */

/** Janela lida a cada rodada: cobre o fim de semana prolongado, quando a rodada de 5 em 5 minutos não roda. */
const JANELA_MS = 5 * 24 * 60 * 60_000;
/** Na primeira rodada da vida, só avisa o que é destas horas para cá. */
const PRIMEIRA_RODADA_MS = 24 * 60 * 60_000;
/**
 * Erro do robô do VIOS (agendamento, pasta) sai na hora. Os outros esperam este tempo desde o último aviso: um lote de
 * downloads que falha manda uma mensagem com todos, e não uma a cada 5 minutos.
 */
const ENTRE_AVISOS_MS = 30 * 60_000;

/** Só lê: os erros desde a data, e as fontes que não responderam. */
export async function coletarErros(desde: Date): Promise<{ erros: ErroDeRobo[]; semResposta: string[] }> {
  const respostas = await Promise.allSettled(
    FONTES.map(async (fonte) => {
      const { data, error } = await fonte.consulta(desde.toISOString());
      if (error) throw new Error(error.message);
      return ((data ?? []) as LinhaDaFonte[]).flatMap(fonte.erros);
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
