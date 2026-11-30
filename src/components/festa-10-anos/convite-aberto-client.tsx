"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { CalendarPlus, CalendarX2, Check, Download, Loader2, PartyPopper } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatRsvpDeadline } from "@/lib/event-rsvp";
import { DIETARY_NO_RESTRICTION, dietaryNeedsDetail, dietaryText, type DietaryChoice } from "@/lib/festa-convite";
import { openLinkPath, type OpenLinkResult, type OpenLinkView } from "@/lib/festa-convite-links";
import { FESTA_GUEST_ICS_PATH, guestGoogleCalendarUrl, guestOutlookCalendarUrl } from "@/lib/festa-10-anos-agenda";
import { CALENDAR_BUTTON, ChoiceCard, FestaCard, FestaShell, GOLD_BUTTON, OUTLINE_BUTTON, Ornament, requestJson } from "./festa-ui";
import { DietaryPicker, DressCode, FIELD, IndividualNotice, dietaryReady } from "./convite-client";

function Shell({ view, children }: { view: OpenLinkView | null; children: React.ReactNode }) {
  return (
    <FestaShell
      title="Celebre conosco"
      intro={
        <>
          <p>
            O Bismarchi | Pires completa 10 anos. Será uma honra receber você na noite em que vamos celebrar essa conquista.
          </p>
          {view && <p className="mt-3">Convite feito por {view.hostName}.</p>}
        </>
      }
      footer={<>Bismarchi | Pires Sociedade de Advogados</>}
    >
      {children}
    </FestaShell>
  );
}

