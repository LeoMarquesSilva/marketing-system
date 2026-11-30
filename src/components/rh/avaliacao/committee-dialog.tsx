"use client";

import { useMemo, useState } from "react";
import { Check, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { CommitteeSummary, HrReviewOverview, ParticipantSummary } from "@/lib/rh/avaliacao/types";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { cn } from "@/lib/utils";
import { PersonPicker } from "../form-controls";
import { PersonPhoto } from "../pdi/pdi-visuals";
import { INK, MUTED, PRIMARY } from "./review-visuals";

const SCROLL = "[scrollbar-color:#c9d6da_transparent] [scrollbar-width:thin]";
const searchKey = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function CommitteeDialog({
  data,
  cycleId,
  participants,
  committees,
  committee,
  onClose,
  onSaved,
}: {
  data: HrReviewOverview;
  cycleId: string;
  participants: ParticipantSummary[];
  committees: CommitteeSummary[];
  committee?: CommitteeSummary;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(committee?.name ?? "");
  const [facilitator, setFacilitator] = useState<string | null>(committee?.facilitator?.id ?? null);
  const [members, setMembers] = useState<string[]>(committee?.members.map((member) => member.id) ?? []);
  const [pauta, setPauta] = useState<string[]>(committee?.participant_ids ?? []);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const people = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data.people]);
  const takenBy = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of committees) if (item.id !== committee?.id) for (const id of item.participant_ids) map.set(id, item.name);
    return map;
  }, [committees, committee?.id]);
  const areas = useMemo(() => [...new Set(participants.map((row) => row.person.department ?? "Sem área"))].sort((a, b) => a.localeCompare(b, "pt-BR")), [participants]);
  const term = searchKey(query.trim());
  const visible = participants.filter(
    (row) => !term || searchKey(`${row.person.full_name} ${row.person.department ?? ""} ${row.manager?.name ?? ""}`).includes(term),
  );

  function toggle(id: string) {
    setPauta((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function addArea(area: string) {
    const ids = participants.filter((row) => (row.person.department ?? "Sem área") === area && !takenBy.has(row.id)).map((row) => row.id);
    setPauta((current) => [...new Set([...current, ...ids])]);
    // Os gestores da área entram como avaliadores do comitê.
    const managers = participants.filter((row) => ids.includes(row.id) && row.manager).map((row) => row.manager!.id);
    setMembers((current) => [...new Set([...current, ...managers])].filter((id) => id !== facilitator));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      if (!facilitator) throw new Error("Escolha o facilitador.");
      const response = await fetch(committee ? `/api/rh/avaliacao/comites/${committee.id}` : `/api/rh/avaliacao/ciclos/${cycleId}/comites`, {
        method: committee ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycle_id: cycleId, name, facilitator_employee_id: facilitator, member_ids: members, participant_ids: pauta }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar o comitê.");
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar o comitê.");
      setSaving(false);
    }
  }

  const memberPeople = members.map((id) => people.get(id)).filter((person): person is PdiPerson => Boolean(person));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-[#e6eef0] px-6 py-5 text-left">
          <DialogTitle>{committee ? "Editar comitê" : "Novo comitê de calibração"}</DialogTitle>
          <DialogDescription>O facilitador ajusta as notas com justificativa; os avaliadores discutem a pauta.</DialogDescription>
        </DialogHeader>
        <div className={cn("min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5", SCROLL)}>
          <div className="space-y-1.5">
            <label htmlFor="comite-nome" className={cn("text-sm font-medium", INK)}>
              Nome
            </label>
            <Input id="comite-nome" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Hub Contencioso" className="h-10 rounded-xl" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className={cn("text-sm font-medium", INK)}>Facilitador</span>
              <PersonPicker
                value={facilitator}
                people={data.people}
                label="Facilitador do comitê"
                placeholder="Escolher (em geral, do RH)"
                onChange={(id) => {
                  setFacilitator(id);
                  setMembers((current) => current.filter((member) => member !== id));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <span className={cn("text-sm font-medium", INK)}>Avaliadores</span>
              <PersonPicker
                value={null}
                people={data.people.filter((person) => person.id !== facilitator && !members.includes(person.id))}
                label="Incluir avaliador"
                placeholder="Incluir gestor ou sócio"
                onChange={(id) => id && setMembers((current) => [...current, id])}
              />
            </div>
          </div>
          {memberPeople.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {memberPeople.map((person) => (
                <li key={person.id} className="inline-flex items-center gap-1.5 rounded-full border border-[#e1ebee] bg-white py-0.5 pl-0.5 pr-1.5 text-xs">
                  <PersonPhoto person={person} size="xs" />
                  <span className={INK}>{person.name}</span>
                  <button
                    type="button"
                    onClick={() => setMembers((current) => current.filter((id) => id !== person.id))}
                    aria-label={`Tirar ${person.name}`}
                    className="rounded-full p-0.5 text-[#9fb1b8] hover:text-red-700"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3 className={cn("text-sm font-semibold", INK)}>Pauta ({pauta.length})</h3>
                <p className={cn("text-xs", MUTED)}>Uma pessoa fica em um comitê só. Incluir uma área traz os gestores dela como avaliadores.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {areas.map((area) => (
                <button
                  key={area}
                  type="button"
                  onClick={() => addArea(area)}
                  className="rounded-full border border-dashed border-[#b9cbd0] px-3 py-1 text-xs font-medium text-[#1d5670] outline-none hover:border-[#47cdd0] hover:bg-[#f4fafb] focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
                >
                  + {area}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]" aria-hidden />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoa, área ou gestor" className="h-10 rounded-xl pl-9" aria-label="Buscar na pauta" />
            </div>
            <ul className={cn("max-h-80 divide-y divide-[#f0f4f5] overflow-y-auto rounded-xl border border-[#e6eef0]", SCROLL)}>
              {visible.map((row) => {
                const on = pauta.includes(row.id);
                const other = takenBy.get(row.id);
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={Boolean(other)}
                      onClick={() => toggle(row.id)}
                      className={cn(
                        "flex w-full items-center gap-3 px-3 py-2.5 text-left outline-none transition-colors focus-visible:bg-[#f4fafb] disabled:cursor-not-allowed disabled:opacity-60",
                        on ? "bg-[#f1fafa]" : "enabled:hover:bg-[#f7fbfc]",
                      )}
                    >
                      <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border", on ? "border-[#1f9ea1] bg-[#1f9ea1] text-white" : "border-[#c9d6da] bg-white")}>
                        {on && <Check className="size-3.5" aria-hidden />}
                      </span>
                      <PersonPhoto person={row.person} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-sm font-medium", INK)}>{row.person.name}</span>
                        <span className={cn("block truncate text-xs", MUTED)}>
                          {row.person.department ?? "Sem área"}
                          {row.manager ? ` · gestor: ${row.manager.name}` : ""}
                        </span>
                        {/* Embaixo do nome: ao lado, o nome do outro comitê espremia o da pessoa até sumir no celular. */}
                        {other && <span className="block truncate text-xs font-medium text-[#8a6a2c]">Já está em {other}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6eef0] px-6 py-4">
          <p className={cn("text-sm", error ? "text-red-700" : MUTED)}>{error ?? `${pauta.length} em pauta · ${members.length} ${members.length === 1 ? "avaliador" : "avaliadores"}`}</p>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={saving || !name.trim() || !facilitator || !pauta.length} className={PRIMARY}>
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {committee ? "Salvar" : "Criar comitê"}
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
