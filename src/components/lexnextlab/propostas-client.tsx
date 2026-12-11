"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarClock,
  CalendarDays,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  HandCoins,
  LoaderCircle,
  NotebookPen,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  LAB_PROPOSALS_PATH,
  PROPOSAL_STATUSES,
  PROPOSAL_STATUS_LABELS,
  formatBytes,
  formatDay,
  formatMoney,
  type LabClientListItem,
  type LabProposal,
  type ProposalStatus,
} from "@/lib/lexnextlab/types";
import {
  ChipChoice,
  ClientMark,
  FieldLabel,
  InfoBlock,
  ProposalStatusBadge,
  requestJson,
  teamFileHref,
  uploadTeamFile,
} from "./shared";

type FormState = {
  client_id: string | null;
  title: string;
  status: ProposalStatus;
  summary: string;
  setup_value: string;
  monthly_value: string;
  conditions: string;
  sent_on: string;
  valid_until: string;
  decided_on: string;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  notes: string;
};

function toForm(proposal: LabProposal | null, clientId: string | null): FormState {
  return {
    client_id: proposal?.client_id ?? clientId,
    title: proposal?.title ?? "",
    status: proposal?.status ?? "rascunho",
    summary: proposal?.summary ?? "",
    setup_value: proposal?.setup_value != null ? String(proposal.setup_value) : "",
    monthly_value: proposal?.monthly_value != null ? String(proposal.monthly_value) : "",
    conditions: proposal?.conditions ?? "",
    sent_on: proposal?.sent_on ?? "",
    valid_until: proposal?.valid_until ?? "",
    decided_on: proposal?.decided_on ?? "",
    file_path: proposal?.file_path ?? null,
    file_name: proposal?.file_name ?? null,
    file_size: proposal?.file_size ?? null,
    notes: proposal?.notes ?? "",
  };
}

function Money({ label, value, highlight }: { label: string; value: number | null; highlight?: boolean }) {
  return (
    <div className={cn("rounded-md px-4 py-3", highlight ? "bg-[#101f2e] text-white" : "bg-[#fcf9f5] text-[#0d2a38]")}>
      <p className={cn("text-xs", highlight ? "text-white/65" : "text-[#5a717b]")}>{label}</p>
      <p className={cn("mt-0.5 text-lg font-semibold tabular-nums", highlight && "text-[#e1c48d]")}>{formatMoney(value)}</p>
    </div>
  );
}

function ProposalRead({ proposal }: { proposal: LabProposal }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <Money label="Implantação (total)" value={proposal.setup_value} />
        <Money label="Mensalidade" value={proposal.monthly_value} highlight />
      </div>
      {proposal.summary && <p className="text-sm leading-6 text-[#0d2a38]">{proposal.summary}</p>}
      {proposal.conditions && (
        <InfoBlock icon={HandCoins} title="Condições">
          <p className="whitespace-pre-wrap text-sm leading-6 text-[#0d2a38]">{proposal.conditions}</p>
        </InfoBlock>
      )}
      <InfoBlock icon={CalendarDays} title="Datas">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-[#5a717b]">Enviada em</dt>
            <dd className={cn(proposal.sent_on ? "text-[#0d2a38]" : "text-[#8a9ca3]")}>{formatDay(proposal.sent_on)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5a717b]">Válida até</dt>
            <dd className={cn(proposal.valid_until ? "text-[#0d2a38]" : "text-[#8a9ca3]")}>{formatDay(proposal.valid_until)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5a717b]">Decisão do cliente</dt>
            <dd className={cn(proposal.decided_on ? "text-[#0d2a38]" : "text-[#8a9ca3]")}>{formatDay(proposal.decided_on)}</dd>
          </div>
        </dl>
      </InfoBlock>
      <InfoBlock
        icon={FileText}
        title="Arquivo enviado"
        action={
          proposal.file_path ? (
            <div className="flex gap-2">
              <Button size="xs" variant="outline" asChild>
                <a href={teamFileHref(proposal.file_path)} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden />
                  Abrir
                </a>
              </Button>
              <Button size="xs" variant="outline" asChild>
                <a href={teamFileHref(proposal.file_path, proposal.file_name)}>
                  <Download aria-hidden />
                  Baixar
                </a>
              </Button>
            </div>
          ) : null
        }
      >
        {proposal.file_path ? (
          <div className="space-y-2">
            <p className="text-sm text-[#3b5560]">
              {proposal.file_name} <span className="text-xs text-[#8a9ca3]">{formatBytes(proposal.file_size)}</span>
            </p>
            <iframe
              title={`PDF da proposta ${proposal.title}`}
              src={`${teamFileHref(proposal.file_path)}#view=FitH`}
              className="h-[26rem] w-full rounded-md border border-[#dce9eb] bg-[#f6fafb]"
            />
          </div>
        ) : (
          <p className="text-sm text-[#8a9ca3]">Nenhum PDF anexado.</p>
        )}
      </InfoBlock>
      {proposal.notes && (
        <InfoBlock icon={NotebookPen} title="Anotações">
          <p className="whitespace-pre-wrap text-sm leading-6 text-[#0d2a38]">{proposal.notes}</p>
        </InfoBlock>
      )}
    </div>
  );
}

