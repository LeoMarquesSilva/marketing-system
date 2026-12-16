"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarClock, ClipboardList, FileSignature, FileText, ListChecks, Loader2, Percent, ScrollText, Sparkles, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatShortDate, graceEnd, gracePenaltyText, noticeDeadline, todayIso } from "@/lib/facilities/alerts";
import { facilitiesApi, uploadSupplierFile } from "@/lib/facilities/client";
import { clauseList, contractStatusLabel } from "@/lib/facilities/order";
import {
  ADJUSTMENT_INDEX_LABEL,
  CONTRACTING_PARTIES,
  CONTRACT_STATUS_LABEL,
  DOCUMENT_KIND_LABEL,
  FORMALIZATION_LABEL,
  MONTH_LABELS,
  VALUE_PERIOD_LABEL,
  type ContractExtraction,
  type ContractInput,
  type FacilitiesPerson,
  type FacilitiesSupplier,
  type SupplierContract,
} from "@/lib/facilities/types";
import { onlyDigits } from "@/lib/masks-br";
import { cn } from "@/lib/utils";
import { Field, FormSection, LabelSelect, NONE, PersonSelect, Segmented, ToggleField } from "./form-parts";
import { OrderItemsEditor } from "./order-items";

export function emptyContractInput(supplier: FacilitiesSupplier): ContractInput {
  return {
    title: "",
    object: "",
    status: "vigente",
    formalization: "contrato_assinado",
    contracting_party: CONTRACTING_PARTIES[0],
    start_date: "",
    end_date: "",
    auto_renew: false,
    renewal_months: null,
    notice_days: null,
    has_grace: false,
    grace_months: null,
    grace_penalty_value: null,
    grace_penalty_kind: "percentual",
    adjustment_index: "",
    adjustment_month: null,
    value: null,
    value_period: "mensal",
    responsible_user_id: supplier.responsible_user_id,
    sharepoint_url: "",
    notes: "",
    order_number: "",
    order_date: "",
    order_items: [],
    clauses: "",
  };
}

export function contractToInput(contract: SupplierContract): ContractInput {
  return {
    title: contract.title,
    object: contract.object ?? "",
    status: contract.status,
    formalization: contract.formalization,
    contracting_party: contract.contracting_party ?? "",
    start_date: contract.start_date ?? "",
    end_date: contract.end_date ?? "",
    auto_renew: contract.auto_renew,
    renewal_months: contract.renewal_months,
    notice_days: contract.notice_days,
    has_grace: contract.grace_months != null,
    grace_months: contract.grace_months,
    grace_penalty_value: contract.grace_penalty_value,
    grace_penalty_kind: contract.grace_penalty_kind ?? "percentual",
    adjustment_index: contract.adjustment_index ?? "",
    adjustment_month: contract.adjustment_month,
    value: contract.value,
    value_period: contract.value_period,
    responsible_user_id: contract.responsible_user_id,
    sharepoint_url: contract.sharepoint_url ?? "",
    notes: contract.notes ?? "",
    order_number: contract.order_number ?? "",
    order_date: contract.order_date ?? "",
    order_items: contract.order_items ?? [],
    clauses: contract.clauses ?? "",
  };
}

/** Só preenche o que a IA achou; o resto fica como a pessoa deixou. */
export function applyExtraction(form: ContractInput, found: ContractExtraction): ContractInput {
  return {
    ...form,
    title: found.title ?? form.title,
    object: found.object ?? form.object,
    start_date: found.start_date ?? form.start_date,
    end_date: found.end_date ?? form.end_date,
    auto_renew: found.auto_renew ?? form.auto_renew,
    renewal_months: found.renewal_months ?? form.renewal_months,
    notice_days: found.notice_days ?? form.notice_days,
    ...(found.grace_months
      ? {
          has_grace: true,
          grace_months: found.grace_months,
          grace_penalty_value: found.grace_penalty_value ?? form.grace_penalty_value,
          grace_penalty_kind: found.grace_penalty_kind ?? form.grace_penalty_kind,
        }
      : {}),
    adjustment_index: found.adjustment_index ?? form.adjustment_index,
    adjustment_month: found.adjustment_month ?? form.adjustment_month,
    value: found.value ?? form.value,
    value_period: found.value_period ?? (found.document_type === "ordem_servico" ? "total" : form.value_period),
    ...(found.document_type === "ordem_servico"
      ? {
          formalization: "ordem_servico" as const,
          order_number: found.order_number ?? form.order_number,
          order_date: found.order_date ?? form.order_date,
          order_items: found.order_items.length ? found.order_items : form.order_items,
          clauses: found.clauses ?? form.clauses,
        }
      : form.formalization === "ordem_servico"
        ? { formalization: "contrato_assinado" as const }
        : {}),
  };
}