/** Enquanto o link carrega (e na página pronta, antes de ler o código no endereço). */
export function ConviteAbertoCarregando() {
  return (
    <Shell view={null}>
      <FestaCard>
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-[#5c6168]" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Carregando o seu convite…
        </div>
      </FestaCard>
    </Shell>
  );
}

/** Link aberto (sem login e sem acompanhante): a pessoa se identifica e responde; a origem fica gravada. */
export function ConviteAbertoClient({ token }: { token: string }) {
  const api = `/api/convite-aberto/${encodeURIComponent(token)}`;
  const fieldId = useId();
  const [view, setView] = useState<OpenLinkView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [trap, setTrap] = useState("");
  const [attending, setAttending] = useState<boolean | null>(null);
  const [dietary, setDietary] = useState<DietaryChoice>(DIETARY_NO_RESTRICTION);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [result, setResult] = useState<OpenLinkResult | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setView(await requestJson<OpenLinkView>(api));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar o convite.");
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const nameOk = name.trim().split(/\s+/).filter((part) => part.length >= 2).length >= 2;
  const phoneOk = !phone.trim() || phone.replace(/\D/g, "").length >= 10;
  const ready = nameOk && phoneOk && (attending === false || (attending === true && dietaryReady(dietary)));

  const submit = async () => {
    if (!ready || attending === null) return;
    setSaving(true);
    setSaveError(null);
    try {
      const body = {
        name: name.replace(/\s+/g, " ").trim(),
        phone: phone.trim() || null,
        attending,
        dietary: attending ? { restrictions: dietary.restrictions, notes: dietaryNeedsDetail(dietary) ? (dietary.notes ?? "").replace(/\s+/g, " ").trim() : null } : null,
        site: trap,
      };
      setResult(await requestJson<OpenLinkResult>(api, { method: "POST", body: JSON.stringify(body) }));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Não foi possível registrar a sua resposta.");
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <Shell view={null}>
        <FestaCard className="text-center">
          <p className="text-[15px] leading-7 text-[#3a3f45]">{loadError}</p>
          <button type="button" onClick={() => void load()} className={cn(OUTLINE_BUTTON, "mt-4")}>
            Tentar de novo
          </button>
        </FestaCard>
      </Shell>
    );
  }

  if (!view) return <ConviteAbertoCarregando />;

  const link = typeof window === "undefined" ? null : `${window.location.origin}${openLinkPath(token)}`;
  let body: React.ReactNode;
  if (result) {
    const restriction = result.attending && result.dietary ? dietaryText(result.dietary) : null;
    body = (
      <FestaCard className="text-center">
        {result.attending ? <PartyPopper className="mx-auto size-8 text-[#c49a52]" aria-hidden /> : <CalendarX2 className="mx-auto size-8 text-[#c49a52]" aria-hidden />}
        <p className="mt-3 text-xl font-semibold text-[#0d1e2e]">
          {result.attending ? `Presença confirmada, ${result.firstName}!` : `Obrigado por avisar, ${result.firstName}.`}
        </p>
        <p className="mx-auto mt-2 max-w-sm text-[14px] leading-6 text-[#5c6168]">
          {result.attending
            ? `Será uma honra receber você no dia 17 de dezembro, às 18h, na Fazenda Santa Margarida.${restriction ? ` Restrição alimentar: ${restriction}.` : ""}`
            : "Sentiremos a sua falta."}
        </p>
        {result.attending && (
          <div className="mx-auto mt-5 grid max-w-sm gap-2">
            <p className="flex items-center justify-center gap-2 text-[13px] font-semibold text-[#0d1e2e]">
              <CalendarPlus className="size-4 text-[#c49a52]" aria-hidden />
              Salve na sua agenda
            </p>
            <a href={guestGoogleCalendarUrl(link)} target="_blank" rel="noreferrer" className={CALENDAR_BUTTON}>
              Google Agenda
            </a>
            <a href={guestOutlookCalendarUrl(link, "pessoal")} target="_blank" rel="noreferrer" className={CALENDAR_BUTTON}>
              Outlook
            </a>
            <a href={FESTA_GUEST_ICS_PATH} download className={CALENDAR_BUTTON}>
              <Download className="size-4" aria-hidden />
              iPhone, Android e outras agendas
            </a>
          </div>
        )}
        <button type="button" onClick={() => setResult(null)} className={cn(OUTLINE_BUTTON, "mt-6")}>
          Alterar resposta
        </button>
        <p className="mt-2 text-[12px] text-[#7b7f85]">Para alterar, envie de novo com o mesmo nome.</p>
      </FestaCard>
    );
  } else if (!view.open) {
    body = (
      <FestaCard className="text-center">
        <CalendarX2 className="mx-auto size-8 text-[#c49a52]" aria-hidden />
        <p className="mt-3 text-[15px] leading-7 text-[#3a3f45]">
          O prazo para confirmar terminou{view.closesAt ? ` em ${formatRsvpDeadline(view.closesAt)}` : ""}. Se ainda quiser responder, fale com{" "}
          {view.hostFirstName}.
        </p>
      </FestaCard>
    );
  } else {
    body = (
      <FestaCard>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="space-y-8"
        >
          <div className="space-y-4">
            <div>
              <label htmlFor={`${fieldId}-nome`} className="block text-[14px] font-semibold text-[#0d1e2e]">
                Seu nome completo
              </label>
              <input
                id={`${fieldId}-nome`}
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                autoComplete="name"
                placeholder="Nome e sobrenome"
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-whats`} className="block text-[14px] font-semibold text-[#0d1e2e]">
                Seu WhatsApp <span className="font-normal text-[#5c6168]">(opcional)</span>
              </label>
              <input
                id={`${fieldId}-whats`}
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                maxLength={30}
                autoComplete="tel"
                placeholder="(19) 91234-5678"
                className={FIELD}
              />
              {!phoneOk && <p className="mt-1.5 text-[12px] text-[#8a2b2b]">Informe o número com DDD.</p>}
            </div>
            {/* Armadilha para robôs: pessoas não veem este campo. */}
            <input type="text" tabIndex={-1} autoComplete="off" value={trap} onChange={(event) => setTrap(event.target.value)} className="hidden" aria-hidden />
          </div>

          <Ornament />
          <fieldset>
            <legend className="w-full text-center">
              <span className="block text-xl font-semibold text-[#0d1e2e]">Podemos contar com a sua presença?</span>
            </legend>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <ChoiceCard name="presenca" checked={attending === true} onChange={() => setAttending(true)} icon={PartyPopper} title="Sim, estarei presente" hint="Confirmo a minha presença" />
              <ChoiceCard name="presenca" checked={attending === false} onChange={() => setAttending(false)} icon={CalendarX2} title="Não poderei comparecer" hint="Agradeço o convite" />
            </div>
          </fieldset>

          {attending === true && (
            <>
              <Ornament />
              <div>
                <p className="text-center text-xl font-semibold text-[#0d1e2e]">Alguma restrição alimentar?</p>
                <p className="mx-auto mt-2 max-w-sm text-center text-[14px] leading-6 text-[#5c6168]">Marque o que se aplica e nós avisamos o buffet.</p>
                <div className="mt-5">
                  <DietaryPicker legend={null} value={dietary} onChange={setDietary} />
                </div>
              </div>
            </>
          )}

          <div className="flex flex-col items-center gap-3 pt-1">
            {saveError && (
              <p className="w-full rounded-2xl bg-[#fbeaea] px-4 py-3 text-center text-sm text-[#8a2b2b]" role="alert">
                {saveError}
              </p>
            )}
            <button type="submit" disabled={!ready || saving} className={cn(GOLD_BUTTON, "w-full sm:w-auto sm:min-w-72")}>
              {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
              {saving ? "Enviando…" : attending === false ? "Enviar resposta" : "Confirmar presença"}
            </button>
            {view.closesAt && (
              <p className="text-center text-xs font-semibold text-[#0d1e2e]">Pedimos a gentileza de responder até {formatRsvpDeadline(view.closesAt)}.</p>
            )}
          </div>
        </form>
      </FestaCard>
    );
  }

  return (
    <Shell view={view}>
      <div className="space-y-5">
        <IndividualNotice />
        <DressCode />
        {body}
        <p className="text-center text-[12px] text-[#7b7f85]">Dúvidas? Fale com {view.hostFirstName}.</p>
      </div>
    </Shell>
  );
}
