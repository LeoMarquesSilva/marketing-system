"use client";

/**
 * Lista de confirmados da festa para a organizadora (/convite/lista/<código>): sem login e só de leitura.
 * Relê a lista a cada minuto enquanto a aba está visível e sempre que a pessoa volta para ela.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Briefcase, Bus, Download, Heart, Lightbulb, Link2Off, Loader2, RefreshCw, Search, Users, Utensils, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  LISTA_CATEGORY_LABEL,
  LISTA_REFRESH_MS,
  LISTA_UNAVAILABLE,
  dietaryGroups,
  filterParties,
  listaParties,
  listaTime,
  type ListaCategory,
  type ListaConfirmados,
  type ListaParty,
  type ListaPerson,
} from "@/lib/festa-lista";
import { EYEBROW, GOLD_BUTTON, OUTLINE_BUTTON } from "./festa-ui";

const CATEGORY_ICON: Record<ListaCategory, LucideIcon> = { equipe: Users, clientes: Briefcase, consultores: Lightbulb, familia: Heart };
const PANEL = "rounded-[24px] border border-[#dcc59a] bg-[#fdfbf7]";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9c7434]";
/** Voltar para a aba logo depois de uma leitura não precisa de outra. */
const FRESH_MS = 5_000;

type View = "lista" | "restricoes" | "onibus";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function useLista(token: string) {
  const [lista, setLista] = useState<ListaConfirmados | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const busy = useRef<Promise<ListaConfirmados | null> | null>(null);
  const lastRead = useRef(0);

  const refresh = useCallback((): Promise<ListaConfirmados | null> => {
    if (busy.current) return busy.current;
    const read = async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/convite-lista/${encodeURIComponent(token)}`, { cache: "no-store" });
        if (response.status === 404) {
          // Link desligado ou trocado: o que estava na tela também sai.
          setUnavailable(true);
          setLista(null);
          return null;
        }
        if (!response.ok) throw new Error("falhou");
        const data = (await response.json()) as ListaConfirmados;
        lastRead.current = Date.now();
        setLista(data);
        setError(null);
        return data;
      } catch {
        setError("Não foi possível atualizar agora.");
        return null;
      } finally {
        setLoading(false);
        busy.current = null;
      }
    };
    busy.current = read();
    return busy.current;
  }, [token]);

  useEffect(() => {
    if (unavailable) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      stop();
      const visible = document.visibilityState === "visible";
      // A primeira leitura vale até com a aba em segundo plano (link aberto em outra aba já chega pronto).
      if (lastRead.current === 0 || (visible && Date.now() - lastRead.current > FRESH_MS)) void refresh();
      if (!visible) return;
      timer = setInterval(() => void refresh(), LISTA_REFRESH_MS);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", start);
    };
  }, [refresh, unavailable]);

  return { lista, error, unavailable, loading, refresh };
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#fbf8f2] font-[family-name:var(--font-festa-sans)] text-[#1f2328]">
      <div className="mx-auto w-full max-w-5xl px-4 pb-12 pt-6 sm:px-6 sm:pt-9">
        <header className="flex items-center gap-4 sm:gap-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/dress-code/10-anos/logo-10-anos.png"
            alt="Bismarchi | Pires Sociedade de Advogados, 10 anos"
            width={640}
            height={527}
            className="h-auto w-20 shrink-0 sm:w-28"
          />
          <div className="min-w-0">
            <p className={cn(EYEBROW, "text-[11px] tracking-[0.2em] text-[#7a5a26] sm:text-[12px] sm:tracking-[0.28em]")}>Festa de 10 anos</p>
            <h1 className="mt-1 font-[family-name:var(--font-festa-display)] text-[clamp(2.5rem,9vw,4rem)] leading-[0.92] text-[#b98d45]">Lista de confirmados</h1>
            <p className="mt-1.5 text-[13px] leading-5 text-[#5c6168] sm:text-[14px]">17.12.2026, às 18h · Fazenda Santa Margarida</p>
          </div>
        </header>
        {children}
        <p className="mt-8 text-center text-[12px] leading-5 text-[#6b7076]">Lista de uso exclusivo da organização da festa. Bismarchi | Pires Sociedade de Advogados</p>
      </div>
    </main>
  );
}

function Notice({ icon: Icon, children, spin = false }: { icon: LucideIcon; children: React.ReactNode; spin?: boolean }) {
  return (
    <div className={cn(PANEL, "mt-6 flex flex-col items-center gap-3 px-5 py-12 text-center")} role="status">
      <Icon className={cn("size-7 text-[#c49a52]", spin && "animate-spin")} aria-hidden />
      <div className="max-w-sm text-[15px] leading-7 text-[#3a3f45]">{children}</div>
    </div>
  );
}

function DietaryTag({ person }: { person: ListaPerson }) {
  if (person.dietary.status !== "informada") return null;
  return (
    <span className="inline-flex items-start gap-1.5 rounded-xl bg-[#fbeedd] px-2.5 py-1 text-[12px] font-semibold leading-4 text-[#8a4b12]">
      <Utensils className="mt-px size-3.5 shrink-0" aria-hidden />
      {person.dietary.text}
    </span>
  );
}

function BusTag({ person }: { person: ListaPerson }) {
  if (!person.outbound && !person.returning) return null;
  const trip = person.outbound && person.returning ? "Ida e volta" : person.outbound ? "Só ida" : "Só volta";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#e3edf1] px-2.5 py-1 text-[12px] font-semibold leading-4 text-[#1f4f66]">
      <Bus className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">Micro-ônibus: </span>
      {trip}
    </span>
  );
}

/** Colunas no computador; no celular, o nome em cima e o resto embaixo. */
const ROW_GRID = "md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.15fr)_minmax(0,1.1fr)_7.5rem] md:items-center md:gap-4";

function PersonRow({ person }: { person: ListaPerson }) {
  const Icon = CATEGORY_ICON[person.category];
  const companion = person.companionOf !== null;
  return (
    <div className={cn(ROW_GRID, "py-1.5")}>
      <p className={cn("flex min-w-0 items-baseline gap-2 text-[15px] leading-6", companion ? "text-[#3a3f45]" : "font-semibold text-[#0d1e2e]", person.nameMissing && "text-[#6b5a3a]")}>
        {companion && <span className="w-8 shrink-0 text-[13px] font-medium text-[#7a5a26]">com</span>}
        <span className="min-w-0 [overflow-wrap:anywhere]">{person.name}</span>
      </p>
      {companion ? (
        <span className="hidden md:block" aria-hidden />
      ) : (
        <p className="flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-[#5c6168]">
          <Icon className="size-3.5 shrink-0 text-[#b98d45]" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {person.group ? `${person.group} · ` : ""}
            {person.category === "familia" ? "Família e convidados" : LISTA_CATEGORY_LABEL[person.category]}
          </span>
        </p>
      )}
      <div className={cn("flex flex-wrap gap-1.5 md:contents", companion && "pl-10", (person.dietary.status === "informada" || person.outbound || person.returning) && "mt-1.5 md:mt-0")}>
        <div className="min-w-0">
          <DietaryTag person={person} />
        </div>
        <div className="min-w-0">
          <BusTag person={person} />
        </div>
      </div>
    </div>
  );
}

function PartyList({ parties }: { parties: ListaParty[] }) {
  return (
    <div className={cn(PANEL, "mt-4 overflow-hidden")}>
      <div className={cn(ROW_GRID, "hidden border-b border-[#e9dcc0] bg-[#f7efe0] px-5 py-3 text-[12px] font-semibold text-[#6b4f20] md:grid")} aria-hidden>
        <span>Nome</span>
        <span>Empresa, grupo ou área</span>
        <span>Restrição alimentar</span>
        <span>Micro-ônibus</span>
      </div>
      <ul className="divide-y divide-[#efe5d0]">
        {parties.map(({ guest, companion }, index) => (
          <li key={`${guest.name}-${index}`} className="px-4 py-2 sm:px-5">
            <PersonRow person={guest} />
            {companion && <PersonRow person={companion} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Chip({ active, onClick, icon: Icon, children, count }: { active: boolean; onClick: () => void; icon?: LucideIcon; children: React.ReactNode; count: number }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-left text-[13px] font-semibold leading-4 transition",
        active ? "border-[#0d1e2e] bg-[#0d1e2e] text-[#f8efdf]" : "border-[#dcc59a] bg-[#fdfbf7] text-[#3a3f45] hover:bg-[#f6eedf]",
        FOCUS
      )}
    >
      {Icon && <Icon className={cn("size-4 shrink-0", active ? "text-[#e1b16d]" : "text-[#b98d45]")} aria-hidden />}
      {children}
      <span className={cn("tabular-nums", active ? "text-[#e1b16d]" : "text-[#7a5a26]")}>{count}</span>
    </button>
  );
}

function ListView({ lista }: { lista: ListaConfirmados }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ListaCategory | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const parties = useMemo(() => listaParties(lista.people), [lista.people]);
  const shown = useMemo(() => filterParties(parties, query, category), [parties, query, category]);
  const filtering = Boolean(query.trim() || category);
  const shownPeople = shown.reduce((sum, party) => sum + (party.companion ? 2 : 1), 0);

  return (
    <section aria-label="Lista completa">
      <div className="relative mt-5">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-[#9c7434]" aria-hidden />
        <input
          ref={input}
          type="text"
          inputMode="search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Buscar por nome ou empresa"
          placeholder="Buscar por nome ou empresa"
          className={cn("h-12 w-full rounded-full border border-[#dcc59a] bg-white pl-11 pr-12 text-[16px] text-[#0d1e2e] placeholder:text-[#6b7076]", FOCUS)}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
            aria-label="Limpar a busca"
            className={cn("absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-[#5c6168] transition hover:bg-[#f6eedf]", FOCUS)}
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoria">
        <Chip active={category === null} onClick={() => setCategory(null)} count={lista.total}>
          Todos
        </Chip>
        {lista.categories.map((item) => (
          <Chip key={item.key} active={category === item.key} onClick={() => setCategory(category === item.key ? null : item.key)} icon={CATEGORY_ICON[item.key]} count={item.total}>
            {item.label}
          </Chip>
        ))}
      </div>
      <p className="mt-3 min-h-5 text-[13px] leading-5 text-[#5c6168]" aria-live="polite">
        {filtering ? `Mostrando ${plural(shownPeople, "pessoa", "pessoas")}, com os acompanhantes.` : "Os números contam os acompanhantes junto de quem os leva."}
      </p>
      {shown.length > 0 ? <PartyList parties={shown} /> : <Notice icon={Search}>Ninguém confirmado com esse nome ou filtro.</Notice>}
    </section>
  );
}

const personLine = (person: ListaPerson) =>
  person.companionOf ? `Acompanhante de ${person.companionOf}` : (person.group ?? LISTA_CATEGORY_LABEL[person.category]);

function NameList({ people, note }: { people: ListaPerson[]; note?: (person: ListaPerson) => string | null }) {
  return (
    <ul className="divide-y divide-[#efe5d0]">
      {people.map((person, index) => {
        const extra = note?.(person);
        return (
          <li key={`${person.name}-${index}`} className="flex items-start justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold leading-6 text-[#0d1e2e] [overflow-wrap:anywhere]">{person.name}</span>
              {personLine(person) && <span className="block text-[13px] leading-5 text-[#5c6168]">{personLine(person)}</span>}
            </span>
            {extra && <span className="mt-0.5 shrink-0 rounded-xl bg-[#e3edf1] px-2.5 py-1 text-[12px] font-semibold leading-4 text-[#1f4f66]">{extra}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function DietaryView({ lista }: { lista: ListaConfirmados }) {
  const groups = useMemo(() => dietaryGroups(lista.people), [lista.people]);
  const unknown = lista.people.filter((person) => person.dietary.status === "nao_informada").length;
  return (
    <section aria-label="Restrições alimentares" className="mt-5">
      <p className="text-[14px] leading-6 text-[#3a3f45]">
        Quem tem mais de uma restrição aparece em um grupo próprio.
        {unknown > 0 && ` ${plural(unknown, "pessoa confirmada ainda não informou se tem restrição.", "pessoas confirmadas ainda não informaram se têm restrição.")}`}
      </p>
      {groups.length === 0 ? (
        <Notice icon={Utensils}>Ninguém informou restrição alimentar até agora.</Notice>
      ) : (
        <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
          {groups.map((group) => (
            <div key={group.text} className={cn(PANEL, "px-5 pb-2 pt-4")}>
              <h2 className="flex items-start gap-2 text-[16px] font-semibold leading-6 text-[#8a4b12]">
                <Utensils className="mt-1 size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{group.text}</span>
                <span className="shrink-0 text-[14px] tabular-nums text-[#5c6168]">{plural(group.people.length, "pessoa", "pessoas")}</span>
              </h2>
              <div className="mt-1.5">
                <NameList people={group.people} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function BusView({ lista }: { lista: ListaConfirmados }) {
  const trips = [
    { title: "Ida", path: "Do escritório para a Fazenda", riders: lista.people.filter((person) => person.outbound), note: (person: ListaPerson) => (person.returning ? null : "Só ida") },
    { title: "Volta", path: "Da Fazenda para o escritório, ao final da festa", riders: lista.people.filter((person) => person.returning), note: (person: ListaPerson) => (person.outbound ? null : "Só volta") },
  ];
  return (
    <section aria-label="Micro-ônibus" className="mt-5 grid items-start gap-4 md:grid-cols-2">
      {trips.map((trip) => (
        <div key={trip.title} className={cn(PANEL, "px-5 pb-2 pt-4")}>
          <h2 className="flex items-center gap-2 text-[18px] font-semibold text-[#0d1e2e]">
            <Bus className="size-5 text-[#b98d45]" aria-hidden />
            <span className="flex-1">{trip.title}</span>
            <span className="text-[14px] tabular-nums text-[#5c6168]">{plural(trip.riders.length, "passageiro", "passageiros")}</span>
          </h2>
          <p className="mt-0.5 text-[13px] leading-5 text-[#5c6168]">{trip.path}</p>
          <div className="mt-2">
            <NameList people={trip.riders} note={trip.note} />
          </div>
        </div>
      ))}
    </section>
  );
}

function Summary({ lista, error, loading, onRefresh, onDownload, downloading, downloadError }: { lista: ListaConfirmados; error: string | null; loading: boolean; onRefresh: () => void; onDownload: () => void; downloading: boolean; downloadError: string | null }) {
  const time = listaTime(lista.updatedAt);
  return (
    <div className={cn(PANEL, "mt-6 flex flex-col gap-5 px-4 py-5 sm:px-7 md:flex-row md:items-center md:justify-between")}>
      <div className="flex items-center gap-4">
        <p className="font-[family-name:var(--font-festa-display)] text-[4.6rem] leading-[0.8] tabular-nums text-[#0d1e2e]">{lista.total}</p>
        <div>
          <p className="text-[17px] font-semibold leading-6 text-[#0d1e2e]">pessoas confirmadas</p>
          <p className="text-[14px] leading-6 text-[#5c6168]">
            {plural(lista.guests, "convidado", "convidados")} e {plural(lista.companions, "acompanhante", "acompanhantes")}
          </p>
        </div>
      </div>
      <div className="md:text-right">
        <p className="text-[14px] leading-6 text-[#3a3f45]" role="status">
          {error ? (
            <span className="font-semibold text-[#8a4b12]">{error} Mostrando a lista das {time}.</span>
          ) : (
            <>
              <strong className="font-semibold text-[#0d1e2e]">Atualizado às {time}</strong>
              <span className="block text-[13px] leading-5 text-[#5c6168]">Atualiza sozinho a cada minuto.</span>
            </>
          )}
        </p>
        <div className="mt-3 grid grid-cols-[auto_1fr] gap-2 md:flex md:justify-end">
          <button type="button" onClick={onRefresh} disabled={loading} className={cn(OUTLINE_BUTTON, "px-4 disabled:opacity-60 sm:px-5")}>
            <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden />
            Atualizar
          </button>
          <button type="button" onClick={onDownload} disabled={downloading} className={cn(GOLD_BUTTON, "h-11 whitespace-nowrap from-[#8a6429] to-[#7a5722] px-4 text-sm sm:px-5")}>
            {downloading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
            Baixar em Excel
          </button>
        </div>
        {downloadError && (
          <p role="alert" className="mt-2 text-[13px] font-semibold text-[#8a4b12]">
            {downloadError}
          </p>
        )}
      </div>
    </div>
  );
}

export function ListaConfirmadosClient({ token }: { token: string }) {
  const { lista, error, unavailable, loading, refresh } = useLista(token);
  const [view, setView] = useState<View>("lista");
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const download = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      // Lê de novo antes de montar o arquivo; sem internet, sai com a última lista e a hora dela.
      const current = (await refresh()) ?? lista;
      if (!current) return;
      const { downloadLista } = await import("@/lib/festa-lista-excel");
      downloadLista(current);
    } catch {
      setDownloadError("Não foi possível gerar o Excel. Tente de novo.");
    } finally {
      setDownloading(false);
    }
  };

  if (unavailable) {
    return (
      <Shell>
        <Notice icon={Link2Off}>{LISTA_UNAVAILABLE}</Notice>
      </Shell>
    );
  }
  if (!lista) {
    return (
      <Shell>
        {error && !loading ? (
          <Notice icon={RefreshCw}>
            Não foi possível carregar a lista.
            <button type="button" onClick={() => void refresh()} className={cn(OUTLINE_BUTTON, "mx-auto mt-4 flex")}>
              Tentar de novo
            </button>
          </Notice>
        ) : (
          <Notice icon={Loader2} spin>
            Carregando a lista…
          </Notice>
        )}
      </Shell>
    );
  }

  const restricted = lista.people.filter((person) => person.dietary.status === "informada").length;
  const riders = lista.people.filter((person) => person.outbound || person.returning).length;
  const views: { key: View; label: string; icon: LucideIcon; count: number }[] = [
    { key: "lista", label: "Lista completa", icon: Users, count: lista.total },
    { key: "restricoes", label: "Restrições alimentares", icon: Utensils, count: restricted },
    { key: "onibus", label: "Micro-ônibus", icon: Bus, count: riders },
  ];

  return (
    <Shell>
      <Summary lista={lista} error={error} loading={loading} onRefresh={() => void refresh()} onDownload={() => void download()} downloading={downloading} downloadError={downloadError} />
      <div className="mt-6 grid grid-cols-3 gap-1 rounded-[20px] bg-[#f1e6d3] p-1" role="group" aria-label="O que mostrar">
        {views.map(({ key, label, icon: Icon, count }) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-1.5 py-2 text-center text-[12px] font-semibold leading-4 transition sm:flex-row sm:gap-2 sm:text-[14px]",
              view === key ? "bg-white text-[#0d1e2e] shadow-[0_6px_16px_-10px_rgba(90,64,20,0.6)]" : "text-[#5f4a22] hover:bg-[#f8efdf]",
              FOCUS
            )}
          >
            <Icon className="hidden size-4 shrink-0 text-[#b98d45] sm:block" aria-hidden />
            {label}
            <span className="tabular-nums text-[#7a5a26]">{count}</span>
          </button>
        ))}
      </div>
      {view === "lista" && <ListView lista={lista} />}
      {view === "restricoes" && <DietaryView lista={lista} />}
      {view === "onibus" && <BusView lista={lista} />}
    </Shell>
  );
}
