"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, History, Loader2, Lock, NotebookPen, PencilLine, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceChips, InlineDelete } from "@/components/rh/form-controls";
import { AreaTile, PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall as call } from "@/lib/comunicados/client";
import type { ManagerNote, PersonDetail, TimelineKind } from "@/lib/rh/equipe/types";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { cn } from "@/lib/utils";
import {
  ActionLink,
  BODY,
  CARD,
  DATE_ICON,
  DATE_TILE,
  FOCUS,
  INK,
  MUTED,
  RELATION_LABEL,
  SignalTile,
  TIMELINE_ICON,
  TIMELINE_TILE,
  TONE_TEXT,
  dayOfMonth,
  formatDay,
  monthLabel,
} from "./equipe-visuals";

type Tab = "linha" | "anotacoes";
type KindFilter = "tudo" | "feedback" | "one_on_one" | "pdi" | "avaliacao" | "celebracao";

const KIND_FILTERS: Array<{ value: KindFilter; label: string; kinds: TimelineKind[] }> = [
  { value: "tudo", label: "Tudo", kinds: [] },
  { value: "feedback", label: "Feedback", kinds: ["feedback", "boa_pratica"] },
  { value: "one_on_one", label: "1:1", kinds: ["one_on_one"] },
  { value: "pdi", label: "PDI", kinds: ["pdi"] },
  { value: "avaliacao", label: "Avaliação", kinds: ["avaliacao"] },
  { value: "celebracao", label: "Celebrações", kinds: ["celebracao"] },
];

function NoteItem({ note, onSaved, onDeleted }: { note: ManagerNote; onSaved: (note: ManagerNote) => void; onDeleted: (id: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await call<ManagerNote>(`/api/equipe/notas/${note.id}`, { method: "PATCH", body: { body: text } }));
      setEditing(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-xl border border-[#e6eef1] bg-[#fbfdfd] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className={cn("text-[12px]", MUTED)}>
          {formatDay(note.created_at)}
          {note.updated_at.slice(0, 16) !== note.created_at.slice(0, 16) && " · editada"}
        </p>
        {!editing && (
          <span className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Editar anotação"
              onClick={() => setEditing(true)}
              className={cn("rounded p-1 text-[#9fb1b8] transition-colors hover:text-[#285f7a]", FOCUS)}
            >
              <PencilLine className="size-4" aria-hidden />
            </button>
            <InlineDelete
              idleClassName="p-2.5"
              label="Apagar anotação"
              question="Apagar?"
              onConfirm={async () => {
                await call(`/api/equipe/notas/${note.id}`, { method: "DELETE" });
                onDeleted(note.id);
              }}
            />
          </span>
        )}
      </div>
      {editing ? (
        <div className="mt-2 space-y-2">
          <Textarea value={text} onChange={(event) => setText(event.target.value)} rows={4} maxLength={8000} aria-label="Texto da anotação" />
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setText(note.body);
              }}
              className={cn("h-9 rounded-lg px-3 text-sm font-semibold text-[#3b5560] hover:bg-[#eef3f5]", FOCUS)}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy || !text.trim()}
              onClick={save}
              className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0f5f70] px-3 text-sm font-semibold text-white hover:bg-[#0c5262] disabled:opacity-50", FOCUS)}
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Salvar
            </button>
          </div>
        </div>
      ) : (
        <p className={cn("mt-1.5 whitespace-pre-wrap break-words text-sm", BODY)}>{note.body}</p>
      )}
    </li>
  );
}

