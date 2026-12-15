import type { Rotina } from "./registro-server";

const horaEmSaoPaulo = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * As rodadas que já deviam ter saído a esta hora (São Paulo): a conferência, às 8h pela Vercel, que pode atrasar até
 * uma hora; e os parados, logo depois das 12h, o prazo da vistagem do dia anterior.
 */
export function rotinasDaHora(agora: Date): Rotina[] {
  const hora = horaEmSaoPaulo.format(agora);
  return [...(hora >= "09:15" ? (["conferencia"] as const) : []), ...(hora >= "12:05" ? (["parados"] as const) : [])];
}
