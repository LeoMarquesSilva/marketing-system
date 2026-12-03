"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Building2, Handshake, LoaderCircle, Search, UserPlus, UserRound, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { PersonFace } from "@/components/pesquisas/shared";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/ferias/filters";
import { classifyPhone, newGuestProblem, type BoardInvite, type BoardPerson, type ClientGroupOption, type NewGuest } from "@/lib/festa-convite";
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
  const [groups, setGroups] = useState<ClientGroupOption[] | null>(null);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [groupSearch, setGroupSearch] = useState("");
  const [company, setCompany] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  /** undefined: segue a sugestão do grupo; null: sem responsável, escolhido de propósito. */
  const [senderChoice, setSenderChoice] = useState<string | null | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}?grupos=1`, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as ClientGroupOption[] | { error?: string } | null;
        if (cancelled) return;
        if (!response.ok || !Array.isArray(data)) setGroupsError((data as { error?: string } | null)?.error ?? "Não foi possível carregar os grupos.");
        else setGroups(data);
      })
      .catch(() => !cancelled && setGroupsError("Não foi possível carregar os grupos."));
    return () => {
      cancelled = true;
    };
  }, []);

  const client = guestType === "cliente";
  const selectedGroup = useMemo<ClientGroupOption | null>(
    () => (company ? (groups?.find((group) => group.name === company) ?? { name: company, logoUrl: null }) : null),
    [company, groups]
  );
  const term = normalize(groupSearch);
  const matches = useMemo(() => {
    if (!groups || !term) return [];
    return groups.filter((group) => normalize(group.name).includes(term)).slice(0, MAX_GROUPS_SHOWN);
  }, [groups, term]);
  const exact = Boolean(groups?.some((group) => normalize(group.name) === term));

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
  };
  const problem = newGuestProblem(guest);
  const phoneInvalid = Boolean(guest.phone) && classifyPhone(guest.phone).kind !== "celular";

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
              <TypeOption icon={Building2} title="Cliente" hint="Pode levar 1 acompanhante" active={client} onClick={() => setGuestType("cliente")} />
              <TypeOption icon={Handshake} title="Consultor parceiro" hint="Convite individual, sem grupo" active={!client} onClick={() => setGuestType("parceiro")} />
            </div>

            {client && (
              <div className="space-y-2">
                <p className={LABEL}>Grupo</p>
                {selectedGroup ? (
                  <div className="flex items-center gap-3 rounded-lg border border-[#dce9eb] bg-[#fbfdfd] px-3 py-2.5">
                    <GroupLogo group={selectedGroup} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{selectedGroup.name}</span>
                      {!groups?.some((group) => group.name === selectedGroup.name) && (
                        <span className="block text-xs text-muted-foreground">Fora do cadastro de clientes: o convite sai sem logo.</span>
                      )}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCompany(null);
                        setSenderChoice(undefined);
                      }}
                    >
                      Trocar
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        aria-label="Buscar grupo do cadastro"
                        placeholder={groups ? "Buscar grupo (ex.: Grupo PST)" : "Carregando grupos…"}
                        value={groupSearch}
                        onChange={(event) => setGroupSearch(event.target.value)}
                        className="pl-9"
                        autoFocus
                      />
                    </div>
                    {groupsError && <p className="text-xs text-destructive">{groupsError}</p>}
                    {term && (
                      <ul className="overflow-hidden rounded-lg border border-[#dce9eb]">
                        {matches.map((group) => (
                          <li key={group.name} className="border-b border-[#eef4f5] last:border-b-0">
                            <button
                              type="button"
                              onClick={() => {
                                setCompany(group.name);
                                setSenderChoice(undefined);
                                setGroupSearch("");
                              }}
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
                              onClick={() => {
                                setCompany(groupSearch.replace(/\s+/g, " ").trim());
                                setSenderChoice(undefined);
                                setGroupSearch("");
                              }}
                              className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm outline-none transition-colors hover:bg-[#47cdd0]/10 focus-visible:bg-[#47cdd0]/10"
                            >
                              <span className="grid size-9 shrink-0 place-items-center rounded-md border border-dashed border-[#c9dadd] text-muted-foreground" aria-hidden>
                                <Building2 className="size-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-foreground">Usar “{groupSearch.trim()}”</span>
                                <span className="block text-xs text-muted-foreground">Grupo que ainda não está no cadastro</span>
                              </span>
                            </button>
                          </li>
                        )}
                      </ul>
                    )}
                  </div>
                )}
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
                  {phoneInvalid ? (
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
