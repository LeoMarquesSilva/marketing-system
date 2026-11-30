"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceChips, DateField, PersonPicker } from "@/components/rh/form-controls";
import { commsCall as call } from "@/lib/comunicados/client";
import {
  KIND_LABEL,
  REHIRE_LABEL,
  type Rehire,
  type TerminationInput,
  type TerminationKind,
  type TerminationReason,
  type TerminationRecord,
} from "@/lib/rh/desligamentos/types";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { cn } from "@/lib/utils";
import { FOCUS, INK, MUTED } from "@/components/rh/equipe/equipe-visuals";

const KINDS: TerminationKind[] = ["pedido_demissao", "dispensa", "comum_acordo", "fim_contrato", "outro"];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className={cn("text-sm font-medium", INK)}>{label}</p>
      {hint && <p className={cn("-mt-1 text-[12px]", MUTED)}>{hint}</p>}
      {children}
    </div>
  );
}

/** Registrar ou editar um desligamento (janela centralizada). */
export function TerminationDialog({
  record,
  employeeId,
  people,
  reasons,
  today,
  onClose,
  onSaved,
}: {
  record: TerminationRecord | null;
  employeeId: string | null;
  people: PdiPerson[];
  reasons: TerminationReason[];
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<TerminationInput>({
    id: record?.id,
    employee_id: record?.person.id ?? employeeId ?? "",
    last_day: record?.last_day ?? today,
    kind: record?.kind ?? null,
    reason_id: record?.reason?.id ?? null,
    regrettable: record?.regrettable ?? null,
    rehire: record?.rehire ?? null,
    notes: record?.notes ?? null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof TerminationInput>(key: K, value: TerminationInput[K]) => setForm((current) => ({ ...current, [key]: value }));
  const activeReasons = reasons.filter((reason) => reason.is_active || reason.id === form.reason_id);
  const pickable = record ? [record.person, ...people.filter((person) => person.id !== record.person.id)] : people;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await call("/api/rh/desligamentos", { method: "POST", body: form });
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="border-b border-[#eef3f5] px-5 py-4 text-left sm:px-6">
          <DialogTitle className={cn("text-lg font-semibold", INK)}>{record ? "Editar desligamento" : "Registrar desligamento"}</DialogTitle>
          <DialogDescription className={cn("text-sm", MUTED)}>
            Só Pessoas e Cultura vê estes dados. A situação ativo ou inativo continua vindo do VIOS.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          <Field label="Quem saiu">
            <PersonPicker
              label="Quem saiu"
              value={form.employee_id || null}
              people={pickable}
              onChange={(id) => set("employee_id", id ?? "")}
              placeholder="Escolher pessoa"
              disabled={Boolean(record)}
            />
          </Field>

          <Field label="Último dia">
            <DateField label="Último dia" value={form.last_day} onChange={(value) => set("last_day", value)} />
          </Field>

          <Field label="Tipo">
            <ChoiceChips<TerminationKind | "nenhum">
              label="Tipo de desligamento"
              value={form.kind ?? "nenhum"}
              onChange={(value) => set("kind", value === "nenhum" ? null : value)}
              options={[...KINDS.map((kind) => ({ value: kind as TerminationKind | "nenhum", label: KIND_LABEL[kind] })), { value: "nenhum", label: "Não informado" }]}
            />
          </Field>

          <Field label="Motivo" hint="A lista é editável em Motivos, no painel.">
            <ChoiceChips<string>
              label="Motivo do desligamento"
              value={form.reason_id ?? "nenhum"}
              onChange={(value) => set("reason_id", value === "nenhum" ? null : value)}
              options={[...activeReasons.map((reason) => ({ value: reason.id, label: reason.name })), { value: "nenhum", label: "Não informado" }]}
            />
          </Field>

          {form.kind === "pedido_demissao" && (
            <Field label="Saída lamentada?" hint="A pessoa fazia falta e a empresa queria que ficasse.">
              <ChoiceChips<"sim" | "nao" | "nenhum">
                label="Saída lamentada"
                value={form.regrettable === null ? "nenhum" : form.regrettable ? "sim" : "nao"}
                onChange={(value) => set("regrettable", value === "nenhum" ? null : value === "sim")}
                options={[
                  { value: "sim", label: "Sim" },
                  { value: "nao", label: "Não" },
                ]}
              />
            </Field>
          )}

          <Field label="Recontrataria?">
            <ChoiceChips<Rehire | "nenhum">
              label="Recontrataria"
              value={form.rehire ?? "nenhum"}
              onChange={(value) => set("rehire", value === "nenhum" ? null : value)}
              options={(["sim", "talvez", "nao"] as Rehire[]).map((value) => ({ value, label: REHIRE_LABEL[value] }))}
            />
          </Field>

          <Field label="Observação">
            <Textarea
              value={form.notes ?? ""}
              onChange={(event) => set("notes", event.target.value || null)}
              rows={3}
              maxLength={4000}
              placeholder="Opcional. Ex.: aceitou proposta de outro escritório na área tributária."
              aria-label="Observação"
            />
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#eef3f5] px-5 py-3.5 sm:px-6">
          <button type="button" onClick={onClose} className={cn("h-10 rounded-lg px-4 text-sm font-semibold text-[#3b5560] hover:bg-[#eef3f5]", FOCUS)}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy || !form.employee_id || !form.last_day}
            onClick={save}
            className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0f5f70] px-4 text-sm font-semibold text-white hover:bg-[#0c5262] disabled:opacity-50", FOCUS)}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {record ? "Salvar" : "Registrar"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