function ProposalForm({
  form,
  setForm,
  clients,
  uploading,
  onFile,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  clients: LabClientListItem[];
  uploading: boolean;
  onFile: (file: File) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <FieldLabel>Cliente</FieldLabel>
        <div role="radiogroup" aria-label="Cliente" className="grid gap-2 sm:grid-cols-2">
          {clients.map((client) => {
            const active = client.id === form.client_id;
            return (
              <button
                key={client.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set("client_id", client.id)}
                className={cn(
                  "flex items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors",
                  active ? "border-[#347796] bg-[#eef7fa] ring-1 ring-[#347796]" : "border-[#dce9eb] bg-white hover:border-[#47cdd0]/60"
                )}
              >
                <ClientMark name={client.name} segment={client.segment} logoUrl={client.logo_url} size="sm" />
                <span className="truncate text-sm font-medium text-[#0d2a38]">{client.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="lab-prop-title">Título</FieldLabel>
        <Input id="lab-prop-title" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Ex.: Vistagem inteligente de publicações" />
      </div>

      <div className="space-y-2">
        <FieldLabel>Em que pé está</FieldLabel>
        <ChipChoice
          label="Situação da proposta"
          value={form.status}
          onChange={(status) => set("status", status)}
          options={PROPOSAL_STATUSES.map((status) => ({ value: status, label: PROPOSAL_STATUS_LABELS[status] }))}
        />
      </div>

      <div className="space-y-2">
        <FieldLabel hint="O PDF que foi (ou vai ser) enviado ao cliente.">Arquivo da proposta</FieldLabel>
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-[#c9b48a] bg-[#fcf9f5] px-4 py-3">
          <FileText className="size-5 text-[#a9803c]" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-sm text-[#0d2a38]">
            {form.file_name ? (
              <>
                {form.file_name} <span className="text-xs text-[#8a9ca3]">{formatBytes(form.file_size)}</span>
              </>
            ) : (
              <span className="text-[#8a9ca3]">Nenhum PDF anexado</span>
            )}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => fileInput.current?.click()} disabled={uploading}>
            {uploading ? <LoaderCircle className="animate-spin" aria-hidden /> : <FileUp aria-hidden />}
            {form.file_name ? "Trocar PDF" : "Anexar PDF"}
          </Button>
          {form.file_name && (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Tirar o PDF"
              onClick={() => setForm((current) => ({ ...current, file_path: null, file_name: null, file_size: null }))}
            >
              <X aria-hidden />
            </Button>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onFile(file);
              event.target.value = "";
            }}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <FieldLabel htmlFor="lab-prop-setup" hint="Valor total.">Implantação</FieldLabel>
          <CurrencyInput id="lab-prop-setup" value={form.setup_value} onChange={(value) => set("setup_value", value)} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="lab-prop-monthly" hint="Valor cheio por mês.">Mensalidade</FieldLabel>
          <CurrencyInput id="lab-prop-monthly" value={form.monthly_value} onChange={(value) => set("monthly_value", value)} />
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="lab-prop-conditions" hint="Parcelamento, descontos, créditos adicionais, validade, faturamento.">
          Condições
        </FieldLabel>
        <Textarea id="lab-prop-conditions" rows={4} value={form.conditions} onChange={(e) => set("conditions", e.target.value)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <FieldLabel>Enviada em</FieldLabel>
          <DatePickerField value={form.sent_on} onChange={(value) => set("sent_on", value)} placeholder="Escolher" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Válida até</FieldLabel>
          <DatePickerField value={form.valid_until} onChange={(value) => set("valid_until", value)} placeholder="Escolher" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Decisão do cliente</FieldLabel>
          <DatePickerField value={form.decided_on} onChange={(value) => set("decided_on", value)} placeholder="Escolher" />
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="lab-prop-summary">Resumo</FieldLabel>
        <Textarea id="lab-prop-summary" rows={3} value={form.summary} onChange={(e) => set("summary", e.target.value)} placeholder="O que a proposta resolve, em duas linhas." />
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="lab-prop-notes" hint="Retorno do cliente, objeções, próximos passos.">Anotações</FieldLabel>
        <Textarea id="lab-prop-notes" rows={4} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>
    </div>
  );
}

function ProposalDialog({
  open,
  onOpenChange,
  proposal,
  clients,
  initialClientId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposal: LabProposal | null;
  clients: LabClientListItem[];
  initialClientId: string | null;
  onSaved: () => void;
}) {
  const creating = proposal === null;
  const [editing, setEditing] = useState(creating);
  const [form, setForm] = useState<FormState>(() => toForm(proposal, initialClientId));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEditing(proposal === null);
    setForm(toForm(proposal, initialClientId));
    setConfirmDelete(false);
    setError(null);
  }, [open, proposal, initialClientId]);

  const client = clients.find((c) => c.id === (proposal?.client_id ?? form.client_id)) ?? null;

  const onFile = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const path = await uploadTeamFile("proposta", file);
      setForm((current) => ({ ...current, file_path: path, file_name: file.name, file_size: file.size }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar o PDF.");
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = {
        ...form,
        setup_value: form.setup_value ? Number(form.setup_value) : null,
        monthly_value: form.monthly_value ? Number(form.monthly_value) : null,
      };
      if (creating) await requestJson("/api/lexnextlab/propostas", { method: "POST", body });
      else await requestJson(`/api/lexnextlab/propostas/${proposal.id}`, { method: "PATCH", body });
      onSaved();
      if (creating) onOpenChange(false);
      else setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!proposal) return;
    setSaving(true);
    try {
      await requestJson(`/api/lexnextlab/propostas/${proposal.id}`, { method: "DELETE" });
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível excluir.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <div className="flex items-center gap-4 border-b border-[#e6eef0] px-6 py-5 pr-12">
          {client && !creating && <ClientMark name={client.name} segment={client.segment} logoUrl={client.logo_url} size="lg" />}
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg font-semibold text-[#0d2a38]">
              {creating ? "Nova proposta" : editing ? "Editar proposta" : proposal.title}
            </DialogTitle>
            <DialogDescription className="mt-1 flex flex-wrap items-center gap-2">
              {creating ? (
                "Guarde o PDF enviado, os valores e em que pé está a conversa."
              ) : (
                <>
                  <span>{proposal.client_name}</span>
                  {!editing && <ProposalStatusBadge status={proposal.status} />}
                </>
              )}
            </DialogDescription>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {editing || !proposal ? (
            <ProposalForm form={form} setForm={setForm} clients={clients} uploading={uploading} onFile={onFile} />
          ) : (
            <ProposalRead proposal={proposal} />
          )}
          {error && <p className="mt-4 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e6eef0] bg-[#fbfdfd] px-6 py-4">
          {!creating && editing ? (
            confirmDelete ? (
              <span className="flex flex-wrap items-center gap-2 text-sm text-rose-700">
                Excluir a proposta e o PDF?
                <Button size="sm" variant="destructive" onClick={() => void remove()} disabled={saving}>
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
            )
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            {editing ? (
              <>
                <Button variant="outline" onClick={() => (creating ? onOpenChange(false) : setEditing(false))} disabled={saving}>
                  Cancelar
                </Button>
                <Button onClick={() => void save()} disabled={saving || uploading || !form.client_id || !form.title.trim()}>
                  {saving && <LoaderCircle className="animate-spin" aria-hidden />}
                  {creating ? "Cadastrar" : "Salvar"}
                </Button>
              </>
            ) : (
              <Button onClick={() => setEditing(true)}>
                <Pencil aria-hidden />
                Editar
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** LexNext Lab › Propostas. ?novo=<cliente> cadastra; ?abrir=<proposta> abre o detalhe. */
export function PropostasClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [proposals, setProposals] = useState<LabProposal[] | null>(null);
  const [clients, setClients] = useState<LabClientListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const novo = searchParams.get("novo");
  const [creating, setCreating] = useState(Boolean(novo));
  const [openId, setOpenId] = useState<string | null>(searchParams.get("abrir"));

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      requestJson<{ proposals: LabProposal[] }>("/api/lexnextlab/propostas"),
      requestJson<{ clients: LabClientListItem[] }>("/api/lexnextlab/clientes"),
    ])
      .then(([list, clientList]) => {
        if (!alive) return;
        setProposals(list.proposals);
        setClients(clientList.clients);
        setError(null);
      })
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : "Não foi possível carregar."));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const byClient = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const open = proposals?.find((p) => p.id === openId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm leading-6 text-[#3b5560]">
          Cada proposta guarda o PDF enviado, os valores e a situação, para ninguém precisar procurar no e-mail.
        </p>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          Nova proposta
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
      ) : proposals === null ? (
        <div className="flex items-center gap-2 py-16 text-sm text-[#5a717b]">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Carregando propostas…
        </div>
      ) : proposals.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#c9b48a] bg-[#fcf9f5] px-6 py-12 text-center">
          <FileText className="mx-auto size-8 text-[#a9803c]" aria-hidden />
          <p className="mt-3 text-base font-semibold text-[#0d2a38]">Nenhuma proposta ainda.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {proposals.map((proposal) => {
            const client = byClient.get(proposal.client_id);
            return (
              <button
                key={proposal.id}
                type="button"
                onClick={() => setOpenId(proposal.id)}
                className="group flex flex-col rounded-lg border border-[#dce9eb] bg-white text-left shadow-[0_1px_3px_rgba(15,31,46,0.06)] transition-colors outline-none hover:border-[#c9b48a] focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/30"
              >
                <div className="flex items-start gap-3 px-4 pt-4">
                  <ClientMark name={proposal.client_name} segment={client?.segment ?? null} logoUrl={client?.logo_url ?? null} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-[#5a717b]">{proposal.client_name}</p>
                    <p className="text-base font-semibold text-[#0d2a38] group-hover:text-[#285f7a]">{proposal.title}</p>
                  </div>
                </div>
                <div className="px-4 pt-3">
                  <ProposalStatusBadge status={proposal.status} />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-px border-t border-[#eef3f4] bg-[#eef3f4]">
                  <div className="bg-white px-4 py-3">
                    <p className="text-xs text-[#5a717b]">Mensalidade</p>
                    <p className="text-sm font-semibold text-[#0d2a38] tabular-nums">{formatMoney(proposal.monthly_value)}</p>
                  </div>
                  <div className="bg-white px-4 py-3">
                    <p className="text-xs text-[#5a717b]">Implantação</p>
                    <p className="text-sm font-semibold text-[#0d2a38] tabular-nums">{formatMoney(proposal.setup_value)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 border-t border-[#eef3f4] px-4 py-2.5 text-xs text-[#5a717b]">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="size-3.5" aria-hidden />
                    {proposal.sent_on ? `Enviada em ${formatDay(proposal.sent_on)}` : "Data de envio não informada"}
                  </span>
                  {proposal.file_path && (
                    <span className="ml-auto inline-flex items-center gap-1 text-[#285f7a]">
                      <FileText className="size-3.5" aria-hidden />
                      PDF
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <ProposalDialog
        open={open !== null}
        onOpenChange={(value) => {
          if (!value) {
            setOpenId(null);
            if (searchParams.get("abrir")) router.replace(LAB_PROPOSALS_PATH);
          }
        }}
        proposal={open}
        clients={clients}
        initialClientId={null}
        onSaved={() => void load()}
      />
      <ProposalDialog
        open={creating}
        onOpenChange={(value) => {
          setCreating(value);
          if (!value && novo) router.replace(LAB_PROPOSALS_PATH);
        }}
        proposal={null}
        clients={clients}
        initialClientId={novo}
        onSaved={() => void load()}
      />
    </div>
  );
}