/** As anotações ficam na janela (não somem ao trocar para a linha do tempo e voltar). */
function Notes({
  memberId,
  notes,
  setNotes,
}: {
  memberId: string;
  notes: ManagerNote[];
  setNotes: (update: (current: ManagerNote[]) => ManagerNote[]) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const note = await call<ManagerNote>(`/api/equipe/pessoa/${memberId}/notas`, { method: "POST", body: { body: text } });
      setNotes((current) => [note, ...current]);
      setText("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className={cn("flex items-center gap-2 text-sm", MUTED)}>
        <Lock className="size-4 shrink-0" aria-hidden />
        Só você vê estas anotações. Servem para preparar a 1:1 e lembrar combinados.
      </p>
      <div className="space-y-2">
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={3}
          maxLength={8000}
          placeholder="Ex.: pediu para acompanhar audiências de recuperação judicial no próximo trimestre."
          aria-label="Nova anotação"
        />
        {error && <p className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end">
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={add}
            className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0f5f70] px-4 text-sm font-semibold text-white hover:bg-[#0c5262] disabled:opacity-50", FOCUS)}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <NotebookPen className="size-4" aria-hidden />}
            Salvar anotação
          </button>
        </div>
      </div>
      {notes.length ? (
        <ul className="space-y-2.5">
          {notes.map((note) => (
            <NoteItem
              key={note.id}
              note={note}
              onSaved={(saved) => setNotes((current) => current.map((item) => (item.id === saved.id ? saved : item)))}
              onDeleted={(id) => setNotes((current) => current.filter((item) => item.id !== id))}
            />
          ))}
        </ul>
      ) : (
        <p className={cn("rounded-xl bg-[#f6f9fa] px-4 py-6 text-center text-sm", MUTED)}>Nenhuma anotação sobre esta pessoa ainda.</p>
      )}
    </div>
  );
}

function Timeline({ detail }: { detail: PersonDetail }) {
  const [filter, setFilter] = useState<KindFilter>("tudo");
  const counts = useMemo(() => {
    const map = new Map<KindFilter, number>();
    for (const option of KIND_FILTERS) {
      map.set(option.value, option.value === "tudo" ? detail.timeline.length : detail.timeline.filter((item) => option.kinds.includes(item.kind)).length);
    }
    return map;
  }, [detail.timeline]);
  const kinds = KIND_FILTERS.find((option) => option.value === filter)?.kinds ?? [];
  const items = filter === "tudo" ? detail.timeline : detail.timeline.filter((item) => kinds.includes(item.kind));
  const groups = useMemo(() => {
    const result: Array<{ month: string; items: typeof items }> = [];
    for (const item of items) {
      const month = monthLabel(item.at);
      const last = result.at(-1);
      if (last?.month === month) last.items.push(item);
      else result.push({ month, items: [item] });
    }
    return result;
  }, [items]);

  return (
    <div className="space-y-4">
      <ChoiceChips
        label="Filtrar a linha do tempo"
        value={filter}
        onChange={setFilter}
        options={KIND_FILTERS.filter((option) => option.value === "tudo" || (counts.get(option.value) ?? 0) > 0).map((option) => ({
          value: option.value,
          label: option.label,
          count: counts.get(option.value),
        }))}
      />
      {detail.hidden_feedbacks > 0 && (
        <p className={cn("flex items-center gap-2 rounded-xl bg-[#f6f9fa] px-3.5 py-2.5 text-sm", MUTED)}>
          <Lock className="size-4 shrink-0" aria-hidden />
          {detail.hidden_feedbacks === 1 ? "1 feedback privado" : `${detail.hidden_feedbacks} feedbacks privados`} no período: só quem enviou e quem recebeu abrem.
        </p>
      )}
      {groups.length ? (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.month}>
              <h4 className={cn("mb-2 text-[12px] font-semibold uppercase tracking-wide", MUTED)}>{group.month}</h4>
              <ol className="space-y-1">
                {group.items.map((item) => {
                  const Icon = TIMELINE_ICON[item.kind];
                  const content = (
                    <>
                      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", TIMELINE_TILE[item.kind])}>
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm font-medium", INK)}>{item.title}</span>
                        {item.detail && <span className={cn("block line-clamp-2 text-[12px]", MUTED)}>{item.detail}</span>}
                      </span>
                      <span className={cn("shrink-0 text-[12px] tabular-nums", MUTED)}>{dayOfMonth(item.at)}</span>
                      {item.href && <ChevronRight className="size-4 shrink-0 text-[#9fb1b8]" aria-hidden />}
                    </>
                  );
                  return (
                    <li key={item.id}>
                      {item.href ? (
                        <Link href={item.href} className={cn("-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-[#f4fafb]", FOCUS)}>
                          {content}
                        </Link>
                      ) : (
                        <div className="-mx-2 flex items-center gap-3 px-2 py-2">{content}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      ) : (
        <p className={cn("rounded-xl bg-[#f6f9fa] px-4 py-6 text-center text-sm", MUTED)}>Nada registrado nos últimos 12 meses.</p>
      )}
    </div>
  );
}

export function PersonDialog({ memberId, leaderId, person, onClose }: { memberId: string; leaderId: string | null; person: PdiPerson; onClose: () => void }) {
  const [detail, setDetail] = useState<PersonDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("linha");
  const [notes, setNotes] = useState<ManagerNote[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const query = leaderId ? `?gestor=${leaderId}` : "";
    call<PersonDetail>(`/api/equipe/pessoa/${memberId}${query}`)
      .then((result) => !cancelled && setDetail(result))
      .catch((caught) => !cancelled && setError(caught instanceof Error ? caught.message : "Não foi possível abrir a ficha."));
    return () => {
      cancelled = true;
    };
  }, [memberId, leaderId]);

  const member = detail?.member;
  const actions = member?.signals.map((signal) => signal.action).filter((action) => action?.href) ?? [];
  const uniqueActions = actions.filter((action, index) => actions.findIndex((other) => other?.href === action?.href) === index).slice(0, 3);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="flex-row items-start gap-4 space-y-0 border-b border-[#eef3f5] px-5 py-5 text-left sm:px-6">
          <PersonPhoto person={person} size="lg" className="size-16" />
          <div className="min-w-0 flex-1">
            <DialogTitle className={cn("truncate text-lg font-semibold", INK)}>{person.name}</DialogTitle>
            <DialogDescription asChild>
              <div className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm", MUTED)}>
                {person.department && <AreaTile area={person.department} className="size-5" />}
                <span>{[person.position, person.department].filter(Boolean).join(" · ") || "Cargo não informado"}</span>
                {member && (
                  <span className="rounded-full bg-[#eef3f5] px-2 py-0.5 text-[12px] font-medium text-[#3b5560]">
                    {RELATION_LABEL[member.relation]}
                    {member.relation !== "direto" && member.manager ? ` · gestor ${member.manager.name}` : ""}
                  </span>
                )}
              </div>
            </DialogDescription>
            {uniqueActions.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {uniqueActions.map((action, index) => (
                  <ActionLink key={action?.href} action={action ?? null} variant={index === 0 ? "solid" : "soft"} />
                ))}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className={cn("rounded-lg p-2 text-[#5a717b] hover:bg-[#eef3f5]", FOCUS)}>
            <X className="size-5" aria-hidden />
          </button>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {error ? (
            <p className="rounded-xl bg-red-50 px-4 py-6 text-center text-sm text-red-800">{error}</p>
          ) : !detail || !member ? (
            <div className="flex min-h-52 items-center justify-center">
              <Loader2 className="size-6 animate-spin text-[#347796]" aria-label="Carregando a ficha" />
            </div>
          ) : (
            <div className="space-y-6">
              <section>
                <h3 className={cn("mb-2.5 text-sm font-semibold", INK)}>Como está agora</h3>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {member.signals.map((signal) => (
                    <li key={signal.key} className={cn(CARD, "flex items-center gap-3 rounded-xl px-3 py-2.5 shadow-none")}>
                      <SignalTile signal={signal} size="md" />
                      <span className={cn("min-w-0 flex-1 text-sm", signal.tone === "alerta" || signal.tone === "atencao" ? cn("font-medium", TONE_TEXT[signal.tone]) : BODY)}>
                        {signal.label}
                      </span>
                    </li>
                  ))}
                </ul>
                {member.facts.comms_pending.length > 0 && (
                  <p className={cn("mt-2 text-[12px]", MUTED)}>Sem ciência: {member.facts.comms_pending.map((item) => item.subject).join(" · ")}</p>
                )}
              </section>

              {member.dates.length > 0 && (
                <section>
                  <h3 className={cn("mb-2.5 text-sm font-semibold", INK)}>Próximos 30 dias</h3>
                  <ul className="flex flex-wrap gap-2">
                    {member.dates.map((date) => {
                      const Icon = DATE_ICON[date.kind];
                      return (
                        <li key={`${date.kind}-${date.on}`} className="flex items-center gap-2 rounded-full border border-[#e6eef1] py-1 pl-1 pr-3 text-sm">
                          <span className={cn("grid size-6 place-items-center rounded-full", DATE_TILE[date.kind])}>
                            <Icon className="size-3.5" aria-hidden />
                          </span>
                          <span className={BODY}>{date.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              <section className="space-y-4">
                <ChoiceChips
                  label="Seção da ficha"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: "linha", label: "Linha do tempo", icon: History, count: detail.timeline.length },
                    { value: "anotacoes", label: "Minhas anotações", icon: NotebookPen, count: (notes ?? detail.notes).length },
                  ]}
                />
                {tab === "linha" ? <Timeline detail={detail} /> : <Notes memberId={memberId} notes={notes ?? detail.notes} setNotes={(update) => setNotes((current) => update(current ?? detail.notes))} />}
              </section>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
