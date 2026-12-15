"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Building2, Check, CheckCheck, Clock3, Handshake, ImageIcon, LoaderCircle, Pencil, Search, UserPlus, UserRound, UserRoundX, type LucideIcon } from "lucide-react";
import { SwitchRow } from "@/components/rh/form-controls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { PersonFace } from "@/components/pesquisas/shared";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/ferias/filters";
import { classifyPhone, guestEditProblem, newGuestProblem, suggestMobile, type BoardInvite, type BoardPerson, type ClientGroupOption, type GuestEdit, type NewGuest } from "@/lib/festa-convite";

type AnswerChoice = "ainda_nao" | "vai" | "nao_vai";

const ANSWER_OPTIONS: { key: AnswerChoice; label: string; icon: LucideIcon }[] = [
  { key: "ainda_nao", label: "Ainda não", icon: Clock3 },
  { key: "vai", label: "Vai", icon: CheckCheck },
  { key: "nao_vai", label: "Não vai", icon: UserRoundX },
];
import { DIALOG, FOOTER, HEADER, LABEL, SenderDialog } from "./convites-dialogs";

const API = "/api/festa-10-anos/convites";
const MAX_GROUPS_SHOWN = 6;

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function GroupLogo({ group }: { group: ClientGroupOption }) {
  if (group.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={group.logoUrl} alt="" className="size-9 shrink-0 rounded-md border border-[#dce9eb] bg-white object-contain" />;
  }
  return (
    <Avatar className="size-9 shrink-0 ring-1 ring-black/5">
      <AvatarFallback className="bg-[#fbf3e3] text-xs font-semibold text-[#7a5a26]">{getInitials(group.name.replace(/^grupo\s+/i, ""))}</AvatarFallback>
    </Avatar>
  );
}

