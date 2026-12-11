/**
 * Aviso por e-mail de contrato perto do fim: quando faltam 60 dias (ou menos) para o fim do
 * período atual de um contrato vigente, o Felipe e o Financeiro recebem um e-mail, uma vez por
 * período. Contrato que renova sozinho conta o fim do período corrente (a mesma conta da tela),
 * e cada renovação gera um aviso novo. Pedido do usuário em 11/12/2026.
 */

import { buildNotificationEmail } from "@/lib/notifications/email";
import { currentTermEnd, daysBetween, formatShortDate, graceEnd, graceSummary, noticeDeadline } from "./alerts";
import { FACILITIES_CONTRACTS_PATH, VALUE_PERIOD_LABEL, type SupplierContract } from "./types";

/** Quantos dias antes do fim o e-mail sai. */
export const CONTRACT_EXPIRY_EMAIL_DAYS = 60;

/** Quem recebe o aviso. */
export const CONTRACT_EXPIRY_RECIPIENTS = ["felipe@bismarchipires.com.br", "financeiro@bismarchipires.com.br"];

export type ExpiryContract = Pick<
  SupplierContract,
  | "id"
  | "title"
  | "status"
  | "start_date"
  | "end_date"
  | "auto_renew"
  | "renewal_months"
  | "notice_days"
  | "grace_months"
  | "grace_penalty_value"
  | "grace_penalty_kind"
  | "value"
  | "value_period"
> & {
  supplierName: string;
  responsibleName: string | null;
};

export interface ExpiryWarning {
  contract: ExpiryContract;
  /** Fim do período atual (o que o e-mail anuncia). */
  termEnd: string;
  daysLeft: number;
  /** Último dia para avisar o fornecedor, quando há aviso prévio. */
  noticeDeadline: string | null;
}

/** Chave do envio: um e-mail por contrato e por fim de período. */
export function expiryKey(contractId: string, termEnd: string): string {
  return `${contractId}:${termEnd}`;
}

/** Contratos vigentes que entraram na janela de 60 dias e ainda não receberam o aviso deste período. */
export function contractsToWarn(contracts: ExpiryContract[], alreadySent: Set<string>, today: string): ExpiryWarning[] {
  return contracts
    .flatMap((contract) => {
      if (contract.status !== "vigente") return [];
      const termEnd = currentTermEnd(contract, today);
      if (!termEnd) return [];
      const daysLeft = daysBetween(today, termEnd);
      if (daysLeft < 0 || daysLeft > CONTRACT_EXPIRY_EMAIL_DAYS) return [];
      if (alreadySent.has(expiryKey(contract.id, termEnd))) return [];
      return [{ contract, termEnd, daysLeft, noticeDeadline: noticeDeadline(contract, today) }];
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function daysText(days: number): string {
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  return `daqui a ${days} dias`;
}

/** O que fazer com o prazo de aviso prévio, em uma frase. */
function noticeSentence(warning: ExpiryWarning, today: string): string {
  const { contract, noticeDeadline: deadline } = warning;
  const renewal = contract.renewal_months ? ` por mais ${contract.renewal_months} ${contract.renewal_months === 1 ? "mês" : "meses"}` : "";
  if (contract.auto_renew) {
    if (!deadline) return `Ele renova sozinho${renewal}. O prazo de aviso prévio não está preenchido no ORQESTRAI.`;
    if (deadline < today) {
      return `Ele renova sozinho${renewal}: o prazo para avisar o fornecedor (${contract.notice_days} dias antes) terminou em ${formatShortDate(deadline)}.`;
    }
    return `Ele renova sozinho${renewal}. Para não renovar, é preciso avisar o fornecedor até ${formatShortDate(deadline)} (aviso prévio de ${contract.notice_days} dias).`;
  }
  if (deadline && deadline >= today) {
    return `Ele não renova sozinho. Se não for continuar, avise o fornecedor até ${formatShortDate(deadline)} (aviso prévio de ${contract.notice_days} dias); para continuar, é preciso renovar.`;
  }
  return "Ele não renova sozinho: decida se vai renovar, renegociar ou encerrar.";
}

export function buildContractExpiryEmail(warning: ExpiryWarning, today: string): { subject: string; html: string } {
  const { contract, termEnd, daysLeft, noticeDeadline: deadline } = warning;
  const end = formatShortDate(termEnd);
  // Carência só interessa enquanto vale: depois dela, sair não tem multa por permanência.
  const grace = graceEnd(contract);
  const graceLine = contract.grace_months && (!grace || grace >= today) ? `Carência: ${graceSummary(contract)}` : null;
  const items = [
    `Fornecedor: ${contract.supplierName}`,
    `Contrato: ${contract.title}`,
    `Fim do período: ${end} (${daysLeft === 0 ? "hoje" : `faltam ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}`})`,
    contract.auto_renew
      ? `Renovação: automática${contract.renewal_months ? `, a cada ${contract.renewal_months} ${contract.renewal_months === 1 ? "mês" : "meses"}` : ""}`
      : "Renovação: não renova sozinho",
    contract.notice_days != null ? `Aviso prévio: ${contract.notice_days} dias${deadline ? `, até ${formatShortDate(deadline)}` : ""}` : null,
    graceLine,
    contract.value != null ? `Valor: ${money.format(contract.value)} ${VALUE_PERIOD_LABEL[contract.value_period]}` : null,
    contract.responsibleName ? `Responsável no escritório: ${contract.responsibleName}` : null,
  ].filter((item): item is string => Boolean(item));

  return buildNotificationEmail({
    recipientName: "",
    title: daysLeft === 0 ? "contrato vence hoje" : `contrato vence em ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}`,
    subject: `Contrato vence em ${end}: ${contract.supplierName}`,
    intro: `O contrato com ${contract.supplierName} chega ao fim do período em ${end}, ${daysText(daysLeft)}. ${noticeSentence(warning, today)}`,
    items,
    link: FACILITIES_CONTRACTS_PATH,
    button: "Ver os contratos",
    footer: `Uso interno. E-mail automático do ORQESTRAI, enviado quando faltam ${CONTRACT_EXPIRY_EMAIL_DAYS} dias para o fim de um contrato em Facilities.`,
  });
}
