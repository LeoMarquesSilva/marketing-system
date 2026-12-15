"use client";

import { useMemo, useState } from "react";
import {
  Check,
  CheckCheck,
  Copy,
  ExternalLink,
  Eye,
  Link2,
  Mail,
  MessageCircle,
  PartyPopper,
  Pencil,
  Phone,
  Search,
  Send,
  UserPlus,
  UserRoundX,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Input } from "@/components/ui/input";
import { PersonFace } from "@/components/pesquisas/shared";
import { cn } from "@/lib/utils";
import {
  invitePath,
  inviteUrl,
  stageOf,
  type BoardAction,
  type BoardInvite,
  type BoardPerson,
  type ConvitesBoard,
  HEADCOUNT_LABEL,
  HEADCOUNT_ORDER,
  type Headcount,
  type HeadcountCategory,
  type HeadcountPerson,
} from "@/lib/festa-convite";
import { getInitials } from "@/lib/ferias/filters";
import { ClientFace, ConsultantBadge, GROUP_ICON, IndividualBadge, StageBadge, copyText, formatDay, messageFor } from "./convites-festa-client";
import { SwitchRow } from "@/components/rh/form-controls";

export const DIALOG = "flex max-h-[90dvh] flex-col gap-0 p-0";
export const HEADER = "border-b border-[#e6eef0] px-5 py-4 pr-12";
export const FOOTER = "flex flex-wrap items-center justify-end gap-2 border-t border-[#e6eef0] px-5 py-3";
export const LABEL = "text-xs font-semibold uppercase text-muted-foreground";

const CHANNEL_LABEL = { whatsapp: "pelo WhatsApp", copia: "com a mensagem copiada", manual: "marcado à mão" } as const;

function Step({ icon: Icon, done, title, detail }: { icon: LucideIcon; done: boolean; title: string; detail?: string }) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full",
          done ? "bg-[#347796] text-white" : "border border-dashed border-slate-300 text-slate-400"
        )}
        aria-hidden
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 pt-1">
        <span className={cn("block text-sm", done ? "font-medium text-foreground" : "text-muted-foreground")}>{title}</span>
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
      </span>
    </li>
  );
}

