"use client";

import { useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MAX_NOTE, MAX_SHIFTS, datesLabel, rangeLabel, shiftsProblem, uncoveredRanges } from "@/lib/plantao-recesso/rules";
import type { DutyShiftInput, DutyTeam, RecessDuty } from "@/lib/plantao-recesso/types";

type Line = DutyShiftInput & { key: number };

const FIELD_LABEL = "mb-1 block text-xs font-medium text-[#3b5560]";

/** O gestor informa quem da equipe responde em cada dia do recesso. */
export function DutyDialog({
  duty,
  team,
  onClose,
  onSaved,
}: {
  duty: RecessDuty;
  team: DutyTeam;
  onClose: () => void;
  onSaved: (duty: RecessDuty) => void;
}) {
  const [lines, setLines] = useState<Line[]>(() =>
    team.shifts.length > 0
      ? team.shifts.map((shift, key) => ({ key, employeeId: shift.person.id, start: shift.start, end: shift.end, note: shift.note }))
      : [{ key: 0, employeeId: "", start: duty.start, end: duty.end, note: null }]
  );
  const [noDuty, setNoDuty] = useState(team.status === "sem-plantao");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fromTeam = duty.candidates.filter((person) => person.teams.includes(team.key));
  const others = duty.candidates.filter((person) => !person.teams.includes(team.key));
  const gaps = uncoveredRanges(lines, duty.start, duty.end, duty.offDates);
  // A linha nova vai do primeiro dia sem ninguém até o próximo plantão, passando direto pelos dias sem plantão.
  const nextStart = gaps[0]?.start ?? duty.start;
  const nextEnd = uncoveredRanges(lines, duty.start, duty.end).find((gap) => gap.start <= nextStart && nextStart <= gap.end)?.end ?? duty.end;

  const change = (key: number, patch: Partial<DutyShiftInput>) => {
    setError(null);
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };
  const add = () =>
    setLines((current) => [
      ...current,
      {
        key: Math.max(-1, ...current.map((line) => line.key)) + 1,
        employeeId: "",
        start: nextStart,
        end: nextEnd,
        note: null,
      },
    ]);

  const save = async () => {
    const shifts = noDuty ? [] : lines.map(({ employeeId, start, end, note }) => ({ employeeId, start, end, note }));
    const problem = noDuty ? null : shiftsProblem(shifts, duty.start, duty.end, duty.offDates);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/plantao-recesso", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodId: duty.periodId, teamKey: team.key, noDuty, shifts }),
      });
      const body = (await response.json().catch(() => null)) as (RecessDuty & { error?: string }) | null;
      if (!response.ok || !body?.teams) throw new Error(body?.error ?? "Não foi possível salvar o plantão.");
      onSaved(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o plantão.");
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-[#e6eff1] px-6 py-4">
          <DialogTitle>Plantão do recesso: {team.label}</DialogTitle>
          <DialogDescription>
            Quem responde pela equipe de {rangeLabel(duty.start, duty.end)}. Se for dividido, inclua uma linha por pessoa.
            {duty.offDates.length > 0 && ` Em ${datesLabel(duty.offDates)} ninguém trabalha.`} Os dias de plantão não são descontados das
            férias.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto px-6 py-4">
          <label className="flex min-h-11 items-center gap-3 text-sm text-[#0d2a38]">
            <input
              type="checkbox"
              checked={noDuty}
              onChange={(event) => {
                setNoDuty(event.target.checked);
                setError(null);
              }}
              className="size-4 accent-[#347796]"
            />
            Esta equipe não terá plantão no recesso
          </label>

          {!noDuty && (
            <>
              <ul className="divide-y divide-[#e6eff1] border-y border-[#e6eff1]">
                {lines.map((line, index) => (
                  <li key={line.key} className="grid grid-cols-2 items-end gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_9.5rem_9.5rem_2.25rem]">
                    <div className="col-span-2 min-w-0 sm:col-span-1">
                      <label className={FIELD_LABEL} htmlFor={`plantao-pessoa-${line.key}`}>
                        Pessoa
                      </label>
                      <Select value={line.employeeId} onValueChange={(employeeId) => change(line.key, { employeeId })}>
                        <SelectTrigger id={`plantao-pessoa-${line.key}`} size="sm" className="w-full">
                          <SelectValue placeholder="Escolha a pessoa" />
                        </SelectTrigger>
                        <SelectContent align="start">
                          {fromTeam.length > 0 && (
                            <SelectGroup>
                              <SelectLabel>Da equipe</SelectLabel>
                              {fromTeam.map((person) => (
                                <SelectItem key={person.id} value={person.id}>
                                  {person.name}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          )}
                          <SelectGroup>
                            <SelectLabel>Outras pessoas do escritório</SelectLabel>
                            {others.map((person) => (
                              <SelectItem key={person.id} value={person.id}>
                                {person.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className={FIELD_LABEL} htmlFor={`plantao-de-${line.key}`}>
                        De
                      </label>
                      <DatePickerField id={`plantao-de-${line.key}`} value={line.start} onChange={(start) => change(line.key, { start })} />
                    </div>
                    <div>
                      <label className={FIELD_LABEL} htmlFor={`plantao-ate-${line.key}`}>
                        Até
                      </label>
                      <DatePickerField id={`plantao-ate-${line.key}`} value={line.end} onChange={(end) => change(line.key, { end })} />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="order-last col-span-2 justify-self-end sm:order-none sm:col-span-1"
                      aria-label={`Remover a linha ${index + 1}`}
                      disabled={lines.length === 1}
                      onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                    <div className="col-span-2 sm:col-span-3">
                      <label className={FIELD_LABEL} htmlFor={`plantao-obs-${line.key}`}>
                        Observação (opcional, aparece para todo o escritório)
                      </label>
                      <Input
                        id={`plantao-obs-${line.key}`}
                        className="h-9"
                        maxLength={MAX_NOTE}
                        placeholder="Ex.: só casos urgentes, pelo Teams"
                        value={line.note ?? ""}
                        onChange={(event) => change(line.key, { note: event.target.value || null })}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <Button type="button" variant="outline" size="sm" onClick={add} disabled={lines.length >= MAX_SHIFTS}>
                <Plus className="size-4" aria-hidden />
                Adicionar pessoa
              </Button>
              {gaps.length > 0 && (
                <p className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    Sem ninguém em {gaps.map((gap) => rangeLabel(gap.start, gap.end)).join(", ")}. Dá para salvar assim, se a equipe não tiver
                    plantão nesses dias.
                  </span>
                </p>
              )}
            </>
          )}
        </div>

        <DialogFooter className="border-t border-[#e6eff1] px-6 py-3">
          {error && (
            <p role="alert" className="text-sm text-destructive sm:mr-auto sm:self-center">
              {error}
            </p>
          )}
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Salvando..." : "Salvar plantão"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
