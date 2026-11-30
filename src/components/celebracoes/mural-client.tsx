"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarHeart, ChevronDown, Heart,Loader2, MessageCircle, PartyPopper, Search, Settings2, Sparkles } from "lucide-react";
import { BodyText } from "@/components/comunicados/comms-visuals";
import { Pager, usePagination } from "@/components/comunicados/comms-pager";
import { Input } from "@/components/ui/input";
import { ChoiceChips } from "@/components/rh/form-controls";
import { EmployeeAvatar } from "@/components/ferias/employee-avatar";
import { CelebrationDialog } from "@/components/inicio/celebration-dialog";
import { celebCall, likePost } from "@/lib/celebracoes/client";
import { audienceText, daysAgo, matchesFilter } from "@/lib/celebracoes/rules";
import { MURAL_FILTERS, type MuralData, type MuralFilter, type MuralItem } from "@/lib/celebracoes/types";
import { bodyToPlain, excerpt } from "@/lib/comunicados/rules";
import { daysBetween, shortDate } from "@/lib/inicio/dates";
import type { HomeCelebration } from "@/lib/inicio/types";
import { searchKey } from "@/lib/rh/registration/combo-search";
import { cn } from "@/lib/utils";
import { CARD, CivilChips, DateFallback, FOCUS, INK, MUTED, MilestoneMark, PRIMARY, PersonFace, TypeBadge, dateCaption } from "./celeb-visuals";
import { ComposerDialog } from "./composer-dialog";
import { PostDialog, postTitle } from "./post-dialog";

const PAGE = 10;
const LONG_TEXT = 420;

/** Acima desta proporção (altura ÷ largura) a imagem é alta demais para aparecer inteira no feed. */
const TALL = 1.6;
/** Quanto da imagem alta aparece no feed antes de "Ver imagem inteira": 2:3 da largura do cartão. */
const PEEK = 1.5;

/**
 * Imagem do cartão: sempre na largura do cartão e na proporção real (sem faixa dos lados nem corte).
 * Ranking, aviso e outras artes muito altas mostram o começo com um degradê e o botão "Ver imagem inteira",
 * que abre a imagem toda ali mesmo no feed.
 */
