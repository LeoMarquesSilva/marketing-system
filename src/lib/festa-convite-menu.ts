/**
 * Item "Convites da festa" no menu e aviso na tela inicial. Sem dependências: o menu inteiro importa daqui.
 * Quem vê: admins e quem é responsável (remetente) por algum convite; some sozinho depois da festa.
 */

/** Tela de envio dos remetentes (com login). */
export const CONVITES_FESTA_PATH = "/convites-festa";

/** Fim do dia da festa (17/12/2026, 23h59 em Brasília): depois disso o item e o aviso somem. */
export const CONVITES_FESTA_MENU_ATE = "2026-12-18T03:00:00Z";

export function convitesFestaNoMenu(now: Date = new Date()): boolean {
  return now.getTime() < Date.parse(CONVITES_FESTA_MENU_ATE);
}

/** O que o menu precisa saber da pessoa logada. */
export interface ConvitesResumo {
  /** É responsável (remetente) por pelo menos um convite. */
  sender: boolean;
  /** Convites dela prontos para enviar: com celular, sem envio e sem resposta. */
  ready: number;
}

/** Evento do navegador com o resumo novo (a tela de convites avisa o menu depois de carregar ou enviar). */
export const CONVITES_RESUMO_EVENT = "festa-convites:resumo";

/** Convite que ainda espera o envio do responsável. */
export function awaitingSend(invite: { phoneKind: string; sentAt: string | null; attending: boolean | null }): boolean {
  return invite.phoneKind === "celular" && !invite.sentAt && invite.attending === null;
}
