"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AtSign,
  ClipboardPen,
  ExternalLink,
  FileText,
  Globe,
  ImageUp,
  LoaderCircle,
  Mail,
  MapPin,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CLIENT_STAGES,
  CLIENT_STAGE_HINTS,
  CLIENT_STAGE_LABELS,
  LAB_BRIEFINGS_PATH,
  LAB_PROPOSALS_PATH,
  formatMoment,
  formatMoney,
  type ClientInput,
  type ClientStage,
  type LabClientListItem,
} from "@/lib/lexnextlab/types";
import {
  BriefingStatusBadge,
  ChipChoice,
  ClientMark,
  ClientStageBadge,
  FieldLabel,
  InfoBlock,
  ProgressBar,
  ProposalStatusBadge,
  requestJson,
  teamFileHref,
  uploadTeamFile,
} from "./shared";

const SEGMENT_SUGGESTIONS = ["Agência de marketing", "Escritório de advocacia", "Empresa"];

type FormState = Record<keyof Omit<ClientInput, "stage">, string> & { stage: ClientStage };

function toForm(client: LabClientListItem | null): FormState {
  return {
    name: client?.name ?? "",
    segment: client?.segment ?? "",
    stage: client?.stage ?? "prospeccao",
    contact_name: client?.contact_name ?? "",
    contact_role: client?.contact_role ?? "",
    contact_email: client?.contact_email ?? "",
    contact_phone: client?.contact_phone ?? "",
    city: client?.city ?? "",
    website: client?.website ?? "",
    instagram: client?.instagram ?? "",
    notes: client?.notes ?? "",
    logo_path: client?.logo_path ?? "",
  };
}