/** Vigência, renovação, aviso, carência ou reajuste preenchidos (a ordem pontual não tem nada disso). */
function hasTerm(form: ContractInput): boolean {
  return Boolean(
    form.start_date || form.end_date || form.auto_renew || form.notice_days || form.has_grace || form.adjustment_index || form.adjustment_month
  );
}

/** Altura da caixa de cláusulas: mostra o texto inteiro até 12 linhas. */
function clauseRows(text: string): number {
  const lines = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 78)), 0);
  return Math.min(12, Math.max(3, lines + 1));
}

const READABLE_FILE = /\.(pdf|jpe?g|png|webp)$/i;

function numberField(raw: string, max: number): number | null {
  const digits = onlyDigits(raw).slice(0, 3);
  if (!digits) return null;
  return Math.min(Number(digits), max);
}

export function ContractForm({
  supplier,
  contractId,
  form,
  people,
  onChange,
  onSupplierChange,
  onAttach,
}: {
  supplier: FacilitiesSupplier;
  contractId: string | null;
  form: ContractInput;
  people: FacilitiesPerson[];
  onChange: (form: ContractInput) => void;
  /** O upload devolve o fornecedor atualizado (o arquivo já aparece nos documentos). */
  onSupplierChange: (supplier: FacilitiesSupplier) => void;
  /** Arquivo enviado aqui que deve ficar ligado ao contrato quando ele for salvo. */
  onAttach: (documentId: string) => void;
}) {
  const set = <K extends keyof ContractInput>(key: K, value: ContractInput[K]) => onChange({ ...form, [key]: value });
  const [step, setStep] = useState<"idle" | "upload" | "read">("idle");
  const [aiNote, setAiNote] = useState<{ tone: "ok" | "error"; text: string; summary?: string | null } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [termOpen, setTermOpen] = useState(false);
  // Cada leitura remonta a lista de itens com o que a IA trouxe.
  const [readCount, setReadCount] = useState(0);
  const [readIds, setReadIds] = useState<string[]>([]);
  const isOrder = form.formalization === "ordem_servico";
  const showTerm = !isOrder || termOpen || hasTerm(form);
  // Arquivos do fornecedor que ainda não são de nenhum contrato (ex.: a ordem guardada em Documentos).
  const looseFiles = contractId
    ? []
    : supplier.documents.filter(
        (doc) =>
          doc.has_file &&
          !doc.contract_id &&
          !readIds.includes(doc.id) &&
          READABLE_FILE.test(doc.file_name ?? "") &&
          ["contrato", "ordem_servico", "proposta", "outro"].includes(doc.kind)
      );
  // A leitura leva alguns segundos; o que a pessoa digitar nesse meio-tempo não pode se perder.
  const latestForm = useRef(form);
  useEffect(() => {
    latestForm.current = form;
  }, [form]);

  async function handleFile(file: File) {
    setAiNote(null);
    setStep("upload");
    try {
      const { supplier: updated, documentId } = await uploadSupplierFile({
        supplierId: supplier.id,
        contractId,
        kind: "contrato",
        title: "",
        validUntil: "",
        file,
      });
      onSupplierChange(updated);
      onAttach(documentId);
      setReadIds((ids) => [...ids, documentId]);
      if (!READABLE_FILE.test(file.name)) {
        setAiNote({ tone: "ok", text: `"${file.name}" anexado. A leitura automática funciona com PDF ou foto; preencha os campos abaixo.` });
        return;
      }
      await read(documentId, file.name);
    } catch (cause) {
      setAiNote({ tone: "error", text: cause instanceof Error ? cause.message : "Não foi possível ler o arquivo." });
    } finally {
      setStep("idle");
    }
  }

  /** Arquivo que já estava nos documentos do fornecedor: lê sem enviar de novo. */
  async function handleExisting(documentId: string, name: string) {
    setAiNote(null);
    try {
      await read(documentId, name);
      onAttach(documentId);
      setReadIds((ids) => [...ids, documentId]);
    } catch (cause) {
      setAiNote({ tone: "error", text: cause instanceof Error ? cause.message : "Não foi possível ler o arquivo." });
    } finally {
      setStep("idle");
    }
  }

  async function read(documentId: string, fileName: string) {
    setStep("read");
    const found = await facilitiesApi.readContract(documentId);
    // Contrato já salvo não vira ordem de serviço por causa de um arquivo enviado aqui.
    if (found.document_type === "ordem_servico" && contractId && latestForm.current.formalization !== "ordem_servico") {
      setAiNote({
        tone: "ok",
        text: `"${fileName}" é uma ordem de serviço. Ela ficou anexada, mas não mexi nos campos deste contrato. Para registrar os itens, cadastre como um novo contrato do fornecedor.`,
      });
      return;
    }
    onChange(applyExtraction(latestForm.current, found));
    setReadCount((count) => count + 1);
    const filled = [found.start_date, found.end_date, found.value, found.notice_days, found.grace_months, found.adjustment_index].filter(
      (value) => value !== null
    ).length;
    const docMismatch =
      found.supplier_document && supplier.document && found.supplier_document !== supplier.document
        ? " O CNPJ/CPF do contrato é diferente do cadastro — confira se é o fornecedor certo."
        : "";
    const itemCount = found.order_items.length;
    const clauseCount = clauseList(found.clauses).length;
    const orderText = `Li "${fileName}" e reconheci uma ordem de serviço: ${itemCount === 1 ? "1 item" : `${itemCount} itens`} e ${
      clauseCount === 0 ? "nenhuma cláusula" : clauseCount === 1 ? "1 cláusula" : `${clauseCount} cláusulas`
    }. Confira antes de salvar.`;
    setAiNote({
      tone: "ok",
      text:
        (found.document_type === "ordem_servico"
          ? orderText
          : filled
            ? `Li "${fileName}" e preenchi o que encontrei. Confira antes de salvar.`
            : `Anexei "${fileName}", mas não achei datas nem valores no texto. Preencha à mão.`) + docMismatch,
      summary: found.summary,
    });
  }

  const today = todayIso();
  const deadline = form.end_date
    ? noticeDeadline(
        { end_date: form.end_date, auto_renew: form.auto_renew, renewal_months: form.renewal_months ?? 12, notice_days: form.notice_days },
        today
      )
    : null;
  const busy = step !== "idle";
  const graceUntil = form.has_grace && form.grace_months && form.start_date ? graceEnd({ ...form, grace_months: form.grace_months }) : null;
  const gracePenalty = form.has_grace ? gracePenaltyText(form) : null;

  const termSection = (
    <FormSection icon={CalendarClock} title="Vigência e renovação">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Início" htmlFor="ctr-start">
          <DatePickerField id="ctr-start" value={form.start_date} onChange={(value) => set("start_date", value)} />
        </Field>
        <Field label="Fim da vigência" htmlFor="ctr-end" hint="Em branco = prazo indeterminado.">
          <DatePickerField id="ctr-end" value={form.end_date} onChange={(value) => set("end_date", value)} />
        </Field>
      </div>
      <ToggleField
        label="Renova automaticamente"
        description="Sem aviso no prazo, o contrato continua por mais um período."
        checked={form.auto_renew}
        onChange={(checked) => onChange({ ...form, auto_renew: checked, renewal_months: checked ? (form.renewal_months ?? 12) : null })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {form.auto_renew && (
          <Field label="Renova por (meses)" htmlFor="ctr-renew">
            <Input
              id="ctr-renew"
              inputMode="numeric"
              value={form.renewal_months ?? ""}
              onChange={(e) => set("renewal_months", numberField(e.target.value, 120))}
            />
          </Field>
        )}
        <Field label="Aviso prévio (dias)" htmlFor="ctr-notice" hint="Antecedência para avisar que não vai renovar ou para rescindir.">
          <Input
            id="ctr-notice"
            inputMode="numeric"
            value={form.notice_days ?? ""}
            onChange={(e) => set("notice_days", numberField(e.target.value, 365))}
            placeholder="30"
          />
        </Field>
      </div>
      {deadline && (
        <p className="rounded-md bg-[#f2f8f9] px-3 py-2 text-sm text-[#1f4a5e] ring-1 ring-inset ring-[#dce9eb]">
          {form.auto_renew ? "Para não renovar, avisar o fornecedor até " : "Para encerrar sem multa, avisar até "}
          <strong className="font-semibold tabular-nums">{formatShortDate(deadline)}</strong>. O alerta aparece 60 dias antes.
        </p>
      )}
      <ToggleField
        label="Tem carência"
        description="Prazo mínimo de permanência: sair antes dele custa multa."
        checked={form.has_grace}
        onChange={(checked) => set("has_grace", checked)}
      />
      {form.has_grace && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Carência (meses) *" htmlFor="ctr-grace" hint="Contados a partir do início do contrato.">
              <Input
                id="ctr-grace"
                inputMode="numeric"
                value={form.grace_months ?? ""}
                onChange={(e) => set("grace_months", numberField(e.target.value, 120))}
                placeholder="12"
              />
            </Field>
            <Field label="Multa para sair antes" htmlFor="ctr-grace-penalty">
              <div className="space-y-2">
                <Segmented
                  label="Como a multa é cobrada"
                  value={form.grace_penalty_kind}
                  options={[
                    { value: "percentual", label: "% do restante" },
                    { value: "valor", label: "Valor em R$" },
                  ]}
                  onChange={(kind) => onChange({ ...form, grace_penalty_kind: kind, grace_penalty_value: null })}
                />
                {form.grace_penalty_kind === "valor" ? (
                  <CurrencyInput
                    id="ctr-grace-penalty"
                    value={form.grace_penalty_value == null ? "" : String(form.grace_penalty_value)}
                    onChange={(value) => set("grace_penalty_value", value === "" ? null : Number(value))}
                  />
                ) : (
                  <div className="relative">
                    <Input
                      id="ctr-grace-penalty"
                      inputMode="numeric"
                      className="pr-9"
                      value={form.grace_penalty_value ?? ""}
                      onChange={(e) => set("grace_penalty_value", numberField(e.target.value, 100))}
                      placeholder="30"
                      aria-describedby="ctr-grace-penalty-unit"
                    />
                    <span
                      id="ctr-grace-penalty-unit"
                      className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
                    >
                      %
                    </span>
                  </div>
                )}
              </div>
            </Field>
          </div>
          {(graceUntil || gracePenalty) && (
            <p className="rounded-md bg-[#f2f8f9] px-3 py-2 text-sm text-[#1f4a5e] ring-1 ring-inset ring-[#dce9eb]">
              {graceUntil ? (
                <>
                  A carência vai até <strong className="font-semibold tabular-nums">{formatShortDate(graceUntil)}</strong>.
                </>
              ) : (
                "Preencha o início do contrato para ver até quando vai a carência."
              )}
              {gracePenalty ? ` Sair antes: ${gracePenalty}.` : ""}
            </p>
          )}
        </>
      )}
    </FormSection>
  );

  const valueSection = (
    <FormSection icon={Percent} title={showTerm ? "Valor e reajuste" : "Valor"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor" htmlFor="ctr-value">
          <div className="flex gap-2">
            <CurrencyInput
              id="ctr-value"
              className="flex-1"
              value={form.value == null ? "" : String(form.value)}
              onChange={(value) => set("value", value === "" ? null : Number(value))}
            />
            <div className="w-32 shrink-0">
              <LabelSelect
                value={form.value_period}
                labels={VALUE_PERIOD_LABEL}
                placeholder="por mês"
                onChange={(value) => set("value_period", value || "mensal")}
              />
            </div>
          </div>
        </Field>
        {showTerm && (
          <>
            <Field label="Índice de reajuste" htmlFor="ctr-index">
              <LabelSelect
                id="ctr-index"
                value={form.adjustment_index}
                labels={ADJUSTMENT_INDEX_LABEL}
                placeholder="Sem reajuste"
                allowEmpty
                onChange={(value) => set("adjustment_index", value)}
              />
            </Field>
            <Field label="Mês do reajuste" htmlFor="ctr-month" hint="Aniversário do contrato; vira lembrete no mês anterior.">
              <Select
                value={form.adjustment_month ? String(form.adjustment_month) : NONE}
                onValueChange={(value) => set("adjustment_month", value === NONE ? null : Number(value))}
              >
                <SelectTrigger id="ctr-month" className="h-10 w-full bg-white text-sm">
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>—</SelectItem>
                  {MONTH_LABELS.map((month, index) => (
                    <SelectItem key={month} value={String(index + 1)}>
                      {month.charAt(0).toUpperCase() + month.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </>
        )}
      </div>
    </FormSection>
  );

  return (
    <div>
      <section className="space-y-3 border-b border-[#eef3f5] bg-[#fafcfc] px-6 py-5">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file && !busy) void handleFile(file);
          }}
          className={cn(
            "flex cursor-pointer items-center gap-4 rounded-md border border-dashed bg-white px-4 py-4 transition-colors",
            dragging ? "border-[#47cdd0] bg-[#e8f8f8]" : "border-[#c9dde1] hover:bg-[#f6fafb]",
            busy && "pointer-events-none opacity-80"
          )}
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-md bg-[#e8f8f8] text-[#285f7a]">
            {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Sparkles className="size-5" aria-hidden />}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">
              {step === "upload" ? "Enviando o arquivo…" : step === "read" ? "Lendo o arquivo…" : "Enviar o PDF do contrato ou da ordem de serviço"}
            </span>
            <span className="block text-xs text-muted-foreground">
              Arraste ou clique. A IA reconhece o tipo: no contrato, lê vigência, renovação, aviso, carência e valor; na ordem de serviço, lê valor,
              itens e cláusulas. Você confere antes de salvar.
            </span>
          </span>
          <input
            type="file"
            className="sr-only"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void handleFile(file);
            }}
          />
        </label>
        {looseFiles.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Ou leia um arquivo que já está no cadastro</p>
            <div className="flex flex-wrap gap-2">
              {looseFiles.slice(0, 6).map((doc) => {
                const name = doc.title || doc.file_name || DOCUMENT_KIND_LABEL[doc.kind];
                return (
                  <Button
                    key={doc.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="max-w-full gap-1.5 bg-white"
                    disabled={busy}
                    title={doc.file_name ?? undefined}
                    onClick={() => void handleExisting(doc.id, doc.file_name ?? name)}
                  >
                    <FileText className="size-4 shrink-0 text-[#3e84a8]" />
                    <span className="truncate">{name}</span>
                  </Button>
                );
              })}
            </div>
          </div>
        )}
        {aiNote && (
          <div
            role="status"
            className={cn(
              "rounded-md px-3 py-2 text-sm ring-1 ring-inset",
              aiNote.tone === "ok" ? "bg-[#f2f8f9] text-[#1f4a5e] ring-[#dce9eb]" : "bg-red-50 text-red-700 ring-red-200"
            )}
          >
            <p>{aiNote.text}</p>
            {aiNote.summary && <p className="mt-1.5 text-xs leading-5 text-muted-foreground">Resumo da IA: {aiNote.summary}</p>}
          </div>
        )}
        <Field label="Ou o link do arquivo no SharePoint" htmlFor="ctr-link">
          <Input
            id="ctr-link"
            value={form.sharepoint_url}
            onChange={(e) => set("sharepoint_url", e.target.value)}
            placeholder="https://bismarchipires.sharepoint.com/..."
          />
        </Field>
      </section>

      <FormSection icon={isOrder ? ClipboardList : FileSignature} title={isOrder ? "Ordem de serviço" : "Contrato"}>
        <Field
          label="Título *"
          htmlFor="ctr-title"
          hint={isOrder ? "Ex.: Barril de chope da Festa Junina, Troca do lavatório." : "Ex.: Locação do escritório, Licença do Legal One."}
        >
          <Input id="ctr-title" value={form.title} onChange={(e) => set("title", e.target.value)} />
        </Field>
        {isOrder && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Número da ordem" htmlFor="ctr-order-number" hint="Evita cadastrar a mesma ordem duas vezes.">
              <Input id="ctr-order-number" value={form.order_number} maxLength={60} onChange={(e) => set("order_number", e.target.value)} />
            </Field>
            <Field label="Data da ordem" htmlFor="ctr-order-date">
              <DatePickerField id="ctr-order-date" value={form.order_date} onChange={(value) => set("order_date", value)} />
            </Field>
          </div>
        )}
        {/* Na ordem, os itens já dizem o que foi contratado. */}
        {(!isOrder || form.object) && (
          <Field label="Objeto" htmlFor="ctr-object">
            <Textarea id="ctr-object" rows={2} value={form.object} onChange={(e) => set("object", e.target.value)} />
          </Field>
        )}
        <Field label="Situação">
          <Segmented
            label={isOrder ? "Situação da ordem" : "Situação do contrato"}
            value={form.status}
            options={(Object.keys(CONTRACT_STATUS_LABEL) as ContractInput["status"][]).map((status) => ({
              value: status,
              label: contractStatusLabel({ formalization: form.formalization, status }),
            }))}
            onChange={(status) => set("status", status)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Formalização" htmlFor="ctr-formal">
            <LabelSelect
              id="ctr-formal"
              value={form.formalization}
              labels={FORMALIZATION_LABEL}
              placeholder="Contrato assinado"
              onChange={(value) =>
                onChange({
                  ...form,
                  formalization: value || "contrato_assinado",
                  // Ordem costuma ser pontual: sem valor digitado, começa em "no total".
                  value_period: value === "ordem_servico" && form.value == null ? "total" : form.value_period,
                })
              }
            />
          </Field>
          <Field label="Contratante" htmlFor="ctr-party">
            <Input
              id="ctr-party"
              list="facilities-parties"
              value={form.contracting_party}
              onChange={(e) => set("contracting_party", e.target.value)}
            />
            <datalist id="facilities-parties">
              {CONTRACTING_PARTIES.map((party) => (
                <option key={party} value={party} />
              ))}
            </datalist>
          </Field>
        </div>
      </FormSection>

      {isOrder ? (
        <>
          <FormSection icon={ListChecks} title="Itens e serviços">
            <OrderItemsEditor
              key={readCount}
              items={form.order_items}
              value={form.value}
              onChange={(items) => set("order_items", items)}
              onUseTotal={(total) => set("value", total)}
            />
          </FormSection>
          {valueSection}
          <FormSection icon={ScrollText} title="Cláusulas">
            <Field
              label="Cláusulas e condições"
              htmlFor="ctr-clauses"
              hint="Uma por linha: garantia, entrega, pagamento, multa. Em branco se a ordem não traz nenhuma."
            >
              <Textarea id="ctr-clauses" rows={clauseRows(form.clauses)} value={form.clauses} onChange={(e) => set("clauses", e.target.value)} />
            </Field>
          </FormSection>
          {showTerm ? (
            termSection
          ) : (
            <div className="border-b border-[#eef3f5] px-6 py-4">
              <Button type="button" size="sm" variant="ghost" className="-ml-2 gap-1.5 text-[#285f7a]" onClick={() => setTermOpen(true)}>
                <CalendarClock className="size-4" />
                Adicionar vigência, renovação ou carência
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          {termSection}
          {valueSection}
        </>
      )}

      <FormSection icon={UserRound} title="Responsável e observações">
        <Field
          label={isOrder ? "Responsável" : "Gestor do contrato"}
          htmlFor="ctr-owner"
          hint={isOrder ? "Quem acompanha a entrega ou o serviço." : "Quem decide renovar ou encerrar."}
        >
          <PersonSelect id="ctr-owner" value={form.responsible_user_id} people={people} onChange={(id) => set("responsible_user_id", id)} />
        </Field>
        <Field label="Observações" htmlFor="ctr-notes" hint="Multa de rescisão, garantias, contatos do contrato.">
          <Textarea id="ctr-notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </FormSection>
    </div>
  );
}

export function contractMissing(form: ContractInput): string | null {
  if (!form.title.trim()) return form.formalization === "ordem_servico" ? "Dê um título à ordem de serviço." : "Dê um título ao contrato.";
  if (form.formalization === "ordem_servico" && form.order_items.some((item) => !item.description.trim()))
    return "Descreva cada item da ordem, ou remova o que está vazio.";
  if (form.start_date && form.end_date && form.end_date < form.start_date) return "O fim da vigência não pode ser antes do início.";
  if (form.has_grace && !form.grace_months) return "Informe o prazo da carência em meses.";
  if (form.sharepoint_url && !/^https?:\/\//i.test(form.sharepoint_url)) return "O link precisa começar com http:// ou https://.";
  return null;
}
