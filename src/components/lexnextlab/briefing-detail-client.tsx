"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ClipboardCopy,
  Copy,
  Eye,
  FileText,
  Lock,
  LockOpen,
  LoaderCircle,
  MessageCircle,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { briefingAsText } from "@/lib/lexnextlab/answers-text";
import {
  LAB_BRIEFINGS_PATH,
  briefingProgress,
  formatMoment,
  type BriefingStatus,
  type LabBriefingDetail,
} from "@/lib/lexnextlab/types";
import { BriefingAnswersView } from "./briefing-answers-view";
import {
  BriefingStatusBadge,
  ClientMark,
  FieldLabel,
  ProgressBar,
  SECTION_ICONS,
  briefingPublicUrl,
  briefingShareMessage,
  copyText,
  requestJson,
} from "./shared";

function useCopied(): [string | null, (key: string, text: string) => Promise<void>] {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    if (await copyText(text)) {
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1800);
    }
  };
  return [copied, copy];
}

function EditDialog({
  briefing,
  open,
  onOpenChange,
  onSaved,
}: {
  briefing: LabBriefingDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(briefing.title);
  const [intro, setIntro] = useState(briefing.intro);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(briefing.title);
    setIntro(briefing.intro);
    setError(null);
  }, [open, briefing]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await requestJson(`/api/lexnextlab/briefings/${briefing.id}`, { method: "PATCH", body: { title, intro } });
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <div className="border-b border-[#e6eef0] px-6 py-5 pr-12">
          <DialogTitle className="text-lg font-semibold text-[#0d2a38]">Título e recado</DialogTitle>
          <DialogDescription className="mt-1">As perguntas não mudam; o cliente vê o texto novo na próxima vez que abrir.</DialogDescription>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="space-y-1.5">
            <FieldLabel htmlFor="lab-edit-title">Título</FieldLabel>
            <Input id="lab-edit-title" value={title} onChange={(event) => setTitle(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <FieldLabel htmlFor="lab-edit-intro">Recado para o cliente</FieldLabel>
            <Textarea id="lab-edit-intro" rows={10} value={intro} onChange={(event) => setIntro(event.target.value)} />
          </div>
          {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-[#e6eef0] bg-[#fbfdfd] px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving || !title.trim()}>
            {saving && <LoaderCircle className="animate-spin" aria-hidden />}
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Timeline({ briefing }: { briefing: LabBriefingDetail }) {
  const items = [
    { label: "Criado", at: briefing.created_at, detail: briefing.created_by_name ? `por ${briefing.created_by_name}` : null },
    { label: "Primeira abertura", at: briefing.first_opened_at, detail: null },
    { label: "Última resposta salva", at: briefing.last_saved_at, detail: null },
    { label: "Enviado pelo cliente", at: briefing.submitted_at, detail: null },
  ];
  return (
    <ol className="space-y-3">
      {items.map((item) => (
        <li key={item.label} className="flex gap-3">
          <span
            className={cn(
              "mt-1.5 size-2.5 shrink-0 rounded-full",
              item.at ? "bg-[#347796]" : "border border-[#c4d3d8] bg-white"
            )}
            aria-hidden
          />
          <div>
            <p className={cn("text-sm", item.at ? "font-medium text-[#0d2a38]" : "text-[#8a9ca3]")}>{item.label}</p>
            <p className="text-xs text-[#5a717b]">
              {item.at ? `${formatMoment(item.at)}${item.detail ? ` ${item.detail}` : ""}` : "Ainda não"}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** LexNext Lab › Briefing: link, andamento e respostas. */
export function BriefingDetailClient({ id }: { id: string }) {
  const router = useRouter();
  const [briefing, setBriefing] = useState<LabBriefingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, copy] = useCopied();

  const load = useCallback(async () => {
    try {
      const data = await requestJson<{ briefing: LabBriefingDetail }>(`/api/lexnextlab/briefings/${id}`);
      setBriefing(data.briefing);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar.");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const progress = useMemo(() => (briefing ? briefingProgress(briefing.sections, briefing.answers) : null), [briefing]);

  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        {error}
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw aria-hidden />
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (!briefing || !progress) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-[#5a717b]">
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        Carregando briefing…
      </div>
    );
  }

  const link = briefingPublicUrl(briefing.token);
  const message = briefingShareMessage(briefing.client.contact_name, link);

  const setStatus = async (status: BriefingStatus) => {
    setBusy(true);
    try {
      await requestJson(`/api/lexnextlab/briefings/${briefing.id}`, { method: "PATCH", body: { status } });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await requestJson(`/api/lexnextlab/briefings/${briefing.id}`, { method: "DELETE" });
      router.push(LAB_BRIEFINGS_PATH);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível excluir.");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link href={LAB_BRIEFINGS_PATH} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#285f7a] hover:underline">
        <ArrowLeft className="size-4" aria-hidden />
        Briefings
      </Link>

      <section className="grid gap-px overflow-hidden rounded-lg border border-[#dce9eb] bg-[#e6eef0] shadow-[0_1px_3px_rgba(15,31,46,0.06)] lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5 bg-white p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <ClientMark name={briefing.client.name} segment={briefing.client.segment} logoUrl={briefing.client.logo_url} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold text-[#0d2a38]">{briefing.client.name}</h2>
                <BriefingStatusBadge status={briefing.status} />
              </div>
              <p className="text-sm text-[#3b5560]">{briefing.title}</p>
              {briefing.client.contact_name && (
                <p className="mt-0.5 text-xs text-[#5a717b]">
                  Para {briefing.client.contact_name}
                  {briefing.client.contact_role ? ` · ${briefing.client.contact_role}` : ""}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <p className="text-sm text-[#3b5560]">
                <span className="text-2xl font-semibold text-[#0d2a38] tabular-nums">{progress.answered}</span> de{" "}
                {progress.total} perguntas respondidas
              </p>
              <span className="text-sm font-medium text-[#285f7a] tabular-nums">
                {progress.total ? Math.round((progress.answered / progress.total) * 100) : 0}%
              </span>
            </div>
            <ProgressBar value={progress.answered} total={progress.total} className="h-2" />
          </div>

          <div className="space-y-2 rounded-md bg-[#f6fafb] p-4">
            <p className="text-xs font-medium text-[#5a717b]">Link do cliente (sem login)</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="min-w-0 flex-1 truncate rounded-md border border-[#dce9eb] bg-white px-3 py-2 font-mono text-xs text-[#0d2a38]">{link}</code>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void copy("link", link)}>
                  {copied === "link" ? <Check aria-hidden /> : <Copy aria-hidden />}
                  {copied === "link" ? "Copiado" : "Copiar link"}
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <a href={`/briefing/${briefing.token}?previa=1`} target="_blank" rel="noreferrer">
                    <Eye aria-hidden />
                    Ver como o cliente
                  </a>
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={() => void copy("msg", message)}>
                {copied === "msg" ? <Check aria-hidden /> : <MessageCircle aria-hidden />}
                {copied === "msg" ? "Mensagem copiada" : "Copiar mensagem com o link"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void copy("texto", briefingAsText(briefing.title, briefing.client.name, briefing.sections, briefing.answers))}
              >
                {copied === "texto" ? <Check aria-hidden /> : <ClipboardCopy aria-hidden />}
                {copied === "texto" ? "Respostas copiadas" : "Copiar respostas em texto"}
              </Button>
            </div>
          </div>
        </div>

        <aside className="space-y-5 bg-[#fbfdfd] p-5 sm:p-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#0d2a38]">Andamento</h3>
            <Timeline briefing={briefing} />
          </div>
          <div className="flex flex-wrap gap-2 border-t border-[#e6eef0] pt-4">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil aria-hidden />
              Título e recado
            </Button>
            {briefing.status === "encerrado" ? (
              <Button size="sm" variant="outline" onClick={() => void setStatus(briefing.submitted_at ? "respondido" : "aberto")} disabled={busy}>
                <LockOpen aria-hidden />
                Reabrir
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => void setStatus("encerrado")} disabled={busy} title="O link passa a só mostrar as respostas">
                <Lock aria-hidden />
                Encerrar
              </Button>
            )}
            {confirmDelete ? (
              <span className="flex flex-wrap items-center gap-2 text-sm text-rose-700">
                Excluir com as respostas?
                <Button size="sm" variant="destructive" onClick={() => void remove()} disabled={busy}>
                  Excluir
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                  Cancelar
                </Button>
              </span>
            ) : (
              <Button size="sm" variant="ghost" className="text-rose-700 hover:bg-rose-50" onClick={() => setConfirmDelete(true)}>
                <Trash2 aria-hidden />
                Excluir
              </Button>
            )}
          </div>
        </aside>
      </section>

      <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
        <nav aria-label="Etapas do briefing" className="lg:sticky lg:top-24 lg:self-start">
          <ol className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible">
            {briefing.sections.map((section) => {
              const Icon = SECTION_ICONS[section.icon] ?? FileText;
              const stats = progress.sections.find((s) => s.id === section.id);
              const complete = stats && stats.total > 0 && stats.answered === stats.total;
              return (
                <li key={section.id} className="shrink-0">
                  <a
                    href={`#secao-${section.id}`}
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-[#3b5560] transition-colors hover:bg-white hover:text-[#0d2a38]"
                  >
                    <Icon className="size-4 shrink-0 text-[#a9803c]" aria-hidden />
                    <span className="flex-1 whitespace-nowrap lg:whitespace-normal">{section.title}</span>
                    <span className={cn("text-xs tabular-nums", complete ? "font-semibold text-emerald-700" : "text-[#8a9ca3]")}>
                      {stats?.answered ?? 0}/{stats?.total ?? 0}
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>
        <BriefingAnswersView sections={briefing.sections} answers={briefing.answers} />
      </div>

      <EditDialog briefing={briefing} open={editing} onOpenChange={setEditing} onSaved={() => void load()} />
    </div>
  );
}
