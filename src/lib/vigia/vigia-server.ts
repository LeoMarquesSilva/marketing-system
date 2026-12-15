import "server-only";

import { hojeEmSaoPaulo } from "@/lib/vistagem/server";
import { rodarConferencia } from "./conferencia-server";
import { avisarErrosDosRobos, type RodadaDosErros } from "./erros-server";
import { rodarParados } from "./parados-server";
import { reenviarRodadas, rodadasDoDia } from "./registro-server";
import { rotinasDaHora } from "./rotinas";

export interface VigiaDeSempre {
  erros: RodadaDosErros | null;
  reenviadas: number;
  rodadas: string[];
}

const mensagemDe = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

/**
 * O vigia que roda junto com rotinas que já existem (de 5 em 5 minutos nos dias úteis): avisa os erros novos de
 * qualquer robô, reenvia o que não saiu no WhatsApp e faz a rodada do dia que o agendador da Vercel não fez. Nunca
 * lança: não pode atrapalhar quem o chama.
 */
export async function vigiar(opcoes: { rodadasDoDia?: boolean } = {}, agora = new Date()): Promise<VigiaDeSempre> {
  const resultado: VigiaDeSempre = { erros: null, reenviadas: 0, rodadas: [] };
  const falhou = (oQue: string) => (erro: unknown) => console.error(`[vigia] ${oQue}:`, mensagemDe(erro));
  resultado.erros = await avisarErrosDosRobos(agora).catch((erro) => (falhou("erros dos robôs")(erro), null));
  if (!opcoes.rodadasDoDia) return resultado;
  try {
    // Inclui a conferência do fim de semana: a rodada de 5 minutos só volta na segunda.
    resultado.reenviadas = await reenviarRodadas(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(agora.getTime() - 3 * 24 * 60 * 60_000)));
    const feitas = await rodadasDoDia(hojeEmSaoPaulo());
    for (const rotina of rotinasDaHora(agora).filter((item) => !feitas.has(item))) {
      const rodada = await (rotina === "parados" ? rodarParados() : rodarConferencia());
      if (!rodada.jaRodou) resultado.rodadas.push(rotina);
    }
  } catch (erro) {
    falhou("rodadas do dia")(erro);
  }
  return resultado;
}
