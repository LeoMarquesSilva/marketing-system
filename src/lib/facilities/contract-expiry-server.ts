import "server-only";

import { enviarEmailMicrosoft, microsoftMailConfigurado } from "@/lib/microsoft-mail";
import { todayInSaoPaulo } from "./cleaning";
import { buildContractExpiryEmail, CONTRACT_EXPIRY_RECIPIENTS, contractsToWarn, expiryKey, type ExpiryContract, type ExpiryWarning } from "./contract-expiry";
import { createFacilitiesAdminClient } from "./server";
import type { SupplierContract } from "./types";

export interface ContractExpiryRun {
  today: string;
  /** Contratos na janela que ainda não tinham recebido o aviso deste período. */
  due: { contract: string; supplier: string; termEnd: string; daysLeft: number; decideBy: string; daysToDecide: number }[];
  sent: number;
  failed: string[];
}

type ContractRow = Pick<
  SupplierContract,
  | "id"
  | "supplier_id"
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
  | "responsible_user_id"
>;

async function loadWarnings(today: string): Promise<ExpiryWarning[]> {
  const db = createFacilitiesAdminClient();
  const { data: contracts, error } = await db
    .from("supplier_contracts")
    .select(
      "id, supplier_id, title, status, start_date, end_date, auto_renew, renewal_months, notice_days, grace_months, grace_penalty_value, grace_penalty_kind, value, value_period, responsible_user_id"
    )
    .eq("status", "vigente")
    .not("end_date", "is", null);
  if (error) throw new Error(`Não foi possível ler os contratos: ${error.message}`);
  const rows = (contracts ?? []) as ContractRow[];
  if (!rows.length) return [];

  const supplierIds = [...new Set(rows.map((row) => row.supplier_id))];
  const userIds = [...new Set(rows.map((row) => row.responsible_user_id).filter((id): id is string => Boolean(id)))];
  const [suppliers, users, sent] = await Promise.all([
    db.from("event_suppliers").select("id, name").in("id", supplierIds),
    userIds.length ? db.from("users").select("id, name").in("id", userIds) : Promise.resolve({ data: [], error: null }),
    db
      .from("supplier_contract_expiry_emails")
      .select("contract_id, term_end")
      .in(
        "contract_id",
        rows.map((row) => row.id)
      ),
  ]);
  if (suppliers.error) throw new Error(`Não foi possível ler os fornecedores: ${suppliers.error.message}`);
  if (sent.error) throw new Error(`Não foi possível ler os avisos enviados: ${sent.error.message}`);
  const supplierName = new Map((suppliers.data ?? []).map((row) => [row.id as string, row.name as string]));
  const userName = new Map(((users.data ?? []) as { id: string; name: string }[]).map((row) => [row.id, row.name]));
  const alreadySent = new Set((sent.data ?? []).map((row) => expiryKey(row.contract_id as string, row.term_end as string)));

  const list: ExpiryContract[] = rows.map((row) => ({
    ...row,
    supplierName: supplierName.get(row.supplier_id) ?? "Fornecedor",
    responsibleName: row.responsible_user_id ? (userName.get(row.responsible_user_id) ?? null) : null,
  }));
  return contractsToWarn(list, alreadySent, today);
}

/**
 * Manda o aviso dos contratos que entraram na janela de 60 dias (cron diário). Cada envio fica
 * registrado em supplier_contract_expiry_emails; se o envio falhar, o contrato volta no dia seguinte.
 * Com dryRun, só diz quem receberia, sem enviar nem registrar.
 */
export async function sendContractExpiryEmails(options: { now?: Date; dryRun?: boolean } = {}): Promise<ContractExpiryRun> {
  const today = todayInSaoPaulo(options.now ?? new Date());
  const warnings = await loadWarnings(today);
  const run: ContractExpiryRun = {
    today,
    due: warnings.map((w) => ({
      contract: w.contract.title,
      supplier: w.contract.supplierName,
      termEnd: w.termEnd,
      daysLeft: w.daysLeft,
      decideBy: w.decideBy,
      daysToDecide: w.daysToDecide,
    })),
    sent: 0,
    failed: [],
  };
  if (options.dryRun || !warnings.length) return run;
  if (!microsoftMailConfigurado()) throw new Error("Envio de e-mail do Microsoft 365 não configurado.");

  const db = createFacilitiesAdminClient();
  for (const warning of warnings) {
    const { subject, html } = buildContractExpiryEmail(warning, today);
    try {
      await enviarEmailMicrosoft({ para: CONTRACT_EXPIRY_RECIPIENTS, assunto: subject, html });
    } catch (error) {
      console.error("[facilities] aviso de vencimento:", warning.contract.id, error);
      run.failed.push(warning.contract.title);
      continue;
    }
    const { error } = await db.from("supplier_contract_expiry_emails").insert({
      contract_id: warning.contract.id,
      term_end: warning.termEnd,
      days_left: warning.daysLeft,
      recipients: CONTRACT_EXPIRY_RECIPIENTS,
    });
    if (error) console.error("[facilities] aviso enviado sem registro:", warning.contract.id, error.message);
    run.sent += 1;
  }
  return run;
}