/** Quem já envia os convites deste grupo (o mais frequente): sugestão de responsável. */
function suggestedSender(invites: BoardInvite[], company: string | null): string | null {
  if (!company) return null;
  const key = normalize(company);
  const counts = new Map<string, number>();
  for (const invite of invites) {
    if (invite.senderUserId && invite.company && normalize(invite.company) === key) {
      counts.set(invite.senderUserId, (counts.get(invite.senderUserId) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function TypeOption({
  icon: Icon,
  title,
  hint,
  active,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/40",
        active ? "border-[#347796] bg-[#f3fafb]" : "border-[#dce9eb] bg-white hover:border-[#47cdd0]/70"
      )}
    >
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-md", active ? "bg-[#347796] text-white" : "bg-[#eaf2f5] text-[#285f7a]")} aria-hidden>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}

/** Grupos do cadastro de clientes (com logo), carregados uma vez por janela aberta. */
function useClientGroups(): { groups: ClientGroupOption[] | null; error: string | null } {
  const [state, setState] = useState<{ groups: ClientGroupOption[] | null; error: string | null }>({ groups: null, error: null });
  useEffect(() => {
    let cancelled = false;
    fetch(`${API}?grupos=1`, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as ClientGroupOption[] | { error?: string } | null;
        if (cancelled) return;
        if (!response.ok || !Array.isArray(data)) setState({ groups: null, error: (data as { error?: string } | null)?.error ?? "Não foi possível carregar os grupos." });
        else setState({ groups: data, error: null });
      })
      .catch(() => !cancelled && setState({ groups: null, error: "Não foi possível carregar os grupos." }));
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}

/** Escolha do grupo: busca no cadastro (com logo) ou um nome novo; o escolhido aparece com "Trocar". */
function GroupPicker({
  groups,
  error,
  value,
  onChange,
}: {
  groups: ClientGroupOption[] | null;
  error: string | null;
  value: string | null;
  onChange: (name: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const term = normalize(search);
  const matches = useMemo(() => {
    if (!groups || !term) return [];
    return groups.filter((group) => normalize(group.name).includes(term)).slice(0, MAX_GROUPS_SHOWN);
  }, [groups, term]);
  const exact = Boolean(groups?.some((group) => normalize(group.name) === term));
  const selected = value ? (groups?.find((group) => group.name === value) ?? { name: value, logoUrl: null }) : null;

  if (selected) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-[#dce9eb] bg-[#fbfdfd] px-3 py-2.5">
        <GroupLogo group={selected} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{selected.name}</span>
          {groups && !groups.some((group) => group.name === selected.name) && (
            <span className="block text-xs text-muted-foreground">Fora do cadastro de clientes: o convite sai sem logo.</span>
          )}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
          Trocar
        </Button>
      </div>
    );
  }

  const pick = (name: string) => {
    onChange(name);
    setSearch("");
  };
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          aria-label="Buscar grupo do cadastro"
          placeholder={groups ? "Buscar grupo (ex.: Grupo PST)" : "Carregando grupos…"}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-9"
        />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {term && (
        <ul className="overflow-hidden rounded-lg border border-[#dce9eb]">
          {matches.map((group) => (
            <li key={group.name} className="border-b border-[#eef4f5] last:border-b-0">
              <button
                type="button"
                onClick={() => pick(group.name)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left outline-none transition-colors hover:bg-[#47cdd0]/10 focus-visible:bg-[#47cdd0]/10"
              >
                <GroupLogo group={group} />
                <span className="truncate text-sm text-foreground">{group.name}</span>
              </button>
            </li>
          ))}
          {groups && !exact && (
            <li>
              <button
                type="button"
                onClick={() => pick(search.replace(/s+/g, " ").trim())}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm outline-none transition-colors hover:bg-[#47cdd0]/10 focus-visible:bg-[#47cdd0]/10"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-md border border-dashed border-[#c9dadd] text-muted-foreground" aria-hidden>
                  <Building2 className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-foreground">Usar “{search.trim()}”</span>
                  <span className="block text-xs text-muted-foreground">Grupo que ainda não está no cadastro</span>
                </span>
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * Incluir convidado pela tela de convites (só quem gerencia): cliente de um grupo do cadastro, com acompanhante,
 * ou consultor parceiro, com convite individual. O responsável vem sugerido pelo grupo.
 */
export function AddGuestDialog({
  invites,
  people,
  busy,
  onClose,
  onSave,
}: {
  invites: BoardInvite[];
  people: BoardPerson[];
  busy: boolean;
  onClose: () => void;
  /** Devolve a mensagem de erro do servidor, ou null quando deu certo. */
  onSave: (guest: NewGuest) => Promise<string | null>;
}) {
  const fieldId = useId();
  const [guestType, setGuestType] = useState<NewGuest["guestType"]>("cliente");
  const { groups, error: groupsError } = useClientGroups();
  const [company, setCompany] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  /** undefined: segue a sugestão do grupo; null: sem responsável, escolhido de propósito. */
  const [senderChoice, setSenderChoice] = useState<string | null | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plusOneAllowed, setPlusOneAllowed] = useState(true);
  const [showLogo, setShowLogo] = useState(true);
  const [answer, setAnswer] = useState<AnswerChoice>("ainda_nao");
  const [companionName, setCompanionName] = useState("");
  const [note, setNote] = useState("");

  const chooseType = (next: NewGuest["guestType"]) => {
    setGuestType(next);
    // Padrão de cada tipo: cliente leva 1 acompanhante, consultor parceiro vai sozinho (dá para mudar abaixo).
    setPlusOneAllowed(next === "cliente");
  };

  const client = guestType === "cliente";
  const selectedGroup = useMemo<ClientGroupOption | null>(
    () => (company ? (groups?.find((group) => group.name === company) ?? { name: company, logoUrl: null }) : null),
    [company, groups]
  );

  const suggestion = useMemo(() => (client ? suggestedSender(invites, company) : null), [client, invites, company]);
  const senderId = senderChoice === undefined ? suggestion : senderChoice;
  const sender = senderId ? (people.find((person) => person.userId === senderId) ?? null) : null;

  const guest: NewGuest = {
    guestType,
    name: name.replace(/\s+/g, " ").trim(),
    company: client ? company : null,
    phone: phone.trim() || null,
    email: email.trim().toLowerCase() || null,
    role: role.replace(/\s+/g, " ").trim() || null,
    senderUserId: senderId ?? null,
    plusOneAllowed,
    showLogo,
    answer:
      answer === "ainda_nao"
        ? null
        : { attending: answer === "vai", plusOneName: answer === "vai" && plusOneAllowed ? companionName.replace(/\s+/g, " ").trim() || null : null },
    note: note.replace(/\s+/g, " ").trim() || null,
  };
  const problem = newGuestProblem(guest);
  const phoneInvalid = Boolean(guest.phone) && classifyPhone(guest.phone).kind !== "celular";
  const phoneSuggestion = phoneInvalid ? suggestMobile(guest.phone) : null;

  const save = async () => {
    if (problem || busy) return;
    setError(null);
    const message = await onSave(guest);
    if (message) setError(message);
  };

  return (
    <>
      <Dialog open onOpenChange={(next) => !next && !picking && onClose()}>
        <DialogContent className={cn(DIALOG, "sm:max-w-xl")}>
          <div className={HEADER}>
            <DialogTitle className="flex items-center gap-2 text-base">
              <UserPlus className="size-4 text-[#3e84a8]" aria-hidden />
              Incluir convidado
            </DialogTitle>
            <DialogDescription className="text-sm">
              O convite já sai com o link pessoal e a mensagem pronta para quem for o responsável enviar.
            </DialogDescription>
          </div>

          <form
            className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Tipo de convidado">
              <TypeOption icon={Building2} title="Cliente" hint="De um grupo do cadastro" active={client} onClick={() => chooseType("cliente")} />
              <TypeOption icon={Handshake} title="Consultor parceiro" hint="De fora do escritório, sem grupo" active={!client} onClick={() => chooseType("parceiro")} />
            </div>

            {client && (
              <div className="space-y-2">
                <p className={LABEL}>Grupo</p>
                <GroupPicker
                  groups={groups}
                  error={groupsError}
                  value={company}
                  onChange={(next) => {
                    setCompany(next);
                    setSenderChoice(undefined);
                  }}
                />
              </div>
            )}

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor={`${fieldId}-nome`} className={LABEL}>
                  {client ? "Nome completo" : "Nome"}
                </label>
                <Input id={`${fieldId}-nome`} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder={client ? "Nome e sobrenome" : "Como ele vai aparecer no convite"} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor={`${fieldId}-whats`} className={LABEL}>
                    WhatsApp
                  </label>
                  <Input id={`${fieldId}-whats`} type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={30} placeholder="(19) 91234-5678" aria-invalid={phoneInvalid} />
                  {phoneSuggestion ? (
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-destructive">
                      Parece faltar o 9.
                      <button
                        type="button"
                        onClick={() => setPhone(phoneSuggestion)}
                        className="rounded-full border border-[#dce9eb] bg-white px-2 py-0.5 font-medium text-[#285f7a] outline-none hover:border-[#47cdd0]/70 focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/40"
                      >
                        Usar {phoneSuggestion}
                      </button>
                    </p>
                  ) : phoneInvalid ? (
                    <p className="text-xs text-destructive">Informe o celular com DDD.</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Sem celular, o convite fica em “Aguardando contato”.</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={`${fieldId}-email`} className={LABEL}>
                    E-mail <span className="font-normal normal-case">(opcional)</span>
                  </label>
                  <Input id={`${fieldId}-email`} type="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={120} placeholder="nome@empresa.com.br" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${fieldId}-cargo`} className={LABEL}>
                  Cargo <span className="font-normal normal-case">(opcional)</span>
                </label>
                <Input id={`${fieldId}-cargo`} value={role} onChange={(event) => setRole(event.target.value)} maxLength={80} placeholder="Ex.: Diretor Financeiro" />
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-[#dce9eb] px-3 py-3">
              <SwitchRow
                icon={UserPlus}
                checked={plusOneAllowed}
                onChange={setPlusOneAllowed}
                label="Pode levar 1 acompanhante"
                hint={plusOneAllowed ? "O convite pergunta pelo convidado e o lugar dele fica reservado." : "Convite individual: o convite e a mensagem não falam em convidado."}
              />
              {client && selectedGroup?.logoUrl && (
                <SwitchRow
                  icon={ImageIcon}
                  checked={showLogo}
                  onChange={setShowLogo}
                  label="Mostrar a logo da empresa no convite"
                  hint="Desligue se a logo do cadastro estiver errada ou desatualizada."
                  className="border-t border-[#eef4f5] pt-3"
                />
              )}
            </div>

            <div className="space-y-2">
              <p className={LABEL}>Já respondeu?</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Já respondeu?">
                {ANSWER_OPTIONS.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={answer === option.key}
                    onClick={() => setAnswer(option.key)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/40",
                      answer === option.key ? "border-[#347796] bg-[#347796] text-white" : "border-[#dce9eb] bg-white text-foreground hover:border-[#47cdd0]/70"
                    )}
                  >
                    <option.icon className="size-3.5" aria-hidden />
                    {option.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {answer === "ainda_nao"
                  ? "Ele recebe o convite e responde pelo link."
                  : "Para quem já respondeu por WhatsApp ou telefone: entra direto na contagem, e o convite ainda pode ser enviado."}
              </p>
              {answer === "vai" && plusOneAllowed && (
                <div className="space-y-1.5 pt-1">
                  <label htmlFor={`${fieldId}-acomp`} className={LABEL}>
                    Nome do acompanhante <span className="font-normal normal-case">(se já souber)</span>
                  </label>
                  <Input id={`${fieldId}-acomp`} value={companionName} onChange={(event) => setCompanionName(event.target.value)} maxLength={80} placeholder="Nome e sobrenome" />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-obs`} className={LABEL}>
                Observação <span className="font-normal normal-case">(opcional, só para a equipe)</span>
              </label>
              <Input id={`${fieldId}-obs`} value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} placeholder="Ex.: indicação do Gustavo, conhecido do Renato" />
            </div>

            <div className="space-y-2">
              <p className={LABEL}>Responsável pelo envio</p>
              <div className="flex items-center gap-3 rounded-lg border border-[#dce9eb] px-3 py-2.5">
                {sender ? (
                  <PersonFace person={{ short_name: sender.name, avatar_url: sender.avatarUrl }} size="md" />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500" aria-hidden>
                    <UserRound className="size-4" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{sender?.name ?? "Sem responsável"}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {sender
                      ? senderChoice === undefined
                        ? "Sugerido: já envia os outros convites do grupo"
                        : "O convite aparece na tela dessa pessoa"
                      : "O convite fica em “sem remetente” até alguém ser escolhido"}
                  </span>
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)}>
                  {sender ? "Trocar" : "Escolher"}
                </Button>
              </div>
            </div>

            {/* Enter envia o formulário. */}
            <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
          </form>

          <div className={FOOTER}>
            {error && (
              <p className="mr-auto text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={Boolean(problem) || busy} title={problem ?? undefined}>
              {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
              Incluir convidado
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {picking && (
        <SenderDialog
          title="Quem envia este convite"
          count={1}
          people={people}
          current={senderId ?? null}
          busy={false}
          onClose={() => setPicking(false)}
          onPick={(next) => {
            setSenderChoice(next);
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

/**
 * Editar dados de um convite (só quem gerencia): nome, tipo, grupo, WhatsApp, e-mail e, para quem já confirmou com
 * convidado, o nome do acompanhante. Serve para a reserva que virou pessoa (ex.: "Girotto") e para corrigir cadastro.
 */
export function EditGuestDialog({
  invite,
  busy,
  onClose,
  onSave,
}: {
  invite: BoardInvite;
  busy: boolean;
  onClose: () => void;
  /** Devolve a mensagem de erro do servidor, ou null quando deu certo. */
  onSave: (edit: GuestEdit) => Promise<string | null>;
}) {
  const fieldId = useId();
  const { groups, error: groupsError } = useClientGroups();
  const [guestType, setGuestType] = useState<GuestEdit["guestType"]>(invite.consultant ? "parceiro" : "cliente");
  const [name, setName] = useState(invite.name);
  const [company, setCompany] = useState<string | null>(invite.company);
  const [phone, setPhone] = useState(invite.phone.display ?? "");
  const [email, setEmail] = useState(invite.email ?? "");
  const withCompanion = invite.attending === true && invite.plusOne;
  const [plusOneName, setPlusOneName] = useState(invite.plusOneName ?? "");
  const [error, setError] = useState<string | null>(null);

  const client = guestType === "cliente";
  const edit: GuestEdit = {
    guestType,
    name: name.replace(/\s+/g, " ").trim(),
    company: client ? company : null,
    email: email.trim().toLowerCase() || null,
    phone: phone.trim() || null,
    ...(withCompanion ? { plusOneName: plusOneName.replace(/\s+/g, " ").trim() || null } : {}),
  };
  const problem = guestEditProblem(edit);
  const phoneInvalid = Boolean(edit.phone) && classifyPhone(edit.phone).kind !== "celular";
  const phoneSuggestion = phoneInvalid ? suggestMobile(edit.phone) : null;

  const save = async () => {
    if (problem || busy) return;
    setError(null);
    const message = await onSave(edit);
    if (message) setError(message);
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn(DIALOG, "sm:max-w-xl")}>
        <div className={HEADER}>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Pencil className="size-4 text-[#3e84a8]" aria-hidden />
            Editar dados de {invite.firstName}
          </DialogTitle>
          <DialogDescription className="text-sm">O link do convite continua o mesmo. A mudança fica anotada no histórico do evento.</DialogDescription>
        </div>

        <form
          className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Tipo de convidado">
            <TypeOption icon={Building2} title="Cliente" hint="De um grupo do cadastro" active={client} onClick={() => setGuestType("cliente")} />
            <TypeOption icon={Handshake} title="Consultor parceiro" hint="De fora do escritório, sem grupo" active={!client} onClick={() => setGuestType("parceiro")} />
          </div>

          {client && (
            <div className="space-y-2">
              <p className={LABEL}>Grupo</p>
              <GroupPicker groups={groups} error={groupsError} value={company} onChange={setCompany} />
            </div>
          )}

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-nome`} className={LABEL}>
                {client ? "Nome completo" : "Nome"}
              </label>
              <Input id={`${fieldId}-nome`} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor={`${fieldId}-whats`} className={LABEL}>
                  WhatsApp
                </label>
                <Input id={`${fieldId}-whats`} type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={30} placeholder="(19) 91234-5678" aria-invalid={phoneInvalid} />
                {phoneSuggestion ? (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-destructive">
                    Parece faltar o 9.
                    <button
                      type="button"
                      onClick={() => setPhone(phoneSuggestion)}
                      className="rounded-full border border-[#dce9eb] bg-white px-2 py-0.5 font-medium text-[#285f7a] outline-none hover:border-[#47cdd0]/70 focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/40"
                    >
                      Usar {phoneSuggestion}
                    </button>
                  </p>
                ) : phoneInvalid ? (
                  <p className="text-xs text-destructive">Informe o celular com DDD.</p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${fieldId}-email`} className={LABEL}>
                  E-mail <span className="font-normal normal-case">(opcional)</span>
                </label>
                <Input id={`${fieldId}-email`} type="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={120} />
              </div>
            </div>
            {withCompanion && (
              <div className="space-y-1.5">
                <label htmlFor={`${fieldId}-acomp`} className={LABEL}>
                  Nome do acompanhante
                </label>
                <Input id={`${fieldId}-acomp`} value={plusOneName} onChange={(event) => setPlusOneName(event.target.value)} maxLength={80} placeholder="Nome e sobrenome" />
              </div>
            )}
          </div>
          <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        </form>

        <div className={FOOTER}>
          {error && (
            <p className="mr-auto text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={Boolean(problem) || busy} title={problem ?? undefined}>
            {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