function externalUrl(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function ContactLine({ icon: Icon, children, href }: { icon: typeof Mail; children: React.ReactNode; href?: string }) {
  const content = (
    <>
      <Icon className="size-4 shrink-0 text-[#5a717b]" aria-hidden />
      <span className="min-w-0 truncate">{children}</span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-[#285f7a] hover:underline">
      {content}
    </a>
  ) : (
    <p className="flex items-center gap-2 text-sm text-[#0d2a38]">{content}</p>
  );
}

function ClientReadView({ client }: { client: LabClientListItem }) {
  const contacts = [
    client.contact_email && { icon: Mail, text: client.contact_email, href: `mailto:${client.contact_email}` },
    client.contact_phone && {
      icon: Phone,
      text: client.contact_phone,
      href: `https://wa.me/${client.contact_phone.replace(/\D/g, "").replace(/^(?!55)/, "55")}`,
    },
    client.website && { icon: Globe, text: client.website, href: externalUrl(client.website) },
    client.instagram && {
      icon: AtSign,
      text: client.instagram,
      href: `https://instagram.com/${client.instagram.replace(/^@/, "")}`,
    },
    client.city && { icon: MapPin, text: client.city },
  ].filter(Boolean) as Array<{ icon: typeof Mail; text: string; href?: string }>;

  return (
    <div className="space-y-6">
      <InfoBlock icon={UserRound} title="Contato">
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr]">
          <div>
            <p className="text-sm font-semibold text-[#0d2a38]">{client.contact_name ?? "Não informado"}</p>
            {client.contact_role && <p className="text-sm text-[#5a717b]">{client.contact_role}</p>}
          </div>
          <div className="space-y-1.5">
            {contacts.length ? (
              contacts.map((item) => (
                <ContactLine key={item.text} icon={item.icon} href={item.href}>
                  {item.text}
                </ContactLine>
              ))
            ) : (
              <p className="text-sm text-[#8a9ca3]">Sem e-mail, telefone ou site.</p>
            )}
          </div>
        </div>
      </InfoBlock>

      <InfoBlock
        icon={ClipboardPen}
        title="Briefings"
        action={
          <Button asChild size="xs" variant="outline">
            <Link href={`${LAB_BRIEFINGS_PATH}?novo=${client.id}`}>
              <Plus aria-hidden />
              Novo briefing
            </Link>
          </Button>
        }
      >
        {client.briefings.length ? (
          <ul className="divide-y divide-[#eef3f4] rounded-md border border-[#dce9eb]">
            {client.briefings.map((briefing) => (
              <li key={briefing.id}>
                <Link
                  href={`${LAB_BRIEFINGS_PATH}/${briefing.id}`}
                  className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-[#f6fbfb] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-[#0d2a38]">{briefing.title}</span>
                      <BriefingStatusBadge status={briefing.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-[#5a717b]">
                      {briefing.first_opened_at
                        ? `Aberto pela última vez em ${formatMoment(briefing.last_opened_at)}`
                        : "O cliente ainda não abriu o link"}
                    </p>
                  </div>
                  <div className="w-full space-y-1 sm:w-40">
                    <p className="text-right text-xs text-[#5a717b] tabular-nums">
                      {briefing.answered_count} de {briefing.question_count} respondidas
                    </p>
                    <ProgressBar value={briefing.answered_count} total={briefing.question_count} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[#8a9ca3]">Nenhum briefing ainda.</p>
        )}
      </InfoBlock>

      <InfoBlock
        icon={FileText}
        title="Propostas"
        action={
          <Button asChild size="xs" variant="outline">
            <Link href={`${LAB_PROPOSALS_PATH}?novo=${client.id}`}>
              <Plus aria-hidden />
              Nova proposta
            </Link>
          </Button>
        }
      >
        {client.proposals.length ? (
          <ul className="divide-y divide-[#eef3f4] rounded-md border border-[#dce9eb]">
            {client.proposals.map((proposal) => (
              <li key={proposal.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`${LAB_PROPOSALS_PATH}?abrir=${proposal.id}`} className="text-sm font-medium text-[#0d2a38] hover:underline">
                      {proposal.title}
                    </Link>
                    <ProposalStatusBadge status={proposal.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-[#5a717b]">
                    Mensalidade {formatMoney(proposal.monthly_value)} · implantação {formatMoney(proposal.setup_value)}
                  </p>
                </div>
                {proposal.file_path && (
                  <a
                    href={teamFileHref(proposal.file_path)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#285f7a] hover:underline"
                  >
                    <ExternalLink className="size-4" aria-hidden />
                    Abrir PDF
                  </a>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[#8a9ca3]">Nenhuma proposta ainda.</p>
        )}
      </InfoBlock>

      {client.notes && (
        <InfoBlock icon={NotebookPen} title="Anotações">
          <p className="whitespace-pre-wrap text-sm leading-6 text-[#0d2a38]">{client.notes}</p>
        </InfoBlock>
      )}

      <p className="text-xs text-[#8a9ca3]">
        Cadastrado {client.created_by_name ? `por ${client.created_by_name} ` : ""}em {formatMoment(client.created_at)}.
      </p>
    </div>
  );
}

function ClientForm({
  form,
  setForm,
  logoPreview,
  onLogo,
  uploadingLogo,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  logoPreview: string | null;
  onLogo: (file: File) => void;
  uploadingLogo: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const set = (key: keyof FormState) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="group relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-[#c9b48a] bg-[#fcf9f5] text-[#a9803c] outline-none hover:border-[#a9803c] focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/30"
          aria-label="Enviar logo do cliente"
        >
          {logoPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoPreview} alt="" className="size-full bg-white object-contain p-2" />
          ) : uploadingLogo ? (
            <LoaderCircle className="size-6 animate-spin" aria-hidden />
          ) : (
            <ImageUp className="size-6" aria-hidden />
          )}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onLogo(file);
            event.target.value = "";
          }}
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <FieldLabel htmlFor="lab-client-name">Nome do cliente</FieldLabel>
          <Input id="lab-client-name" value={form.name} onChange={set("name")} placeholder="Ex.: Versa Publicidade" />
          <p className="text-xs text-[#5a717b]">Clique no círculo para enviar o logo (PNG, JPG, WebP ou SVG).</p>
        </div>
      </div>

      <div className="space-y-2">
        <FieldLabel htmlFor="lab-client-segment">Segmento</FieldLabel>
        <Input id="lab-client-segment" value={form.segment} onChange={set("segment")} placeholder="Ex.: Agência de marketing" />
        <div className="flex flex-wrap gap-1.5">
          {SEGMENT_SUGGESTIONS.map((segment) => (
            <button
              key={segment}
              type="button"
              onClick={() => setForm((current) => ({ ...current, segment }))}
              className="rounded-md border border-[#eddec3] bg-[#fcf9f5] px-2.5 py-1 text-xs text-[#6b5326] hover:border-[#c9b48a]"
            >
              {segment}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <FieldLabel hint={CLIENT_STAGE_HINTS[form.stage]}>Em que pé está</FieldLabel>
        <ChipChoice
          label="Em que pé está"
          value={form.stage}
          onChange={(stage) => setForm((current) => ({ ...current, stage }))}
          options={CLIENT_STAGES.map((stage) => ({ value: stage, label: CLIENT_STAGE_LABELS[stage], hint: CLIENT_STAGE_HINTS[stage] }))}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <FieldLabel htmlFor="lab-contact-name">Contato</FieldLabel>
          <Input id="lab-contact-name" value={form.contact_name} onChange={set("contact_name")} placeholder="Nome de quem conversa com a gente" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="lab-contact-role">Cargo</FieldLabel>
          <Input id="lab-contact-role" value={form.contact_role} onChange={set("contact_role")} placeholder="Ex.: Sócia, diretora" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="lab-contact-email">E-mail</FieldLabel>
          <Input id="lab-contact-email" type="email" value={form.contact_email} onChange={set("contact_email")} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="lab-contact-phone">Telefone / WhatsApp</FieldLabel>
          <Input id="lab-contact-phone" value={form.contact_phone} onChange={set("contact_phone")} placeholder="(19) 99999-9999" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="lab-website">Site</FieldLabel>
          <Input id="lab-website" value={form.website} onChange={set("website")} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="lab-instagram">Instagram</FieldLabel>
          <Input id="lab-instagram" value={form.instagram} onChange={set("instagram")} placeholder="@perfil" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel htmlFor="lab-city">Cidade</FieldLabel>
          <Input id="lab-city" value={form.city} onChange={set("city")} />
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="lab-notes" hint="Como chegou, o que foi conversado, próximos passos.">
          Anotações
        </FieldLabel>
        <Textarea id="lab-notes" rows={5} value={form.notes} onChange={set("notes")} />
      </div>
    </div>
  );
}

/**
 * Cliente do Lab num modal só: abre em leitura e "Editar" troca para o formulário.
 * `client` nulo = cadastro novo.
 */
export function ClientDialog({
  open,
  onOpenChange,
  client,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: LabClientListItem | null;
  onSaved: () => void;
}) {
  const creating = client === null;
  const [editing, setEditing] = useState(creating);
  const [form, setForm] = useState<FormState>(() => toForm(client));
  const [logoPreview, setLogoPreview] = useState<string | null>(client?.logo_url ?? null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEditing(client === null);
    setForm(toForm(client));
    setLogoPreview(client?.logo_url ?? null);
    setConfirmDelete(false);
    setError(null);
  }, [open, client]);

  const onLogo = async (file: File) => {
    setUploadingLogo(true);
    setError(null);
    try {
      const path = await uploadTeamFile("logo", file);
      setForm((current) => ({ ...current, logo_path: path }));
      setLogoPreview(URL.createObjectURL(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar o logo.");
    } finally {
      setUploadingLogo(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = { ...form, logo_path: form.logo_path || null };
      if (creating) await requestJson("/api/lexnextlab/clientes", { method: "POST", body });
      else await requestJson(`/api/lexnextlab/clientes/${client.id}`, { method: "PATCH", body });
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
    if (!client) return;
    setSaving(true);
    setError(null);
    try {
      await requestJson(`/api/lexnextlab/clientes/${client.id}`, { method: "DELETE" });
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
          {client && !editing ? (
            <ClientMark name={client.name} segment={client.segment} logoUrl={client.logo_url} size="lg" />
          ) : null}
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg font-semibold text-[#0d2a38]">
              {creating ? "Novo cliente do Lab" : editing ? `Editar ${client.name}` : client.name}
            </DialogTitle>
            <DialogDescription className="mt-1 flex flex-wrap items-center gap-2">
              {creating ? (
                "Escritório, agência ou empresa com quem estamos conversando."
              ) : (
                <>
                  <span>{client.segment ?? "Segmento não informado"}</span>
                  {!editing && <ClientStageBadge stage={client.stage} />}
                </>
              )}
            </DialogDescription>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {editing || !client ? (
            <ClientForm form={form} setForm={setForm} logoPreview={logoPreview} onLogo={onLogo} uploadingLogo={uploadingLogo} />
          ) : (
            <ClientReadView client={client} />
          )}
          {error && <p className="mt-4 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e6eef0] bg-[#fbfdfd] px-6 py-4">
          {!creating && editing ? (
            confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-rose-700">
                <span>Excluir o cliente, os briefings e as propostas dele?</span>
                <Button size="sm" variant="destructive" onClick={remove} disabled={saving}>
                  Excluir tudo
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                  Cancelar
                </Button>
              </div>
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
                  <X aria-hidden />
                  Cancelar
                </Button>
                <Button onClick={save} disabled={saving || uploadingLogo || !form.name.trim()}>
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
