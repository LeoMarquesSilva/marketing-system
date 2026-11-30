"use client";

import { useEffect, useState } from "react";
import { Loader2, Target, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DateField, Stepper, SwitchRow } from "@/components/rh/form-controls";
import { commsCall as call } from "@/lib/comunicados/client";
import { GAMI_ACTIONS, MISSION_TEMPLATES, type GamiActionKey } from "@/lib/rh/gamificacao/catalog";
import type { Cycle, Mission } from "@/lib/rh/gamificacao/types";
import { cn } from "@/lib/utils";
import { ACTION_ICON, ACTION_TILE, BODY, FOCUS, INK, MUTED, PRIMARY } from "./gami-visuals";

interface Draft {
  id?: string;
  title: string;
  description: string;
  action_key: GamiActionKey;
  target: number;
  points: number;
  starts_on: string;
  ends_on: string;
  is_active: boolean;
}

function emptyDraft(cycle: Cycle): Draft {
  return { title: "", description: "", action_key: "feedback_enviado", target: 3, points: 100, starts_on: cycle.start, ends_on: cycle.end, is_active: true };
}

export function MissionDialog({
  open,
  onOpenChange,
  mission,
  cycle,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Missão para editar; sem ela, cria uma nova. */
  mission: Mission | null;
  cycle: Cycle;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(cycle));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDraft(mission ? { ...mission, description: mission.description ?? "" } : emptyDraft(cycle));
  }, [open, mission, cycle]);

  const patch = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }));
  const ready = draft.title.trim().length >= 3 && draft.ends_on >= draft.starts_on;

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await call("/api/rh/gamificacao/missoes", { method: "POST", body: { ...draft, title: draft.title.trim(), description: draft.description.trim() || null } });
      onOpenChange(false);
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar a missão.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent showCloseButton={false} className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="flex-row items-start gap-3 space-y-0 border-b border-[#eef3f5] px-5 py-4 text-left">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#eef1f8] text-[#48466e]">
            <Target className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className={cn("text-base font-semibold", INK)}>{mission ? "Editar missão" : "Nova missão"}</DialogTitle>
            <DialogDescription className={cn("text-[13px]", MUTED)}>Quem completar a meta dentro do período ganha os pontos da missão, uma vez.</DialogDescription>
          </div>
          <button type="button" onClick={() => onOpenChange(false)} aria-label="Fechar" className={cn("rounded-lg p-1.5 text-[#5a717b] hover:bg-[#f4f8f9]", FOCUS)}>
            <X className="size-4" aria-hidden />
          </button>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {!mission && (
            <section className="space-y-2">
              <h3 className={cn("text-sm font-semibold", INK)}>Começar de um modelo</h3>
              <div className="flex flex-wrap gap-1.5">
                {MISSION_TEMPLATES.map((template) => (
                  <button
                    key={template.title}
                    type="button"
                    onClick={() => patch({ ...template })}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors",
                      FOCUS,
                      draft.title === template.title ? "border-[#347796] bg-[#f1f8fa] text-[#1d5670]" : "border-[#e1ebee] text-[#3b5560] hover:border-[#9fc9d2]"
                    )}
                  >
                    {template.title}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 sm:col-span-2">
              <span className={cn("text-sm font-semibold", INK)}>Título</span>
              <Input value={draft.title} onChange={(event) => patch({ title: event.target.value.slice(0, 120) })} placeholder="Ex.: Reconheça 3 colegas" />
            </label>
            <label className="space-y-1.5 sm:col-span-2">
              <span className={cn("text-sm font-semibold", INK)}>Descrição</span>
              <Textarea value={draft.description} onChange={(event) => patch({ description: event.target.value.slice(0, 500) })} rows={2} className="resize-none" placeholder="O que a pessoa precisa fazer" />
            </label>
          </section>

          <section className="space-y-2">
            <h3 className={cn("text-sm font-semibold", INK)}>O que conta</h3>
            <div role="radiogroup" aria-label="Ação da missão" className="grid gap-1.5 sm:grid-cols-2">
              {GAMI_ACTIONS.map((action) => {
                const Icon = ACTION_ICON[action.key];
                const selected = draft.action_key === action.key;
                return (
                  <button
                    key={action.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => patch({ action_key: action.key })}
                    className={cn(
                      "flex min-h-11 items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left text-[13px] transition-colors",
                      FOCUS,
                      selected ? "border-[#347796] bg-[#f1f8fa] text-[#0d2a38]" : "border-[#e6eff1] text-[#3b5560] hover:border-[#9fc9d2]"
                    )}
                  >
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-md", ACTION_TILE[action.key])}>
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 leading-snug">{action.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className={cn("block text-sm font-semibold", INK)}>Meta</span>
              <Stepper label="Meta" value={draft.target} min={1} max={100} onChange={(target) => patch({ target })} suffix={draft.target === 1 ? "vez" : "vezes"} />
            </div>
            <div className="space-y-1.5">
              <span className={cn("block text-sm font-semibold", INK)}>Pontos ao completar</span>
              <Stepper label="Pontos" value={draft.points} min={0} max={5000} step={10} onChange={(value) => patch({ points: value })} />
            </div>
            <div className="space-y-1.5">
              <span className={cn("block text-sm font-semibold", INK)}>Começa em</span>
              <DateField label="Início da missão" value={draft.starts_on} onChange={(starts_on) => patch({ starts_on })} />
            </div>
            <div className="space-y-1.5">
              <span className={cn("block text-sm font-semibold", INK)}>Termina em</span>
              <DateField label="Fim da missão" value={draft.ends_on} min={draft.starts_on} onChange={(ends_on) => patch({ ends_on })} />
            </div>
          </section>

          <SwitchRow label="Missão ativa" hint="Desligada, some da tela do colaborador e não dá pontos" checked={draft.is_active} onChange={(is_active) => patch({ is_active })} />

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-[#eef3f5] px-5 py-4 sm:flex-row sm:items-center sm:justify-end">
          <button type="button" onClick={() => onOpenChange(false)} className={cn("h-10 rounded-lg px-4 text-sm font-semibold hover:bg-[#f4f8f9]", BODY, FOCUS)}>
            Cancelar
          </button>
          <button type="button" onClick={save} disabled={!ready || busy} className={cn("inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold", PRIMARY, FOCUS)}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {mission ? "Salvar missão" : "Criar missão"}
          </button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