/** Detalhe do convite: andamento, contato, mensagem pronta e ações. */
export function InviteDialog({
  invite,
  board,
  busy,
  onClose,
  onSendWhatsapp,
  onAct,
  onChangeSender,
  onEdit,
}: {
  invite: BoardInvite;
  board: ConvitesBoard;
  busy: boolean;
  onClose: () => void;
  onSendWhatsapp: () => void;
  onAct: (action: BoardAction, success?: string) => Promise<boolean>;
  onChangeSender: () => void;
  /** Editar nome, tipo, grupo, contato e acompanhante (só quem gerencia). */
  onEdit?: () => void;
}) {
  const [copied, setCopied] = useState<"msg" | "link" | null>(null);
  const [editingPhone, setEditingPhone] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [companion, setCompanion] = useState("");
  const [phone, setPhone] = useState(invite.phone.kind === "celular" ? (invite.phone.display ?? "") : "");
  const message = messageFor(invite, board);
  const mine = invite.senderUserId === board.viewer.userId;
  const sender = board.people.find((person) => person.userId === invite.senderUserId);
  const answered = invite.attending !== null;

  const copy = async (kind: "msg" | "link") => {
    await copyText(kind === "msg" ? message : inviteUrl(invite.token));
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 2000);
    if (kind === "msg" && !invite.sentAt && !invite.phone.waNumber && mine) {
      // Sem celular no cadastro: a cópia é o envio (a pessoa cola no contato que tiver).
      void onAct({ action: "mark_sent", inviteId: invite.id, channel: "copia" });
    }
  };

  const phoneLabel =
    invite.phone.kind === "celular"
      ? invite.phone.display
      : invite.phone.kind === "fixo"
        ? `${invite.phone.display} (fixo, sem WhatsApp)`
        : invite.phone.kind === "revisar"
          ? `${invite.phone.display} (confira o número)`
          : "Sem celular no cadastro";

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn(DIALOG, "sm:max-w-xl")}>
        <div className={cn(HEADER, "flex items-center gap-3")}>
          <ClientFace invite={invite} size="lg" />
          <div className="min-w-0">
            <DialogTitle className="flex flex-wrap items-center gap-2 text-base">
              {invite.name}
              {invite.consultant && <ConsultantBadge />}
              {!invite.consultant && !invite.plusOneAllowed && <IndividualBadge />}
              <StageBadge stage={stageOf(invite)} />
            </DialogTitle>
            <DialogDescription className="truncate text-sm">
              {[invite.company, invite.area].filter(Boolean).join(" · ") || "Cliente"}
            </DialogDescription>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section aria-label="Andamento">
            <ol className="grid gap-3 sm:grid-cols-3">
              <Step
                icon={Send}
                done={Boolean(invite.sentAt)}
                title={invite.sentAt ? `Enviado em ${formatDay(invite.sentAt)}` : "Ainda não enviado"}
                detail={invite.sentAt && invite.sentChannel ? CHANNEL_LABEL[invite.sentChannel] : undefined}
              />
              <Step
                icon={Eye}
                done={Boolean(invite.openedAt)}
                title={invite.openedAt ? `Abriu em ${formatDay(invite.openedAt)}` : "Não abriu o convite"}
              />
              <Step
                icon={invite.attending === false ? UserRoundX : CheckCheck}
                done={answered}
                title={invite.attending === true ? "Confirmou presença" : invite.attending === false ? "Não vai" : "Sem resposta"}
                detail={answered ? `em ${formatDay(invite.respondedAt)}` : undefined}
              />
            </ol>
            {invite.attending === true && (
              <div className="mt-3 grid gap-2 rounded-md bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
                <p className="flex items-center gap-2">
                  {invite.plusOne ? <UserPlus className="size-4 shrink-0" aria-hidden /> : <PartyPopper className="size-4 shrink-0" aria-hidden />}
                  {invite.plusOne && invite.plusOneName ? `Vai com 1 convidado: ${invite.plusOneName}` : "Vai sem convidado"}
                </p>
                {invite.dietary && (
                  <p className="flex items-center gap-2">
                    <UtensilsCrossed className="size-4 shrink-0" aria-hidden />
                    Restrição alimentar: {invite.dietary}
                  </p>
                )}
              </div>
            )}
          </section>

          {board.manager && !board.preview && (
            <section aria-label="Acompanhante" className="rounded-md border border-[#dce9eb] px-3 py-3">
              <SwitchRow
                icon={UserPlus}
                checked={invite.plusOneAllowed}
                onChange={(allowed) =>
                  void onAct(
                    { action: "set_plus_one_allowed", inviteId: invite.id, allowed },
                    allowed ? `${invite.firstName} pode levar 1 acompanhante.` : `O convite de ${invite.firstName} ficou individual.`
                  )
                }
                label="Pode levar 1 acompanhante"
                hint={
                  invite.plusOneAllowed
                    ? "O convite pergunta pelo convidado e o lugar dele fica reservado."
                    : "Convite individual: o convite e a mensagem pronta não falam em convidado."
                }
              />
            </section>
          )}

          <section aria-label="Resposta por fora" className="rounded-md border border-[#dce9eb] bg-[#f7fbfc] px-3 py-3">
            {answered ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="mr-auto min-w-48 text-sm text-foreground">
                  {invite.attending ? "Está como vai." : "Está como não vai."}{" "}
                  <span className="text-muted-foreground">Se a resposta mudou por WhatsApp, desfaça e registre de novo.</span>
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void onAct({ action: "set_answer", inviteId: invite.id, attending: null, plusOneName: null }, "Resposta desfeita: voltou para sem resposta.")}
                >
                  Desfazer resposta
                </Button>
              </div>
            ) : answering ? (
              <form
                className="grid gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const name = invite.plusOneAllowed ? companion.trim() : "";
                  const ok = await onAct(
                    { action: "set_answer", inviteId: invite.id, attending: true, plusOneName: name || null },
                    `${invite.firstName} marcado como vai${name ? ` com ${name}` : ""}.`
                  );
                  if (ok) setAnswering(false);
                }}
              >
                {invite.plusOneAllowed ? (
                  <>
                    <label htmlFor="convite-acompanhante" className={LABEL}>
                      Nome do convidado dele (deixe em branco se for sozinho)
                    </label>
                    <Input id="convite-acompanhante" value={companion} onChange={(event) => setCompanion(event.target.value)} placeholder="Nome e sobrenome" className="h-9 bg-white" autoFocus />
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Convite individual: confirma só ele.</p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setAnswering(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" size="sm" disabled={busy}>
                    <CheckCheck className="size-4" aria-hidden />
                    Confirmar que vai
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="mr-auto min-w-48 text-sm text-muted-foreground">Respondeu pelo WhatsApp ou de outro jeito? Registre aqui.</p>
                <Button variant="outline" size="sm" className="bg-white" disabled={busy} onClick={() => setAnswering(true)}>
                  <CheckCheck className="size-4" aria-hidden />
                  Vai
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-white"
                  disabled={busy}
                  onClick={() => void onAct({ action: "set_answer", inviteId: invite.id, attending: false, plusOneName: null }, `${invite.firstName} marcado como não vai.`)}
                >
                  <UserRoundX className="size-4" aria-hidden />
                  Não vai
                </Button>
              </div>
            )}
          </section>

          <section aria-label="Contato" className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div className="min-w-0">
              <p className={LABEL}>Celular</p>
              {editingPhone ? (
                <form
                  className="mt-1.5 flex gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (await onAct({ action: "set_phone", inviteId: invite.id, phone }, "Celular atualizado.")) setEditingPhone(false);
                  }}
                >
                  <Input aria-label="Celular com DDD" placeholder="(19) 91234-5678" value={phone} onChange={(event) => setPhone(event.target.value)} className="h-9" autoFocus />
                  <Button type="submit" size="sm" disabled={busy}>
                    Salvar
                  </Button>
                </form>
              ) : (
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground">
                  <Phone className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span>{phoneLabel}</span>
                  <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setEditingPhone(true)}>
                    <Pencil className="size-3" aria-hidden />
                    {invite.phone.kind === "celular" ? "Corrigir" : "Informar celular"}
                  </Button>
                </p>
              )}
            </div>
            <div className="min-w-0">
              <p className={LABEL}>E-mail</p>
              <p className="mt-1 flex items-center gap-2 text-sm text-foreground">
                <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{invite.email ?? "Sem e-mail no cadastro"}</span>
              </p>
            </div>
            {board.manager && (
              <div className="min-w-0 sm:col-span-2">
                <p className={LABEL}>Quem envia</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-3">
                  {sender ? (
                    <span className="flex items-center gap-2 text-sm text-foreground">
                      <PersonFace person={{ short_name: sender.name, avatar_url: sender.avatarUrl }} />
                      {sender.name}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                      A definir
                    </span>
                  )}
                  <Button variant="outline" size="sm" onClick={onChangeSender}>
                    {sender ? "Trocar" : "Definir"}
                  </Button>
                </div>
              </div>
            )}
          </section>

          {invite.logoUrl && (
            <section aria-label="Logo no convite" className="flex flex-wrap items-center gap-3 rounded-md border border-[#dce9eb] px-3 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={invite.logoUrl}
                alt=""
                className={cn("size-12 shrink-0 rounded-md border border-[#dce9eb] bg-white object-contain", !invite.showLogo && "opacity-40 grayscale")}
              />
              <div className="min-w-40 flex-1">
                <p className="text-sm font-medium text-foreground">{invite.showLogo ? "A logo aparece no convite" : "Logo oculta no convite"}</p>
                <p className="text-xs text-muted-foreground">Confira se esta é a logo certa{invite.company ? ` (${invite.company})` : ""}. Se não for, oculte.</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void onAct(
                    { action: "set_logo", inviteId: invite.id, show: !invite.showLogo },
                    invite.showLogo ? "Logo oculta neste convite." : "Logo de volta no convite."
                  )
                }
              >
                {invite.showLogo ? "Ocultar" : "Mostrar"}
              </Button>
            </section>
          )}

          <section aria-label="Mensagem">
            <div className="flex flex-wrap items-center gap-2">
              <p className={cn(LABEL, "mr-auto")}>Mensagem</p>
              <Button variant="ghost" size="xs" onClick={() => void copy("link")}>
                {copied === "link" ? <Check aria-hidden /> : <Link2 aria-hidden />}
                {copied === "link" ? "Link copiado" : "Copiar só o link"}
              </Button>
              <Button variant="secondary" size="xs" onClick={() => void copy("msg")}>
                {copied === "msg" ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied === "msg" ? "Copiada" : "Copiar mensagem"}
              </Button>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words rounded-md border border-[#dce9eb] bg-[#f7fbfc] px-3.5 py-3 text-sm leading-6 text-foreground">
              {message}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {mine
                ? "Você pode ajustar o texto no WhatsApp antes de enviar. O link é só deste cliente."
                : sender
                  ? `A mensagem sai em nome de ${sender.firstName}. O link é só deste cliente.`
                  : "Defina quem envia para a mensagem levar o nome do remetente."}
            </p>
          </section>
        </div>

        <div className={FOOTER}>
          <Button
            variant="ghost"
            size="sm"
            className="mr-auto"
            disabled={busy}
            onClick={() =>
              void onAct(
                invite.sentAt ? { action: "unmark_sent", inviteId: invite.id } : { action: "mark_sent", inviteId: invite.id, channel: "manual" },
                invite.sentAt ? "Envio desfeito." : "Marcado como enviado."
              )
            }
          >
            {invite.sentAt ? "Desfazer envio" : "Marcar como enviado"}
          </Button>
          {onEdit && board.manager && !board.preview && (
            <Button variant="outline" size="sm" onClick={onEdit} disabled={busy}>
              <Pencil className="size-4" aria-hidden />
              Editar dados
            </Button>
          )}
          <Button variant="outline" size="sm" asChild>
            <a href={`${invitePath(invite.token)}?previa=1`} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" aria-hidden />
              Ver convite
            </a>
          </Button>
          {mine && invite.phone.waNumber && (
            <Button size="sm" onClick={onSendWhatsapp} disabled={busy}>
              <MessageCircle className="size-4" aria-hidden />
              {invite.sentAt ? "Enviar de novo" : "Enviar no WhatsApp"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Escolha do remetente: sócios primeiro; a busca alcança qualquer pessoa da equipe. */
export function SenderDialog({
  title,
  count,
  people,
  current,
  busy,
  onClose,
  onPick,
}: {
  title: string;
  count: number;
  people: BoardPerson[];
  current: string | null;
  busy: boolean;
  onClose: () => void;
  onPick: (senderUserId: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    const pool = term ? people.filter((person) => person.name.toLowerCase().includes(term)) : people.filter((person) => person.partner || person.userId === current);
    return [...pool].sort((a, b) => Number(b.partner) - Number(a.partner) || a.name.localeCompare(b.name, "pt-BR"));
  }, [people, search, current]);

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn(DIALOG, "sm:max-w-lg")}>
        <div className={HEADER}>
          <DialogTitle className="text-base">{title}</DialogTitle>
          <DialogDescription className="text-sm">
            {count === 1 ? "A mensagem deste cliente sai em nome de quem você escolher." : `Vale para os ${count} clientes da área. Dá para trocar um a um depois.`}
          </DialogDescription>
        </div>
        <div className="border-b border-[#e6eef0] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input aria-label="Buscar pessoa da equipe" placeholder="Buscar outra pessoa da equipe" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" />
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Ninguém com esse nome.</li>}
          {shown.map((person) => (
            <li key={person.userId}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(person.userId)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left outline-none transition-colors hover:bg-[#47cdd0]/10 focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/40 disabled:opacity-60",
                  person.userId === current && "bg-[#f3fafb]"
                )}
              >
                <PersonFace person={{ short_name: person.name, avatar_url: person.avatarUrl }} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{person.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[person.position, person.department === "Sócio" ? null : person.department].filter(Boolean).join(" · ")}</span>
                </span>
                {person.userId === current && <Check className="size-4 shrink-0 text-[#347796]" aria-label="Remetente atual" />}
              </button>
            </li>
          ))}
        </ul>
        <div className={FOOTER}>
          {current && (
            <Button variant="ghost" size="sm" className="mr-auto" disabled={busy} onClick={() => onPick(null)}>
              Deixar sem remetente
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancelar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type HeadcountFilter = "previstos" | "confirmados" | "aguardando" | "recusados";
export interface HeadcountView {
  status: HeadcountFilter;
  group: HeadcountCategory | null;
}

const STATUS_FILTERS: { key: HeadcountFilter; label: string }[] = [
  { key: "previstos", label: "Previstos" },
  { key: "confirmados", label: "Confirmados" },
  { key: "aguardando", label: "Aguardando resposta" },
  { key: "recusados", label: "Não vão" },
];

const CATEGORY_ORDER: HeadcountCategory[] = HEADCOUNT_ORDER;

function matchesStatus(person: HeadcountPerson, filter: HeadcountFilter): boolean {
  if (filter === "previstos") return person.status !== "recusado";
  if (filter === "confirmados") return person.status === "confirmado";
  if (filter === "aguardando") return person.status === "sem_resposta";
  return person.status === "recusado";
}

const PERSON_STATUS: Record<HeadcountPerson["status"], { label: string; className: string }> = {
  confirmado: { label: "Confirmado", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  sem_resposta: { label: "Aguardando", className: "bg-slate-50 text-slate-700 ring-slate-200" },
  recusado: { label: "Não vai", className: "bg-rose-50 text-rose-800 ring-rose-200" },
};

/** Botão de filtro em formato de chip (situação, grupo). */
export function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/40",
        active ? "border-[#347796] bg-[#347796] text-white" : "border-[#dce9eb] bg-white text-foreground hover:border-[#47cdd0]/70"
      )}
    >
      {children}
    </button>
  );
}

function HeadcountFace({ person }: { person: HeadcountPerson }) {
  if (person.companionOf) {
    return (
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", person.reserved ? "border border-dashed border-slate-300 text-slate-400" : "bg-[#f3f6f7] text-[#3e84a8]")} aria-hidden>
        <UserPlus className="size-4" />
      </span>
    );
  }
  if (person.imageUrl && person.imageIsLogo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={person.imageUrl} alt="" className="size-10 shrink-0 rounded-md border border-[#dce9eb] bg-white object-contain" />;
  }
  if (person.imageUrl) return <PersonFace person={{ short_name: person.name, avatar_url: person.imageUrl }} />;
  return (
    <Avatar className="size-8 shrink-0 ring-1 ring-black/5">
      <AvatarFallback className="bg-[#f3f6f7] text-xs font-semibold text-[#315f73]">{getInitials(person.name)}</AvatarFallback>
    </Avatar>
  );
}

/** Quem está em cada número do quadro de lugares: cada linha é uma pessoa (um lugar), acompanhantes inclusive. */
export function HeadcountDialog({ headcount, initial, onClose }: { headcount: Headcount; initial: HeadcountView; onClose: () => void }) {
  const [status, setStatus] = useState<HeadcountFilter>(initial.status);
  const [group, setGroup] = useState<HeadcountCategory | null>(initial.group);
  const [search, setSearch] = useState("");

  const byStatus = useMemo(() => headcount.people.filter((person) => matchesStatus(person, status)), [headcount.people, status]);
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return byStatus.filter(
      (person) =>
        (!group || person.group === group) &&
        (!term ||
          person.name.toLowerCase().includes(term) ||
          (person.detail ?? "").toLowerCase().includes(term) ||
          (person.companionOf ?? "").toLowerCase().includes(term) ||
          (person.companionLabel ?? "").toLowerCase().includes(term))
    );
  }, [byStatus, group, search]);
  const categories = CATEGORY_ORDER.filter((key) => headcount.people.some((person) => person.group === key));
  const sections = categories.map((key) => ({ key, people: shown.filter((person) => person.group === key) })).filter((item) => item.people.length > 0);
  const statusLabel = STATUS_FILTERS.find((item) => item.key === status)?.label ?? "";

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn(DIALOG, "sm:max-w-2xl")}>
        <div className={HEADER}>
          <DialogTitle className="text-base">
            {statusLabel}
            {group ? ` · ${HEADCOUNT_LABEL[group]}` : ""}
          </DialogTitle>
          <DialogDescription className="text-sm">
            {shown.length} {shown.length === 1 ? "pessoa" : "pessoas"}. Cada pessoa é um lugar, e o acompanhante aparece em linha própria.
          </DialogDescription>
        </div>
        <div className="space-y-2.5 border-b border-[#e6eef0] px-5 py-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Situação">
            {STATUS_FILTERS.map((item) => (
              <FilterChip key={item.key} active={status === item.key} onClick={() => setStatus(item.key)}>
                {item.label}
                <span className={cn("tabular-nums", status === item.key ? "text-white/80" : "text-muted-foreground")}>
                  {headcount.people.filter((person) => matchesStatus(person, item.key) && (!group || person.group === group)).length}
                </span>
              </FilterChip>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Grupo">
            <FilterChip active={group === null} onClick={() => setGroup(null)}>
              Todos
              <span className={cn("tabular-nums", group === null ? "text-white/80" : "text-muted-foreground")}>{byStatus.length}</span>
            </FilterChip>
            {categories.map((key) => {
              const Icon = GROUP_ICON[key];
              return (
                <FilterChip key={key} active={group === key} onClick={() => setGroup(key)}>
                  <Icon className="size-3.5" aria-hidden />
                  {HEADCOUNT_LABEL[key]}
                  <span className={cn("tabular-nums", group === key ? "text-white/80" : "text-muted-foreground")}>
                    {byStatus.filter((person) => person.group === key).length}
                  </span>
                </FilterChip>
              );
            })}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input aria-label="Buscar pessoa" placeholder="Buscar pelo nome, área, empresa ou acompanhante" value={search} onChange={(event) => setSearch(event.target.value)} className="h-9 pl-9" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {sections.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted-foreground">Ninguém neste recorte.</p>}
          {sections.map((section) => {
            const Icon = GROUP_ICON[section.key];
            return (
              <section key={section.key} aria-label={HEADCOUNT_LABEL[section.key]}>
                <h3 className="sticky top-0 z-10 flex items-center gap-2 border-b border-[#e6eef0] bg-[#f7fbfc] px-5 py-2 text-xs font-semibold uppercase text-muted-foreground">
                  <Icon className="size-3.5" aria-hidden />
                  {HEADCOUNT_LABEL[section.key]}
                  <span className="ml-auto font-normal normal-case tabular-nums">
                    {section.people.length} {section.people.length === 1 ? "pessoa" : "pessoas"}
                  </span>
                </h3>
                <ul className="divide-y divide-[#e6eef0]">
                  {section.people.map((person) => {
                    const badge = person.reserved
                      ? { label: "Reservado", className: "bg-amber-50 text-amber-800 ring-amber-200" }
                      : PERSON_STATUS[person.status];
                    return (
                      <li key={person.id} className="flex items-center gap-3 px-5 py-2.5">
                        <HeadcountFace person={person} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className={cn("text-sm font-medium", person.reserved ? "text-muted-foreground" : "text-foreground")}>{person.name}</span>
                            <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", badge.className)}>{badge.label}</span>
                          </span>
                          {person.detail && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{person.detail}</span>}
                        </span>
                        {person.companionLabel && (
                          <span className="inline-flex max-w-48 shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                            <UserPlus className="size-3.5 shrink-0" aria-hidden />
                            <span className="truncate">{person.companionLabel}</span>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
        <div className={FOOTER}>
          <Button variant="outline" size="sm" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function toDateInput(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) : "";
}

/** Prazo da confirmação que aparece na mensagem e na página do cliente (vale até o fim do dia, em Brasília). */
export function DeadlineDialog({
  closesAt,
  busy,
  onClose,
  onSave,
}: {
  closesAt: string | null;
  busy: boolean;
  onClose: () => void;
  onSave: (closesAt: string | null) => void;
}) {
  const [date, setDate] = useState(toDateInput(closesAt));
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn(DIALOG, "sm:max-w-md")}>
        <div className={HEADER}>
          <DialogTitle className="text-base">Prazo da confirmação</DialogTitle>
          <DialogDescription className="text-sm">
            A data entra na mensagem (&quot;pedimos até…&quot;) e na página do cliente. Depois dela, ele não consegue mais responder pelo link.
          </DialogDescription>
        </div>
        <div className="px-5 py-4">
          <label htmlFor="convites-prazo" className={LABEL}>
            Confirmar até
          </label>
          <div className="mt-1.5 w-48">
            <DatePickerField id="convites-prazo" value={date} onChange={setDate} startYear={2026} endYear={2026} />
          </div>
          {date && (date < "2026-11-10" || date > "2026-12-17") && (
            <p className="mt-1.5 text-xs text-rose-700">Escolha uma data entre 10/11 e 17/12, o dia da festa.</p>
          )}
        </div>
        <div className={FOOTER}>
          {closesAt && (
            <Button variant="ghost" size="sm" className="mr-auto" disabled={busy} onClick={() => onSave(null)}>
              Tirar o prazo
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button size="sm" disabled={busy || !date || date < "2026-11-10" || date > "2026-12-17"} onClick={() => onSave(`${date}T23:59:59-03:00`)}>
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
