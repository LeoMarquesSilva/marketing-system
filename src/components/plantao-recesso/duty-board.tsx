"use client";

import { useEffect, useState } from "react";
import { EmployeeAvatar } from "@/components/ferias/employee-avatar";
import { DutyDialog } from "@/components/plantao-recesso/duty-dialog";
import { Button } from "@/components/ui/button";
import { rangeLabel } from "@/lib/plantao-recesso/rules";
import type { DutyShift, DutyTeam, RecessDuty } from "@/lib/plantao-recesso/types";
import { cn } from "@/lib/utils";

/** Id do bloco na tela inicial: a pendência e o link enviado aos gestores apontam para cá. */
export const DUTY_ANCHOR = "plantao";

function ShiftLine({ shift, today, offDates }: { shift: DutyShift; today: string; offDates: string[] }) {
  const onDuty = shift.start <= today && today <= shift.end && !offDates.includes(today);
  const over = shift.end < today;
  return (
    <li className={cn("flex items-start gap-2.5", over && "opacity-60")}>
      <EmployeeAvatar name={shift.person.name} avatarUrl={shift.person.avatarUrl} className="size-7" fallbackClassName="text-[11px]" />
      <div className="min-w-0 flex-1 py-1 text-sm leading-5">
        <span className="font-medium text-[#0d2a38]">{shift.person.name}</span>
        <span className="ml-2 tabular-nums text-[#5a717b]">{rangeLabel(shift.start, shift.end)}</span>
        {onDuty && <span className="ml-2 rounded-full bg-[#cdeff0] px-2 py-0.5 text-xs font-semibold text-[#1f6f72]">Hoje</span>}
        {shift.note && <p className="break-words text-xs text-[#5a717b]">{shift.note}</p>}
      </div>
    </li>
  );
}

function TeamRow({ team, today, offDates, onEdit }: { team: DutyTeam; today: string; offDates: string[]; onEdit: () => void }) {
  const pending = team.status === "pendente";
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
      <p className="text-sm font-semibold leading-7 text-[#0d2a38]">{team.label}</p>
      {team.status === "informado" ? (
        <ul className="order-3 col-span-2 sm:order-2 sm:col-span-1">
          {team.shifts.map((shift) => (
            <ShiftLine key={`${shift.person.id}-${shift.start}-${shift.end}`} shift={shift} today={today} offDates={offDates} />
          ))}
        </ul>
      ) : (
        <p className="order-3 col-span-2 text-sm leading-7 text-[#5a717b] sm:order-2 sm:col-span-1">{pending ? "A definir" : "Sem plantão"}</p>
      )}
      {team.canEdit && (
        <Button
          size="xs"
          variant={pending && team.asked ? "default" : "ghost"}
          className="order-2 sm:order-3"
          onClick={onEdit}
          aria-label={`${pending ? "Informar" : "Editar"} o plantão: ${team.label}`}
        >
          {pending ? "Informar" : "Editar"}
        </Button>
      )}
    </li>
  );
}

/** Quem responde por cada equipe no recesso, com a edição para quem lidera. */
export function DutyBoard({ duty, today, onSaved }: { duty: RecessDuty; today: string; onSaved: (duty: RecessDuty) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const team = duty.teams.find((item) => item.key === editing) ?? null;
  const divisions = [...new Set(duty.teams.map((item) => item.division))];
  const answered = duty.teams.filter((item) => item.status !== "pendente").length;

  // O bloco só existe depois que os dados chegam: o link com #plantao precisa rolar a tela agora.
  useEffect(() => {
    if (window.location.hash === `#${DUTY_ANCHOR}`) document.getElementById(DUTY_ANCHOR)?.scrollIntoView();
  }, []);

  return (
    <>
      <div className="grid gap-x-10 gap-y-4 px-5 pb-4 xl:grid-cols-2">
        {divisions.map((division) => (
          <div key={division}>
            <h3 className="pt-2 text-xs font-semibold uppercase text-[#48466e]">{division}</h3>
            <ul className="divide-y divide-[#e6eff1]">
              {duty.teams
                .filter((item) => item.division === division)
                .map((item) => (
                  <TeamRow key={item.key} team={item} today={today} offDates={duty.offDates} onEdit={() => setEditing(item.key)} />
                ))}
            </ul>
          </div>
        ))}
      </div>
      {duty.candidates.length > 0 && answered < duty.teams.length && (
        <p className="border-t border-[#e6eff1] px-5 py-3 text-xs text-[#5a717b]">
          {answered} de {duty.teams.length} equipes {answered === 1 ? "informou" : "informaram"}. Prazo para os gestores: {rangeLabel(duty.answerUntil, duty.answerUntil)}.
        </p>
      )}
      {team && (
        <DutyDialog
          key={team.key}
          duty={duty}
          team={team}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setEditing(null);
            onSaved(next);
          }}
        />
      )}
    </>
  );
}