function PostMedia({ item, onOpen }: { item: MuralItem; onOpen: () => void }) {
  const [whole, setWhole] = useState(false);
  const imageButton = useRef<HTMLButtonElement>(null);
  const { imageWidth: width, imageHeight: height } = item;
  const tall = !!width && !!height && height / width > TALL;
  const peek = tall && !whole;
  const expand = () => {
    setWhole(true);
    imageButton.current?.focus({ preventScroll: true });
  };
  return (
    <div className="relative mt-4">
      <button
        ref={imageButton}
        type="button"
        onClick={onOpen}
        className={cn("block w-full overflow-hidden bg-[#f4f7f8]", FOCUS)}
        style={peek ? { aspectRatio: `1 / ${PEEK}` } : undefined}
        aria-label={`Abrir ${postTitle(item)}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.imageUrl ?? undefined} alt="" loading="lazy" className="block h-auto w-full" style={width && height ? { aspectRatio: `${width} / ${height}` } : undefined} />
      </button>
      {peek && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-28 items-end sm:h-36 justify-center bg-gradient-to-b from-white/0 via-white/80 to-white pb-4">
          <button
            type="button"
            onClick={expand}
            className={cn(
              "pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-[#cfe0e5] bg-white px-5 text-sm font-semibold text-[#0f5f70] shadow-[0_4px_14px_rgba(4,32,47,0.14)] transition-colors hover:bg-[#f1f7f8]",
              FOCUS,
            )}
          >
            <ChevronDown className="size-4" aria-hidden />
            Ver imagem inteira
          </button>
        </div>
      )}
    </div>
  );
}

const isDate = (item: MuralItem) => item.type === "aniversario" || item.type === "empresa" || item.type === "boas_vindas";

/** "hoje", "ontem", "há 3 dias" ou "12 nov". */
function when(iso: string, today: string): string {
  const days = daysAgo(iso);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  if (days < 7) return `há ${days} dias`;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
  return shortDate(day, today);
}

/** A comemoração de data no formato do modal da tela inicial (arte, parabéns e cartão para as redes). */
function toHomeCelebration(item: MuralItem, today: string): HomeCelebration | null {
  const person = item.celebrated[0];
  if (!person || !item.celebratedOn || !item.year || (item.type !== "aniversario" && item.type !== "empresa")) return null;
  return {
    id: person.id,
    name: person.name,
    department: person.department,
    position: person.position,
    avatarUrl: person.avatarUrl,
    kind: item.type,
    year: item.year,
    day: Number(item.celebratedOn.slice(8, 10)),
    month: Number(item.celebratedOn.slice(5, 7)),
    inDays: daysBetween(today, item.celebratedOn),
    years: item.years,
    artUrl: item.imageUrl,
    likes: item.likes,
    liked: item.liked,
    comments: item.comments,
    praises: item.praises,
  };
}

function PostCard({
  item,
  today,
  busy,
  onOpen,
  onLike,
}: {
  item: MuralItem;
  today: string;
  busy: boolean;
  onOpen: () => void;
  onLike: () => void;
}) {
  const lead = isDate(item) ? item.celebrated[0] : item.author;
  const long = item.body.length > LONG_TEXT;
  const recognition = item.type === "reconhecimento";
  const likeLabel = item.type === "post" ? "Curtir" : item.type === "boas_vindas" ? "Dar boas-vindas" : "Parabenizar";
  return (
    <article className={cn(CARD, "overflow-hidden")} aria-label={postTitle(item)}>
      <header className="flex items-start gap-3 px-5 pt-5">
        {lead ? <PersonFace person={lead} /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#e8f8f8] text-[#1d7086]"><PartyPopper className="size-5" aria-hidden /></span>}
        <div className="min-w-0 flex-1">
          <p className={cn("text-[0.95rem] leading-snug", INK)}>
            {isDate(item) ? (
              <>
                <span className="font-semibold">{item.celebrated[0]?.name}</span>
                <span className={MUTED}> · {dateCaption(item)}</span>
              </>
            ) : recognition ? (
              <>
                <span className="font-semibold">{item.author?.name ?? "Alguém"}</span> reconheceu <span className="font-semibold">{item.celebrated[0]?.name}</span>
              </>
            ) : (
              <>
                <span className="font-semibold">{item.author?.name ?? (item.source === "feedz" ? "Ex-colaborador(a)" : "Pessoas e Cultura")}</span>{" "}
                {item.audience === "todos" ? (item.topic === "aviso" ? "publicou para todos" : "celebrou com todos") : <>{item.topic === "aviso" ? "publicou para" : "celebrou com"} <span className="font-semibold">{audienceText(item)}</span></>}
              </>
            )}
          </p>
          <p className={cn("mt-0.5 text-xs", MUTED)}>
            {when(item.publishAt, today)}
            {isDate(item) && item.celebrated[0]?.department ? ` · ${item.celebrated[0].department}` : ""}
            {!isDate(item) && item.author?.department ? ` · ${item.author.department}` : ""}
            {item.source === "feedz" ? " · veio do Feedz" : ""}
          </p>
        </div>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <TypeBadge item={item} />
          {item.type === "empresa" && <MilestoneMark years={item.years} />}
        </span>
      </header>

      {(item.body || item.civilValues.length > 0) && (
        <div className="space-y-3 px-5 pt-3">
          {item.body &&
            (long ? (
              <p className="text-[0.95rem] leading-7 text-[#3b5560]">
                {excerpt(bodyToPlain(item.body), LONG_TEXT)}{" "}
                <button type="button" onClick={onOpen} className={cn("font-semibold text-[#0f5f70] underline underline-offset-2", FOCUS)}>
                  Continuar lendo
                </button>
              </p>
            ) : (
              <BodyText text={item.body} />
            ))}
          <CivilChips values={item.civilValues} />
        </div>
      )}

      {item.imageUrl ? (
        <PostMedia item={item} onOpen={onOpen} />
      ) : isDate(item) ? (
        <button type="button" onClick={onOpen} className={cn("mt-4 block w-full px-5 text-left", FOCUS)} aria-label={`Abrir ${postTitle(item)}`}>
          <DateFallback item={item} compact />
        </button>
      ) : null}

      <footer className="mt-4 flex flex-wrap items-center gap-1 border-t border-[#eef3f5] px-3 py-2">
        {recognition ? (
          <Link href={`/feedback?aba=mural&f=${item.id.replace(/^fb:/, "")}`} className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#0f5f70] hover:bg-[#eef6f8]", FOCUS)}>
            <Sparkles className="size-4" aria-hidden />
            Ver no Feedback
          </Link>
        ) : (
          <>
            <button
              type="button"
              onClick={onLike}
              disabled={busy}
              aria-pressed={item.liked}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-60",
                FOCUS,
                item.liked ? "text-[#9b6b1e] hover:bg-[#fbf3e3]" : "text-[#3b5560] hover:bg-[#f1f7f8]",
              )}
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Heart className={cn("size-[1.1rem]", item.liked && "fill-[#c98a1e] text-[#c98a1e]")} aria-hidden />}
              {item.liked ? "Você curtiu" : likeLabel}
              {item.likes > 0 && <span className="tabular-nums font-normal">· {item.likes}</span>}
            </button>
            <button type="button" onClick={onOpen} className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#3b5560] hover:bg-[#f1f7f8]", FOCUS)}>
              <MessageCircle className="size-[1.1rem]" aria-hidden />
              {item.comments > 0 ? `${item.comments} ${item.comments === 1 ? "mensagem" : "mensagens"}` : "Escrever"}
            </button>
            {item.praises > 0 && (
              <span className={cn("ml-auto inline-flex items-center gap-1.5 px-3 text-xs", MUTED)}>
                <Sparkles className="size-3.5 text-[#b8863b]" aria-hidden />
                {item.praises} {item.praises === 1 ? "valor reconhecido" : "valores reconhecidos"}
              </span>
            )}
          </>
        )}
      </footer>
    </article>
  );
}

/** Coluna "Hoje e próximos dias": quem comemora hoje (já no mural) e nos próximos 7 dias. */
function ComingUp({ data, onOpen }: { data: MuralData; onOpen: (item: MuralItem) => void }) {
  const todays = data.items.filter((item) => isDate(item) && daysAgo(item.publishAt) === 0);
  const label = (kind: string, years: number | null) => (kind === "aniversario" ? "Aniversário" : kind === "empresa" ? `${years ?? ""} ${years === 1 ? "ano" : "anos"} de casa` : "Chega ao time");
  return (
    <section aria-label="Hoje e próximos dias" className={cn(CARD, "p-5")}>
      <h2 className={cn("flex items-center gap-2 text-base font-semibold", INK)}>
        <CalendarHeart className="size-5 text-[#b8863b]" aria-hidden />
        Hoje
      </h2>
      {todays.length ? (
        <ul className="mt-3 space-y-1">
          {todays.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => onOpen(item)} className={cn("flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-[#f7f3ea]", FOCUS)}>
                <EmployeeAvatar name={item.celebrated[0]?.name ?? ""} avatarUrl={item.celebrated[0]?.avatarUrl ?? null} className="h-9 w-9 ring-2 ring-[#E1B16D]" />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm font-semibold", INK)}>{item.celebrated[0]?.name}</span>
                  <span className={cn("block truncate text-xs", MUTED)}>{dateCaption(item)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={cn("mt-2 text-sm", MUTED)}>Nenhuma data hoje.</p>
      )}

      <h2 className={cn("mt-5 text-sm font-semibold", INK)}>Próximos 7 dias</h2>
      {data.upcoming.length ? (
        <ul className="mt-2 space-y-2.5">
          {data.upcoming.map((entry) => (
            <li key={`${entry.kind}:${entry.person.id}`} className="flex items-center gap-3">
              <EmployeeAvatar name={entry.person.name} avatarUrl={entry.person.avatarUrl} className="h-8 w-8" />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-sm", INK)}>{entry.person.name}</span>
                <span className={cn("block truncate text-xs", MUTED)}>{label(entry.kind, entry.years)}</span>
              </span>
              <span className={cn("shrink-0 text-xs font-semibold tabular-nums", MUTED)}>{shortDate(entry.celebratedOn)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={cn("mt-2 text-sm", MUTED)}>Nenhuma data nos próximos dias.</p>
      )}
    </section>
  );
}

export function MuralClient({ initial }: { initial: MuralData }) {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState(initial);
  const [filter, setFilter] = useState<MuralFilter>("todas");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(params.get("p"));
  const [composer, setComposer] = useState<{ editing: MuralItem | null; preset?: string[] } | null>(
    params.get("celebrar") ? { editing: null, preset: [params.get("celebrar") as string] } : null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [liking, setLiking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listTop = useRef<HTMLDivElement>(null);

  // Link do sino (/celebracoes?p=<id>) abre direto, também com a página já aberta.
  const linkId = params.get("p");
  const [lastLink, setLastLink] = useState(linkId);
  if (linkId !== lastLink) {
    setLastLink(linkId);
    if (linkId) setOpenId(linkId);
  }

  useEffect(() => {
    if (params.get("celebrar")) router.replace("/celebracoes", { scroll: false });
    // Só limpa o endereço do "Celebrar" vindo da Gestão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reload = useCallback(async () => {
    try {
      setData(await celebCall<MuralData>("/api/celebracoes"));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível atualizar o mural.");
    }
  }, []);

  const close = () => {
    setOpenId(null);
    if (params.get("p")) router.replace("/celebracoes", { scroll: false });
  };

  const like = async (item: MuralItem) => {
    setLiking(item.id);
    setError(null);
    try {
      const result = await likePost(item.id);
      setData((current) => ({ ...current, items: current.items.map((entry) => (entry.id === item.id ? { ...entry, likes: result.likes, liked: result.liked } : entry)) }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível curtir.");
    } finally {
      setLiking(null);
    }
  };

  const term = searchKey(query);
  const counts = Object.fromEntries(MURAL_FILTERS.map((option) => [option.value, data.items.filter((item) => matchesFilter(item, option.value)).length]));
  const visible = data.items.filter(
    (item) =>
      matchesFilter(item, filter) &&
      (!term || searchKey(`${item.body} ${item.author?.name ?? ""} ${item.celebrated.map((person) => person.name).join(" ")} ${item.department ?? ""}`).includes(term)),
  );
  const paging = usePagination(visible, PAGE, `${filter}|${term}`);

  const opened = openId ? (data.items.find((item) => item.id === openId) ?? null) : null;
  const openedDate = opened ? toHomeCelebration(opened, data.today) : null;
  const me = data.people.find((person) => person.id === data.me) ?? null;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,40rem)_19rem] lg:justify-center">
      <div className="min-w-0 space-y-5">
        {data.canPost && (
          <div className={cn(CARD, "flex items-center gap-3 p-3 sm:p-4")}>
            {me ? <PersonFace person={me} /> : null}
            <button
              type="button"
              onClick={() => setComposer({ editing: null })}
              className={cn("flex min-h-11 flex-1 items-center rounded-xl border border-[#dbe6e9] bg-[#f7fafb] px-4 text-left text-[0.95rem] text-[#5a717b] hover:border-[#b9d6dc] hover:bg-white", FOCUS)}
            >
              O que vamos celebrar hoje?
            </button>
            <button type="button" onClick={() => setComposer({ editing: null })} className={cn("hidden h-11 shrink-0 items-center gap-2 rounded-xl px-5 text-sm font-semibold sm:inline-flex", PRIMARY, FOCUS)}>
              <PartyPopper className="size-4" aria-hidden />
              Celebrar
            </button>
          </div>
        )}

        {notice && (
          <div role="status" className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <span className="min-w-0 flex-1">{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className={cn("inline-flex h-9 items-center rounded-lg px-2 font-semibold underline", FOCUS)}>
              Fechar
            </button>
          </div>
        )}
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        <div ref={listTop} className="flex scroll-mt-36 flex-wrap items-center gap-3">
          <ChoiceChips
            label="Mostrar"
            value={filter}
            onChange={setFilter}
            options={MURAL_FILTERS.filter((option) => option.value === "todas" || counts[option.value] > 0 || option.value === filter).map((option) => ({ ...option, count: counts[option.value] }))}
          />
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]" aria-hidden />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar no mural" className="h-11 rounded-xl bg-white pl-9" aria-label="Buscar no mural" />
          </div>
        </div>

        {/* No celular, as datas de hoje e dos próximos dias vêm antes do mural. */}
        <div className="lg:hidden">
          <ComingUp data={data} onOpen={(item) => setOpenId(item.id)} />
        </div>

        {visible.length ? (
          <>
            <div className="space-y-5">
              {paging.items.map((item) => (
                <PostCard key={item.id} item={item} today={data.today} busy={liking === item.id} onOpen={() => setOpenId(item.id)} onLike={() => void like(item)} />
              ))}
            </div>
            <Pager
              page={paging.page}
              pageCount={paging.pageCount}
              total={paging.total}
              size={paging.size}
              noun={paging.total === 1 ? "celebração" : "celebrações"}
              onChange={paging.setPage}
              scrollTo={listTop}
            />
          </>
        ) : (
          <div className={cn(CARD, "grid place-items-center gap-3 px-6 py-14 text-center")}>
            <span className="grid size-12 place-items-center rounded-2xl bg-[#fbefd6] text-[#9b6b1e]">
              <PartyPopper className="size-6" aria-hidden />
            </span>
            <p className={cn("font-semibold", INK)}>{data.items.length ? "Nada com esses filtros" : "O mural ainda está vazio"}</p>
            <p className={cn("max-w-md text-sm", MUTED)}>
              {data.items.length ? "Troque o filtro ou limpe a busca." : "Os aniversários, o tempo de casa e as boas-vindas aparecem aqui sozinhos. Que tal celebrar uma conquista da equipe?"}
            </p>
          </div>
        )}
      </div>

      <aside className="hidden space-y-4 lg:block">
        <ComingUp data={data} onOpen={(item) => setOpenId(item.id)} />
        {data.canManage && (
          <Link href="/rh/celebracoes" className={cn(CARD, "flex min-h-11 items-center gap-2 px-5 py-3 text-sm font-semibold text-[#0f5f70] hover:bg-[#f4fafb]", FOCUS)}>
            <Settings2 className="size-4" aria-hidden />
            Gestão do mural
          </Link>
        )}
      </aside>

      {opened && openedDate ? (
        <CelebrationDialog item={openedDate} today={data.today} onClose={close} onChanged={() => void reload()} />
      ) : opened && opened.type !== "reconhecimento" ? (
        <PostDialog
          item={opened}
          onClose={close}
          onChanged={() => void reload()}
          onEdit={(item) => {
            close();
            setComposer({ editing: item });
          }}
          onDeleted={(message) => {
            close();
            setNotice(message);
            void reload();
          }}
        />
      ) : null}

      {composer && (
        <ComposerDialog
          editing={composer.editing}
          presetPeople={composer.preset}
          people={data.people}
          departments={data.departments}
          onClose={() => setComposer(null)}
          onSaved={(message) => {
            setComposer(null);
            setNotice(message);
            setFilter("todas");
            void reload();
          }}
        />
      )}
    </div>
  );
}
