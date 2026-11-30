"use client";

import { useEffect, useState } from "react";
import { BellRing, Download, Heart, History, Loader2, MessageCircle, MousePointerClick, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChoiceChips, InlineDelete } from "@/components/rh/form-controls";
import { AreaTile, PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall } from "@/lib/comunicados/client";
import { readRate, REMIND_COOLDOWN_HOURS } from "@/lib/comunicados/rules";
import type { CommsComment, ReadReport, ReadReportPerson } from "@/lib/comunicados/types";
import { cn } from "@/lib/utils";
import { INK, KindBadge, MUTED, PRIMARY, StateBadge, formatDayTime, whenLabel } from "./comms-visuals";

type Tab = "nao_leram" | "leram" | "clicaram" | "comentarios" | "curtidas";

function csvCell(value: string): string {
  return /[;"\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Lista de leitura em CSV (abre no Excel), montada no navegador. */
function exportCsv(report: ReadReport) {
  const header = ["Nome", "Área", "Cargo", "Situação", "Data"];
  const rows = [
    ...report.read.map((item) => [item.person.full_name, item.person.department ?? "", item.person.position ?? "", report.kind === "obrigatorio" ? "Confirmou" : "Leu", item.at ? formatDayTime(item.at) : ""]),
    ...report.unread.map((item) => [
      item.person.full_name,
      item.person.department ?? "",
      item.person.position ?? "",
      item.opened_at ? "Abriu e não confirmou" : report.kind === "obrigatorio" ? "Não abriu" : "Não leu",
      item.opened_at ? `Abriu em ${formatDayTime(item.opened_at)}` : item.reminded_at ? `Lembrado em ${formatDayTime(item.reminded_at)}` : "",
    ]),
  ];
  const csv = "﻿" + [header, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `leitura - ${report.subject.replace(/[\\/:*?"<>|]/g, "").slice(0, 60)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function PersonRow({ item, read, kind }: { item: ReadReportPerson; read: boolean; kind: ReadReport["kind"] }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <PersonPhoto person={item.person} size="sm" />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-medium", INK)}>{item.person.full_name}</span>
        <span className={cn("flex items-center gap-1.5 truncate text-xs", MUTED)}>
          <AreaTile area={item.person.department} className="size-4" />
          {item.person.department ?? "Sem área"}
        </span>
      </span>
      <span className={cn("shrink-0 text-right text-xs", MUTED)}>
        {read
          ? item.at
            ? `${kind === "obrigatorio" ? "Confirmou" : "Leu"} ${whenLabel(item.at)}`
            : "Leu"
          : item.opened_at
            ? `Abriu ${whenLabel(item.opened_at)}, sem confirmar`
            : item.reminded_at
              ? `Lembrado ${whenLabel(item.reminded_at)}`
              : kind === "obrigatorio"
                ? "Não abriu"
                : "Ainda não leu"}
      </span>
    </li>
  );
}

export function ReadReportDialog({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged?: () => void }) {
  const [report, setReport] = useState<ReadReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("nao_leram");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () =>
    commsCall<ReadReport>(`/api/rh/comunicados/${id}/leitura`)
      .then((data) => {
        setReport(data);
        if (data.feedz || !data.unread.length) setTab("leram");
      })
      .catch((caught: Error) => setError(caught.message));

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function remind() {
    setBusy(true);
    setError(null);
    try {
      const { reminded } = await commsCall<{ reminded: number }>(`/api/rh/comunicados/${id}/lembrar`, { method: "POST" });
      setNotice(reminded === 1 ? "Lembrete enviado para 1 pessoa." : `Lembrete enviado para ${reminded} pessoas.`);
      setAsking(false);
      await load();
      onChanged?.();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeComment(comment: CommsComment) {
    try {
      const { comments } = await commsCall<{ comments: CommsComment[] }>(`/api/comunicados/${id}/comentarios?comentario=${comment.id}`, { method: "DELETE" });
      setReport((current) => (current ? { ...current, comments } : current));
      onChanged?.();
    } catch (caught) {
      setError((caught as Error).message);
    }
  }

  const rate = report ? readRate(report.read.length, report.recipients) : null;

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="gap-2 border-b border-[#e6eef0] px-6 py-5 pr-14 text-left">
          <div className="flex flex-wrap items-center gap-2">
            {report && <StateBadge state={report.state} />}
            {report && <KindBadge kind={report.kind} />}
          </div>
          <DialogTitle className="text-lg leading-snug">{report?.subject ?? "Leitura do comunicado"}</DialogTitle>
          <DialogDescription>Quem recebeu, quem já leu e o que disseram.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {!report ? (
            <div className="grid min-h-48 place-items-center">
              {error ? <p className="text-sm text-red-700">{error}</p> : <Loader2 className="size-6 animate-spin text-[#1d7086]" aria-label="Carregando" />}
            </div>
          ) : (
            <>
              {report.reconfirm && (
                <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <RefreshCw className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
                  <span>
                    Nova confirmação pedida em {formatDayTime(report.reconfirm.at)}, depois de mudar o conteúdo.
                    {report.reconfirm.previous > 0 &&
                      ` ${report.reconfirm.previous === 1 ? "1 confirmação da versão anterior ficou guardada" : `${report.reconfirm.previous} confirmações da versão anterior ficaram guardadas`} no histórico.`}
                  </span>
                </p>
              )}
              {report.feedz && (
                <p className="flex gap-2 rounded-xl bg-[#f6f9fa] px-4 py-3 text-sm text-[#3b5560]">
                  <History className="mt-0.5 size-4 shrink-0 text-[#3e84a8]" aria-hidden />
                  <span>
                    Veio do Feedz. Lá, <strong className={INK}>{report.feedz.read}</strong> leram e <strong className={INK}>{report.feedz.unread}</strong> não leram. A lista
                    abaixo mostra quem leu pelo Feedz; quem entrou depois não aparece como pendente.
                  </span>
                </p>
              )}

              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="rounded-xl border border-[#e3ecef] px-3 py-3 sm:px-4">
                  <p className={cn("text-xs", MUTED)}>{report.kind === "obrigatorio" ? "Confirmaram" : "Leram"}</p>
                  <p className={cn("text-2xl font-semibold tabular-nums", INK)}>
                    {report.read.length}{" "}
                    <span className={cn("text-sm font-normal", MUTED)}>de {report.feedz ? report.feedz.read + report.feedz.unread : report.recipients}</span>
                  </p>
                </div>
                <div className="rounded-xl border border-[#e3ecef] px-3 py-3 sm:px-4">
                  <p className={cn("text-xs", MUTED)}>Leitura</p>
                  <p className={cn("text-2xl font-semibold tabular-nums", INK)}>
                    {report.feedz ? (readRate(report.feedz.read, report.feedz.read + report.feedz.unread) ?? 0) : (rate ?? 0)}%
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-[#e3ecef] px-3 py-3 sm:px-4">
                  <span className={cn("inline-flex items-center gap-1.5 text-sm", INK)} title="Curtidas">
                    <Heart className="size-4 text-rose-500" aria-hidden />
                    <span className="font-semibold tabular-nums">{report.likers.length}</span>
                    <span className="sr-only">{report.likers.length === 1 ? "curtida" : "curtidas"}</span>
                  </span>
                  <span className={cn("inline-flex items-center gap-1.5 text-sm", INK)} title="Comentários">
                    <MessageCircle className="size-4 text-[#3e84a8]" aria-hidden />
                    <span className="font-semibold tabular-nums">{report.comments.length}</span>
                    <span className="sr-only">{report.comments.length === 1 ? "comentário" : "comentários"}</span>
                  </span>
                  {report.cta && (
                    <span className={cn("inline-flex items-center gap-1.5 text-sm", INK)} title={`Cliques em “${report.cta.label}”`}>
                      <MousePointerClick className="size-4 text-[#1d7086]" aria-hidden />
                      <span className="font-semibold tabular-nums">{report.clicked.length}</span>
                      <span className="sr-only">{report.clicked.length === 1 ? "clique no botão" : "cliques no botão"}</span>
                    </span>
                  )}
                </div>
              </div>

              {!report.feedz && report.by_area.length > 1 && (
                <section className="space-y-2.5">
                  <h3 className={cn("text-sm font-semibold", INK)}>Por área</h3>
                  <ul className="space-y-2">
                    {report.by_area.map((area) => {
                      const value = readRate(area.read, area.total) ?? 0;
                      return (
                        <li key={area.area} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                          <span className={cn("flex min-w-0 items-center gap-1.5 truncate", INK)}>
                            <AreaTile area={area.area} className="size-5" />
                            <span className="truncate">{area.area}</span>
                          </span>
                          <span className="h-2 overflow-hidden rounded-full bg-[#e9f0f2]">
                            <span className="block h-full rounded-full bg-[linear-gradient(90deg,#2bb3b1,#0f6f80)]" style={{ width: `${value}%` }} />
                          </span>
                          <span className={cn("w-16 text-right text-xs tabular-nums", MUTED)}>
                            {area.read}/{area.total}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              <ChoiceChips
                label="Lista"
                size="sm"
                value={tab}
                onChange={setTab}
                options={[
                  ...(report.feedz ? [] : [{ value: "nao_leram" as const, label: report.kind === "obrigatorio" ? "Não confirmaram" : "Não leram", count: report.unread.length }]),
                  { value: "leram" as const, label: report.kind === "obrigatorio" ? "Confirmaram" : "Leram", count: report.read.length },
                  ...(report.cta ? [{ value: "clicaram" as const, label: "Clicaram no botão", count: report.clicked.length }] : []),
                  { value: "comentarios" as const, label: "Comentários", count: report.comments.length },
                  { value: "curtidas" as const, label: "Curtidas", count: report.likers.length },
                ]}
              />

              {tab === "nao_leram" || tab === "leram" ? (
                (tab === "leram" ? report.read : report.unread).length ? (
                  <ul className="divide-y divide-[#f0f4f5]">
                    {(tab === "leram" ? report.read : report.unread).map((item) => (
                      <PersonRow key={item.person.id} item={item} read={tab === "leram"} kind={report.kind} />
                    ))}
                  </ul>
                ) : (
                  <p className={cn("py-6 text-center text-sm", MUTED)}>{report.kind === "obrigatorio"
                    ? tab === "leram"
                      ? "Ninguém confirmou ainda."
                      : "Todo mundo já confirmou."
                    : tab === "leram"
                      ? "Ninguém leu ainda."
                      : "Todo mundo já leu."}</p>
                )
              ) : tab === "clicaram" ? (
                report.clicked.length ? (
                  <ul className="divide-y divide-[#f0f4f5]">
                    {report.clicked.map((item) => (
                      <li key={item.person.id} className="flex items-center gap-3 py-2.5">
                        <PersonPhoto person={item.person} size="sm" />
                        <span className={cn("min-w-0 flex-1 truncate text-sm font-medium", INK)}>{item.person.full_name}</span>
                        <span className={cn("shrink-0 text-xs", MUTED)}>{item.at ? `Clicou ${whenLabel(item.at)}` : "Clicou"}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={cn("py-6 text-center text-sm", MUTED)}>Ninguém clicou no botão ainda.</p>
                )
              ) : tab === "comentarios" ? (
                report.comments.length ? (
                  <ul className="space-y-3">
                    {report.comments.map((comment) => (
                      <li key={comment.id} className="flex gap-3">
                        <PersonPhoto person={comment.author} size="sm" className="mt-0.5" />
                        <div className="min-w-0 flex-1 rounded-xl bg-[#f6f9fa] px-3.5 py-2.5">
                          <p className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span className={cn("font-semibold", INK)}>{comment.author?.name ?? "Colaborador"}</span>
                            <span className={MUTED}>{whenLabel(comment.created_at)}</span>
                            <span className="ml-auto">
                              <InlineDelete
                                label={`Apagar o comentário de ${comment.author?.name ?? "colaborador"}`}
                                question="Apagar?"
                                onConfirm={() => removeComment(comment)}
                              />
                            </span>
                          </p>
                          <p className={cn("mt-1 whitespace-pre-line break-words text-sm leading-6", INK)}>{comment.body}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={cn("py-6 text-center text-sm", MUTED)}>Nenhum comentário.</p>
                )
              ) : report.likers.length ? (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {report.likers.map((person) => (
                    <li key={person.id} className="flex items-center gap-2.5 rounded-xl border border-[#eef3f5] px-3 py-2">
                      <PersonPhoto person={person} size="sm" />
                      <span className={cn("min-w-0 truncate text-sm", INK)}>{person.full_name}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={cn("py-6 text-center text-sm", MUTED)}>Nenhuma curtida.</p>
              )}
              {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
            </>
          )}
        </div>

        {report && (
          <footer className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#e6eef0] px-6 py-4">
            {error && <p className="basis-full text-sm text-red-700">{error}</p>}
            <Button variant="outline" onClick={() => exportCsv(report)} className="h-10 rounded-xl">
              <Download className="size-4" aria-hidden />
              Exportar lista
            </Button>
            {asking ? (
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                <span className={cn("basis-full text-right text-sm font-medium sm:basis-auto", INK)}>
                  Lembrar {report.unread.length === 1 ? "1 pessoa" : `${report.unread.length} pessoas`}?
                </span>
                <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>
                  Voltar
                </Button>
                <Button onClick={remind} disabled={busy} className={cn("h-10 rounded-xl", PRIMARY)}>
                  {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BellRing className="size-4" aria-hidden />}
                  Lembrar
                </Button>
              </div>
            ) : report.can_remind ? (
              <Button onClick={() => setAsking(true)} className={cn("ml-auto h-10 rounded-xl", PRIMARY)}>
                <BellRing className="size-4" aria-hidden />
                Lembrar quem não leu
              </Button>
            ) : (
              report.source === "orqestrai" &&
              report.state === "no_ar" &&
              report.unread.length > 0 &&
              report.last_reminder_at && (
                <p className={cn("ml-auto text-sm", MUTED)}>
                  Último lembrete {whenLabel(report.last_reminder_at)}. O próximo libera {REMIND_COOLDOWN_HOURS} horas depois.
                </p>
              )
            )}
          </footer>
        )}
      </DialogContent>
    </Dialog>
  );
}
