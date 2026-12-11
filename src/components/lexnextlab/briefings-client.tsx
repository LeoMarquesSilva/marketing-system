"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ClipboardPen, Copy, Eye, LayoutTemplate, LoaderCircle, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  LAB_BRIEFINGS_PATH,
  formatMoment,
  type LabBriefingSummary,
  type LabClientListItem,
} from "@/lib/lexnextlab/types";
import {
  BriefingStatusBadge,
  ClientMark,
  FieldLabel,
  ProgressBar,
  briefingPublicUrl,
  copyText,
  requestJson,
} from "./shared";

type TemplateOption = { id: string; label: string; description: string; defaultTitle: string };

function activityText(briefing: LabBriefingSummary): string {
  if (briefing.submitted_at) return `Enviado em ${formatMoment(briefing.submitted_at)}`;
  if (briefing.last_saved_at) return `Última resposta em ${formatMoment(briefing.last_saved_at)}`;
  if (briefing.first_opened_at) return `Abriu em ${formatMoment(briefing.first_opened_at)}, sem respostas ainda`;
  return "O cliente ainda não abriu o link";
}

function CopyLinkButton({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async (event) => {
        event.preventDefault();
        if (await copyText(briefingPublicUrl(token))) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        }
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied ? "Copiado" : "Copiar link"}
    </Button>
  );
}

