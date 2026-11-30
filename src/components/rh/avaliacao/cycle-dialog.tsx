"use client";

import { useMemo, useState } from "react";
import { Bot, CalendarRange, Crown, Eye, ListChecks, Loader2, MessageSquareText, Search, Settings2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CIVIL_LABELS, type CivilKey } from "@/lib/rh/pdi/civil";
import { DEFAULT_REVIEW_SETTINGS, type CycleCriterion, type HrReviewOverview, type ReviewCycle, type ReviewSettings } from "@/lib/rh/avaliacao/types";
import { cn } from "@/lib/utils";
import { DateField, PersonPicker, SwitchRow } from "../form-controls";
import { Hint } from "../hint";
import { PersonPhoto } from "../pdi/pdi-visuals";
import { INK, MUTED, PRIMARY, ValueMark } from "./review-visuals";

type Row = { employee_id: string; manager_employee_id: string | null; is_leader: boolean };

const SCROLL = "[scrollbar-color:#c9d6da_transparent] [scrollbar-width:thin]";
const searchKey = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Section({ icon: Icon, title, hint, children }: { icon: typeof Users; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className={cn("flex items-center gap-2 text-sm font-semibold", INK)}>
          <Icon className="size-4 text-[#1d7086]" aria-hidden />
          {title}
        </h3>
        {hint && <p className={cn("mt-0.5 text-xs", MUTED)}>{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function CycleDialog({
  data,
  cycle,
  cycleCriteria,
  participants,
  onClose,
  onSaved,
}: {
  data: HrReviewOverview;
  /** Ausente = ciclo novo. */
  cycle?: ReviewCycle;
  cycleCriteria?: CycleCriterion[];
  participants?: Row[];
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const year = new Date().getFullYear();
  const people = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data.people]);
  const leaders = useMemo(() => new Set(data.leaders), [data.leaders]);
  const activeLibrary = data.criteria_library.filter((criterion) => criterion.is_active);
  const locked = Boolean(cycle && cycle.status !== "rascunho");
  const peopleLocked = Boolean(cycle && cycle.status !== "rascunho" && cycle.status !== "avaliacao");

  const [name, setName] = useState(cycle?.name ?? `Avaliação de Competências ${year}`);
  const [description, setDescription] = useState(cycle?.description ?? "");
  const [periodStart, setPeriodStart] = useState(cycle?.period_start ?? `${year}-01-01`);
  const [periodEnd, setPeriodEnd] = useState(cycle?.period_end ?? `${year}-12-31`);
  const [selfDue, setSelfDue] = useState(cycle?.self_due ?? "");
  const [managerDue, setManagerDue] = useState(cycle?.manager_due ?? "");
  const [settings, setSettings] = useState<ReviewSettings>(cycle?.settings ?? DEFAULT_REVIEW_SETTINGS);
  const [criteriaIds, setCriteriaIds] = useState<string[]>(() => {
    if (!cycleCriteria) return activeLibrary.map((criterion) => criterion.id);
    // Critérios do ciclo guardam a origem; os que vieram da biblioteca voltam marcados.
    const names = new Set(cycleCriteria.map((criterion) => criterion.name.toLowerCase()));
    return data.criteria_library.filter((criterion) => names.has(criterion.name.toLowerCase())).map((criterion) => criterion.id);
  });
  const [rows, setRows] = useState<Row[]>(
    () =>
      participants ??
      data.people.map((person) => ({
        employee_id: person.id,
        manager_employee_id: data.managers[person.id] ?? null,
        is_leader: leaders.has(person.id),
      })),
  );
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = new Set(rows.map((row) => row.employee_id));
  const outside = data.people.filter((person) => !chosen.has(person.id));
  const term = searchKey(query.trim());
  const visibleRows = rows
    .map((row) => ({ row, person: people.get(row.employee_id) }))
    .filter(({ person }) => !term || searchKey(`${person?.full_name ?? ""} ${person?.department ?? ""}`).includes(term))
    .sort((a, b) => (a.person?.name ?? "").localeCompare(b.person?.name ?? "", "pt-BR"));
  const withoutManager = rows.filter((row) => !row.manager_employee_id).length;
  const groups = useMemo(() => {
    const map = new Map<CivilKey, typeof data.criteria_library>();
    for (const criterion of data.criteria_library) {
      if (!criterion.is_active && !criteriaIds.includes(criterion.id)) continue;
      map.set(criterion.civil_value, [...(map.get(criterion.civil_value) ?? []), criterion]);
    }
    return [...map];
  }, [data, criteriaIds]);

  function updateRow(employeeId: string, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.employee_id === employeeId ? { ...row, ...patch } : row)));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      if (!selfDue || !managerDue) throw new Error("Defina os dois prazos.");
      const payload = {
        name,
        description: description.trim() || null,
        period_start: periodStart,
        period_end: periodEnd,
        self_due: selfDue,
        manager_due: managerDue,
        settings,
        criteria_ids: criteriaIds,
        participants: rows,
      };
      const response = await fetch(cycle ? `/api/rh/avaliacao/ciclos/${cycle.id}` : "/api/rh/avaliacao", {
        method: cycle ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar o ciclo.");
      onSaved(cycle?.id ?? (body.id as string));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar o ciclo.");
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-[#e6eef0] px-6 py-5 text-left">
          <DialogTitle>{cycle ? "Editar ciclo" : "Novo ciclo de avaliação"}</DialogTitle>
          <DialogDescription>180°: autoavaliação e gestor. A nota final é a do gestor, calibrada pelo comitê.</DialogDescription>
        </DialogHeader>

        <div className={cn("min-h-0 flex-1 space-y-7 overflow-y-auto px-6 py-5", SCROLL)}>
          <Section icon={CalendarRange} title="Ciclo">
            <div className="space-y-1.5">
              <label htmlFor="ciclo-nome" className={cn("text-sm font-medium", INK)}>
                Nome
              </label>
              <Input id="ciclo-nome" value={name} onChange={(event) => setName(event.target.value)} className="h-10 rounded-xl" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className={cn("text-sm font-medium", INK)}>Período avaliado: início</span>
                <DateField value={periodStart} onChange={setPeriodStart} label="Início do período" />
              </div>
              <div className="space-y-1.5">
                <span className={cn("text-sm font-medium", INK)}>Fim</span>
                <DateField value={periodEnd} onChange={setPeriodEnd} min={periodStart} label="Fim do período" />
              </div>
              <div className="space-y-1.5">
                <span className={cn("text-sm font-medium", INK)}>Prazo da autoavaliação</span>
                <DateField value={selfDue} onChange={setSelfDue} label="Prazo da autoavaliação" />
              </div>
              <div className="space-y-1.5">
                <span className={cn("text-sm font-medium", INK)}>Prazo dos gestores</span>
                <DateField value={managerDue} onChange={setManagerDue} label="Prazo dos gestores" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ciclo-descricao" className={cn("text-sm font-medium", INK)}>
                Mensagem para quem vai responder <span className={cn("font-normal", MUTED)}>(opcional)</span>
              </label>
              <Textarea
                id="ciclo-descricao"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ex.: Damos início ao ciclo de Avaliação de Competências. A autoavaliação é o momento de refletir…"
                className={cn("max-h-56 min-h-20 resize-none rounded-xl border-[#dce6e9] text-sm [field-sizing:content]", SCROLL)}
              />
            </div>
          </Section>

          <Section icon={ListChecks} title={`Critérios (${criteriaIds.length})`} hint={locked ? "O ciclo já abriu: os critérios não mudam mais." : "Toque para tirar ou incluir. Os de liderança só valem para quem lidera alguém."}>
            <div className="space-y-3">
              {groups.map(([value, items]) => (
                <div key={value} className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 flex items-center gap-1.5">
                    <ValueMark value={value} size="sm" />
                    <span className={cn("text-xs font-semibold", MUTED)}>{CIVIL_LABELS[value]}</span>
                  </span>
                  {items.map((criterion) => {
                    const on = criteriaIds.includes(criterion.id);
                    return (
                      <Hint key={criterion.id} label={criterion.description}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          disabled={locked}
                          onClick={() => setCriteriaIds((current) => (on ? current.filter((id) => id !== criterion.id) : [...current, criterion.id]))}
                          className={cn(
                            "rounded-full border px-3 py-1 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#47cdd0] disabled:cursor-not-allowed",
                            on ? "border-[#47cdd0] bg-[#e8f8f8] text-[#1d5670]" : "border-[#e1ebee] bg-white text-[#7b929c] line-through decoration-[#b9c8cd]",
                          )}
                        >
                          {criterion.name}
                        </button>
                      </Hint>
                    );
                  })}
                </div>
              ))}
            </div>
          </Section>

          <Section
            icon={Users}
            title={`Pessoas avaliadas (${rows.length})`}
            hint={peopleLocked ? "Na calibração a lista de pessoas não muda mais." : "O gestor de cada um vem do cadastro (o mesmo do PDI e das 1:1); dá para trocar aqui só para este ciclo."}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-52 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]" aria-hidden />
                <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoa ou área" className="h-10 rounded-xl pl-9" aria-label="Buscar pessoa" />
              </div>
              {!peopleLocked && outside.length > 0 && (
                <PersonPicker
                  value={null}
                  people={outside}
                  label="Incluir pessoa"
                  placeholder={`Incluir pessoa (${outside.length} fora)`}
                  onChange={(id) =>
                    id &&
                    setRows((current) => [...current, { employee_id: id, manager_employee_id: data.managers[id] ?? null, is_leader: leaders.has(id) }])
                  }
                  className="h-10 w-64 max-w-full"
                />
              )}
            </div>
            {withoutManager > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {withoutManager === 1 ? "1 pessoa está" : `${withoutManager} pessoas estão`} sem gestor: ninguém vai avaliá-las até escolher um.
              </p>
            )}
            <ul className={cn("max-h-[22rem] divide-y divide-[#f0f4f5] overflow-y-auto rounded-xl border border-[#e6eef0]", SCROLL)}>
              {visibleRows.map(({ row, person }) => (
                <li key={row.employee_id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <PersonPhoto person={person ?? null} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate text-sm font-medium", INK)}>{person?.name ?? "Pessoa"}</p>
                    <p className={cn("truncate text-xs", MUTED)}>{person?.department ?? ""}</p>
                  </div>
                  <Hint label={row.is_leader ? "Recebe os critérios de liderança" : "Toque para incluir os critérios de liderança"}>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={row.is_leader}
                      aria-label="Critérios de liderança"
                      disabled={peopleLocked}
                      onClick={() => updateRow(row.employee_id, { is_leader: !row.is_leader })}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
                        row.is_leader ? "border-[#E1B16D] bg-[#fbf4e8] text-[#8a6a2c]" : "border-dashed border-[#d5e1e4] text-[#9fb1b8]",
                      )}
                    >
                      <Crown className="size-3.5" aria-hidden />
                      Liderança
                    </button>
                  </Hint>
                  <PersonPicker
                    value={row.manager_employee_id}
                    people={data.people.filter((item) => item.id !== row.employee_id)}
                    label={`Gestor de ${person?.name ?? "pessoa"}`}
                    placeholder="Escolher gestor"
                    disabled={peopleLocked}
                    invalid={!row.manager_employee_id}
                    onChange={(id) => updateRow(row.employee_id, { manager_employee_id: id })}
                    className="h-9 w-56 max-w-full"
                  />
                  {!peopleLocked && (
                    <button
                      type="button"
                      onClick={() => setRows((current) => current.filter((item) => item.employee_id !== row.employee_id))}
                      aria-label={`Tirar ${person?.name ?? "pessoa"} do ciclo`}
                      className="rounded-md p-1 text-[#9fb1b8] outline-none hover:text-red-700 focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
              {!visibleRows.length && <li className={cn("px-3 py-6 text-center text-sm", MUTED)}>Ninguém com essa busca.</li>}
            </ul>
          </Section>

          <Section icon={Settings2} title="Configurações">
            <div className="divide-y divide-[#eef3f5] rounded-xl border border-[#e6eef0] px-4">
              <SwitchRow
                className="py-3"
                icon={Eye}
                checked={settings.manager_sees_self}
                onChange={(value) => setSettings((current) => ({ ...current, manager_sees_self: value }))}
                label="Gestor vê a autoavaliação enquanto avalia"
                hint="Como no Feedz. Desligado, ele só vê depois de enviar a dele (evita ancoragem)."
              />
              <SwitchRow
                className="py-3"
                icon={MessageSquareText}
                checked={settings.comment_required}
                onChange={(value) => setSettings((current) => ({ ...current, comment_required: value }))}
                label="Comentário obrigatório em cada critério"
                hint="Vale para a autoavaliação e para o gestor."
              />
              <SwitchRow
                className="py-3"
                icon={Crown}
                checked={settings.leadership_criteria}
                onChange={(value) => setSettings((current) => ({ ...current, leadership_criteria: value }))}
                label="Critérios de liderança para quem lidera"
                hint="Quem está marcado com Liderança responde também os critérios de liderança."
              />
              <SwitchRow
                className="py-3"
                icon={Bot}
                checked={settings.ai_enabled}
                onChange={(value) => setSettings((current) => ({ ...current, ai_enabled: value }))}
                label="Ajuda da IA"
                hint="Resumo do período para o gestor e Melhorar com IA nos comentários. A IA nunca dá nota."
              />
            </div>
          </Section>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6eef0] px-6 py-4">
          <p className={cn("text-sm", error ? "text-red-700" : MUTED)}>{error ?? (cycle ? "As mudanças valem na hora." : "O ciclo nasce em preparação; nada é enviado até você abrir.")}</p>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={saving || !name.trim() || !criteriaIds.length} className={PRIMARY}>
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {cycle ? "Salvar" : "Criar ciclo"}
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

export type CycleRow = Row;