function NewBriefingDialog({
  open,
  onOpenChange,
  clients,
  templates,
  initialClientId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clients: LabClientListItem[];
  templates: TemplateOption[];
  initialClientId: string | null;
}) {
  const router = useRouter();
  const [clientId, setClientId] = useState<string | null>(initialClientId);
  const [template, setTemplate] = useState<string>(templates[0]?.id ?? "");
  const [title, setTitle] = useState(templates[0]?.defaultTitle ?? "");
  const [intro, setIntro] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Recado padrão do modelo, com o primeiro nome do contato.
  useEffect(() => {
    if (!open || !template) return;
    const contact = clients.find((c) => c.id === clientId)?.contact_name ?? "";
    const params = new URLSearchParams({ intro: template, contato: contact });
    requestJson<{ intro: string }>(`/api/lexnextlab/briefings?${params.toString()}`)
      .then((data) => setIntro(data.intro))
      .catch(() => undefined);
  }, [open, template, clientId, clients]);

  const create = async () => {
    if (!clientId) return;
    setSaving(true);
    setError(null);
    try {
      const { id } = await requestJson<{ id: string }>("/api/lexnextlab/briefings", {
        method: "POST",
        body: { client_id: clientId, template, title, intro },
      });
      router.push(`${LAB_BRIEFINGS_PATH}/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível criar.");
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <div className="border-b border-[#e6eef0] px-6 py-5 pr-12">
          <DialogTitle className="text-lg font-semibold text-[#0d2a38]">Novo briefing</DialogTitle>
          <DialogDescription className="mt-1">
            O cliente responde por um link, sem login. As respostas são salvas enquanto ele escreve.
          </DialogDescription>
        </div>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <div className="space-y-2">
            <FieldLabel>Cliente</FieldLabel>
            {clients.length ? (
              <div role="radiogroup" aria-label="Cliente" className="grid gap-2 sm:grid-cols-2">
                {clients.map((client) => {
                  const active = client.id === clientId;
                  return (
                    <button
                      key={client.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setClientId(client.id)}
                      className={cn(
                        "flex items-center gap-3 rounded-md border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/30",
                        active ? "border-[#347796] bg-[#eef7fa] ring-1 ring-[#347796]" : "border-[#dce9eb] bg-white hover:border-[#47cdd0]/60"
                      )}
                    >
                      <ClientMark name={client.name} segment={client.segment} logoUrl={client.logo_url} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-[#0d2a38]">{client.name}</span>
                        <span className="block truncate text-xs text-[#5a717b]">{client.contact_name ?? client.segment ?? ""}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-[#5a717b]">
                Cadastre o cliente primeiro em <Link href="/lexnextlab" className="font-medium text-[#285f7a] underline">Clientes</Link>.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <FieldLabel>Modelo</FieldLabel>
            <div className="grid gap-2">
              {templates.map((option) => {
                const active = option.id === template;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setTemplate(option.id);
                      setTitle(option.defaultTitle);
                    }}
                    className={cn(
                      "flex gap-3 rounded-md border px-4 py-3 text-left transition-colors",
                      active ? "border-[#347796] bg-[#eef7fa] ring-1 ring-[#347796]" : "border-[#dce9eb] bg-white hover:border-[#47cdd0]/60"
                    )}
                  >
                    <LayoutTemplate className="mt-0.5 size-5 shrink-0 text-[#a9803c]" aria-hidden />
                    <span>
                      <span className="block text-sm font-semibold text-[#0d2a38]">{option.label}</span>
                      <span className="block text-sm leading-6 text-[#5a717b]">{option.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <FieldLabel htmlFor="lab-briefing-title">Título</FieldLabel>
            <Input id="lab-briefing-title" value={title} onChange={(event) => setTitle(event.target.value)} />
          </div>

          <div className="space-y-1.5">
            <FieldLabel htmlFor="lab-briefing-intro" hint="Aparece na abertura do briefing. Dá para mudar depois.">
              Recado para o cliente
            </FieldLabel>
            <Textarea id="lab-briefing-intro" rows={8} value={intro} onChange={(event) => setIntro(event.target.value)} />
          </div>
          {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-[#e6eef0] bg-[#fbfdfd] px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={create} disabled={saving || !clientId || !title.trim()}>
            {saving && <LoaderCircle className="animate-spin" aria-hidden />}
            Criar briefing
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** LexNext Lab › Briefings. ?novo=<cliente> abre o cadastro já com o cliente escolhido. */
export function BriefingsClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [briefings, setBriefings] = useState<LabBriefingSummary[] | null>(null);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [clients, setClients] = useState<LabClientListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const novo = searchParams.get("novo");
  const [creating, setCreating] = useState(Boolean(novo));

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      requestJson<{ briefings: LabBriefingSummary[]; templates: TemplateOption[] }>("/api/lexnextlab/briefings"),
      requestJson<{ clients: LabClientListItem[] }>("/api/lexnextlab/clientes"),
    ])
      .then(([list, clientList]) => {
        if (!alive) return;
        setBriefings(list.briefings);
        setTemplates(list.templates);
        setClients(clientList.clients);
        setError(null);
      })
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : "Não foi possível carregar."));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const logos = new Map(clients.map((client) => [client.id, client]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm leading-6 text-[#3b5560]">
          O cliente abre o link, responde com calma e pode voltar quantas vezes quiser. Você acompanha aqui o quanto já foi respondido.
        </p>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          Novo briefing
        </Button>
      </div>

      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
          <Button size="sm" variant="outline" onClick={() => void load()}>
            <RefreshCw aria-hidden />
            Tentar de novo
          </Button>
        </div>
      ) : briefings === null ? (
        <div className="flex items-center gap-2 py-16 text-sm text-[#5a717b]">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Carregando briefings…
        </div>
      ) : briefings.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#c9b48a] bg-[#fcf9f5] px-6 py-12 text-center">
          <ClipboardPen className="mx-auto size-8 text-[#a9803c]" aria-hidden />
          <p className="mt-3 text-base font-semibold text-[#0d2a38]">Nenhum briefing ainda.</p>
          <p className="mt-1 text-sm text-[#5a717b]">Crie um para o cliente responder pelo link.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {briefings.map((briefing) => {
            const client = logos.get(briefing.client_id);
            return (
              <li
                key={briefing.id}
                className="group flex flex-col gap-4 rounded-lg border border-[#dce9eb] bg-white p-4 shadow-[0_1px_3px_rgba(15,31,46,0.06)] transition-colors hover:border-[#c9b48a] lg:flex-row lg:items-center lg:p-5"
              >
                <Link href={`${LAB_BRIEFINGS_PATH}/${briefing.id}`} className="flex min-w-0 flex-1 flex-col gap-4 outline-none focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/30 lg:flex-row lg:items-center">
                  <ClientMark name={briefing.client_name} segment={client?.segment ?? null} logoUrl={client?.logo_url ?? null} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[#0d2a38] group-hover:text-[#285f7a]">{briefing.client_name}</h3>
                      <BriefingStatusBadge status={briefing.status} />
                    </div>
                    <p className="text-sm text-[#3b5560]">{briefing.title}</p>
                    <p className="text-xs text-[#5a717b]">
                      {activityText(briefing)}
                      {briefing.created_by_name ? ` · criado por ${briefing.created_by_name}` : ""}
                    </p>
                  </div>
                  <div className="w-full space-y-1.5 lg:w-52">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-semibold text-[#0d2a38] tabular-nums">
                        {briefing.answered_count}
                        <span className="font-normal text-[#5a717b]"> de {briefing.question_count}</span>
                      </span>
                      <span className="text-xs text-[#5a717b]">respondidas</span>
                    </div>
                    <ProgressBar value={briefing.answered_count} total={briefing.question_count} />
                  </div>
                </Link>
                <div className="flex gap-2">
                  <CopyLinkButton token={briefing.token} />
                  <Button size="sm" variant="ghost" asChild>
                    <a href={`/briefing/${briefing.token}?previa=1`} target="_blank" rel="noreferrer" title="Ver como o cliente vê" aria-label="Ver como o cliente vê">
                      <Eye aria-hidden />
                    </a>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <NewBriefingDialog
        // Remonta a cada abertura (e quando os modelos chegam), com o formulário limpo.
        key={`${creating}-${templates.length}`}
        open={creating}
        onOpenChange={(open) => {
          setCreating(open);
          if (!open && novo) router.replace(LAB_BRIEFINGS_PATH);
        }}
        clients={clients}
        templates={templates}
        initialClientId={novo}
      />
    </div>
  );
}
