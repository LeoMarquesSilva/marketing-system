"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  CalendarClock,
  CalendarDays,
  CalendarX2,
  Car,
  CircleCheck,
  CircleSlash,
  CircleX,
  ClipboardCheck,
  Clock,
  History,
  ListTodo,
  LoaderCircle,
  RefreshCw,
  Repeat,
  TriangleAlert,
  UserRoundPlus,
  UserRoundX,
  Users,
} from "lucide-react";
import { Segmented } from "@/components/facilities/form-parts";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { ALERTAS_DO_VIOS, alertasDaAudiencia, duracaoMin, entraNaDistribuicao, local, respostasDosConvites, somarDias, type Contexto } from "@/lib/audiencias/agenda";
import { ultimaAtualizacao } from "@/lib/audiencias/check";
import type { AlertaAudiencia, Audiencia, Papel, PessoaPauta } from "@/lib/audiencias/tipos";
import { cn } from "@/lib/utils";
import { IconeOpcao, Seletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Carregando, Painel, PainelTopo, Vazio } from "../vistagem/ui";
import { CartaoDoDia, type ComAlertas } from "./cartao-do-dia";
import { ChipsDeFiltro, type ChipDeFiltro } from "./chips-de-filtro";
import { AcessoPauta, Avatar, CnjNoTribunal, Dupla, LogoCliente, ResumoDoFiltro, SeloOrigem, SeloTipo, TextoComCi, TrocaDialog, cliente, diaCurto, diaPorExtenso, hora, mensagemDeErro, pautaApi, quando, type DadosDaPauta } from "./comum";
import { BarraDesfazer, useConferencia } from "./conferencia";
import { DetalheAudiencia, type NavegacaoNaLista } from "./detalhe-audiencia";

type Dados = DadosDaPauta & { hoje: string; dias: string[] };

/** Os chips de filtro ("" = todas dos dois dias). */
type Filtro = "" | "semTitular" | "conflito" | "vios" | "cedo";

const PROBLEMAS_DE_PESSOA: AlertaAudiencia["tipo"][] = ["sem_titular", "choque", "deslocamento", "recusou"];

function noFiltro(filtro: Exclude<Filtro, "">, { aud, alertas }: ComAlertas): boolean {
  if (filtro === "semTitular") return aud.situacao === "designada" && alertas.some((al) => al.tipo === "sem_titular" || al.tipo === "recusou");
  if (filtro === "conflito") return alertas.some((al) => al.tipo === "choque" || al.tipo === "deslocamento");
  if (filtro === "vios") return alertas.some((al) => ALERTAS_DO_VIOS.includes(al.tipo));
  return alertas.some((al) => al.tipo === "cedo");
}

/** O problema em uma palavra, com ícone, para a fila de decisões (o texto completo vem embaixo). */
const PROBLEMA: Partial<Record<AlertaAudiencia["tipo"], { icone: LucideIcon; rotulo: string }>> = {
  sem_titular: { icone: UserRoundX, rotulo: "Sem titular" },
  recusou: { icone: CircleX, rotulo: "Titular recusou o convite" },
  choque: { icone: TriangleAlert, rotulo: "Conflito de horário" },
  deslocamento: { icone: Car, rotulo: "Sem tempo de deslocamento" },
  mudou: { icone: Repeat, rotulo: "Mudou no tribunal" },
  cancelada: { icone: CircleSlash, rotulo: "Cancelada no PJe" },
  vios_falta: { icone: CalendarX2, rotulo: "Falta no VIOS" },
  vios_diverge: { icone: CalendarClock, rotulo: "Data diferente no VIOS" },
  vios_concluida: { icone: ClipboardCheck, rotulo: "Concluída no VIOS" },
  vios_aberta: { icone: ListTodo, rotulo: "Aberta no VIOS" },
};

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function DistribuicaoClient() {
  return (
    <AcessoPauta>
      <Distribuicao />
    </AcessoPauta>
  );
}

function Distribuicao() {
  const { profile } = useAuth();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [troca, setTroca] = useState<{ aud: Audiencia; papel: Papel } | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("");
  const [pessoa, setPessoa] = useState("");
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<Audiencia | null>(null);
  const [diaDoQuadro, setDiaDoQuadro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      setDados(await pautaApi.get<Dados>("/distribuicao"));
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const pessoas = useMemo(() => new Map((dados?.pessoas ?? []).map((p) => [p.id, p])), [dados]);
  const porId = useMemo(() => new Map((dados?.audiencias ?? []).map((a) => [a.id, a])), [dados]);
  const contexto: Contexto = useMemo(
    () => ({ pessoas, todas: dados?.audiencias ?? [], duracoes: dados?.duracoes, respostas: respostasDosConvites(dados?.convites ?? [], dados?.audiencias ?? []) }),
    [pessoas, dados]
  );

  const { conferindo, desfazer, fecharDesfazer, conferir, desfazerConferencia } = useConferencia({ porId, setDados, setAberta, nome: profile?.name?.trim() || "Você", aoErro: setErro });

  const dias = useMemo(() => dados?.dias ?? [], [dados]);
  const dia = diaDoQuadro && dias.includes(diaDoQuadro) ? diaDoQuadro : dias[0] ?? null;

  const { todas, comPessoaEBusca, decisoes, emOrdem } = useMemo(() => {
    const diasSet = new Set(dias);
    const doPeriodo = (dados?.audiencias ?? []).filter((a) => diasSet.has(local(a.inicio).dia) && a.situacao !== "realizada");
    // O que aparece: as designadas e as canceladas que ainda pedem decisão.
    const todas: ComAlertas[] = doPeriodo
      .map((a) => ({ aud: a, alertas: alertasDaAudiencia(a, contexto) }))
      .filter((x) => x.aud.situacao === "designada" || x.alertas.some((al) => al.grave))
      .sort((x, y) => x.aud.inicio.localeCompare(y.aud.inicio));
    const termo = semAcento(busca.trim());
    const comPessoaEBusca = todas.filter(({ aud: a }) => {
      if (pessoa && a.titularId !== pessoa && a.backupId !== pessoa) return false;
      if (!termo) return true;
      return semAcento([a.cnj, cliente(a), a.parteContraria, a.orgao, a.viosTarefaCi, a.titularId && pessoas.get(a.titularId)?.nomeVios, a.backupId && pessoas.get(a.backupId)?.nomeVios].filter(Boolean).join(" ")).includes(termo);
    });
    const doFiltro = filtro ? comPessoaEBusca.filter((x) => noFiltro(filtro, x)) : comPessoaEBusca;
    return {
      todas,
      comPessoaEBusca,
      decisoes: doFiltro.filter((x) => x.alertas.some((al) => al.grave)),
      emOrdem: doFiltro.filter((x) => x.aud.situacao === "designada" && !x.alertas.some((al) => al.grave)),
    };
  }, [dados, dias, contexto, busca, pessoa, filtro, pessoas]);

  const contagem = (f: Exclude<Filtro, "">) => comPessoaEBusca.filter((x) => noFiltro(f, x)).length;
  const chips: ChipDeFiltro<Exclude<Filtro, "">>[] = [
    { valor: "semTitular" as const, rotulo: "Sem titular", icone: UserRoundX, contagem: contagem("semTitular"), dica: "Sem titular ou com a titular que recusou o convite do Outlook", grave: true },
    { valor: "conflito" as const, rotulo: "Conflito ou deslocamento", icone: TriangleAlert, contagem: contagem("conflito"), dica: "Conflito de horário ou sem tempo de deslocamento" },
    { valor: "vios" as const, rotulo: "Conferir no VIOS", icone: Repeat, contagem: contagem("vios"), dica: "Mudou ou cancelou no tribunal, ou não bate com o VIOS" },
    { valor: "cedo" as const, rotulo: "Antes das 10h", icone: Clock, contagem: contagem("cedo"), dica: "Começam antes das 10h" },
  ].filter((c) => c.contagem > 0 || c.valor === filtro);

  const porPessoa = useMemo(() => {
    const m = new Map<string, number>();
    for (const { aud } of todas) for (const id of new Set([aud.titularId, aud.backupId])) if (id) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [todas]);

  const filtrosAtivos = [
    filtro ? chips.find((c) => c.valor === filtro)?.rotulo ?? null : null,
    pessoa ? `Pessoa: ${pessoas.get(pessoa)?.nomeCurto ?? "—"}` : null,
    busca.trim() ? `Busca: “${busca.trim()}”` : null,
  ].filter((f): f is string => Boolean(f));

  function limparFiltros() {
    setFiltro("");
    setPessoa("");
    setBusca("");
  }

  function atualizar(aud: Audiencia) {
    setDados((d) => (d ? { ...d, audiencias: d.audiencias.map((a) => (a.id === aud.id ? aud : a)) } : d));
    setAberta((a) => (a?.id === aud.id ? aud : a));
  }

  // Setas do modal: primeiro as decisões, depois as em ordem (a ordem da tela).
  const ids = useMemo(() => [...decisoes, ...emOrdem].map((x) => x.aud.id), [decisoes, emOrdem]);
  const navegacao = useMemo<NavegacaoNaLista | null>(() => {
    if (!aberta) return null;
    const i = ids.indexOf(aberta.id);
    if (i < 0) return null;
    return { posicao: i + 1, total: ids.length, anterior: ids[i - 1] ?? null, proxima: ids[i + 1] ?? null };
  }, [aberta, ids]);

  async function conferirNoModal(aud: Audiencia) {
    await conferir([aud.id]);
  }

  function irParaOQuadro(d: string) {
    setDiaDoQuadro(d);
    document.getElementById("quadro-da-equipe")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (carregando && !dados) return <Carregando rotulo="Carregando a distribuição" />;

  const totalDesignadas = todas.filter((x) => x.aud.situacao === "designada").length;
  const pendentes = todas.filter((x) => x.alertas.some((al) => al.grave)).length;
  const designadasEmOrdem = todas.filter((x) => x.aud.situacao === "designada" && !x.alertas.some((al) => al.grave)).length;
  const atualizadoEm = ultimaAtualizacao(dados?.leituras ?? []);
  const itensDoDia = (d: string) => todas.filter((x) => local(x.aud.inicio).dia === d);

  return (
    <div className={cn("space-y-4", desfazer && "pb-20")}>
      <BarraAba
        resumo={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title="Hora da leitura mais recente do tribunal (PJe e DJEN) e do VIOS">
              <History className="size-3.5 text-[#3e84a8]" aria-hidden />
              {atualizadoEm ? (
                <span>
                  Atualizado em <b className="font-medium tabular-nums text-foreground">{quando(atualizadoEm)}</b>
                </span>
              ) : (
                "Nenhuma leitura ainda"
              )}
            </span>
            <Button variant="ghost" size="sm" onClick={() => void carregar()} disabled={carregando} title="Relê a pauta e os alertas">
              {carregando ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
              Atualizar
            </Button>
          </div>
        }
      >
        <Busca placeholder="Buscar cliente, processo, pessoa ou CI" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => (e.key === "Escape" ? setBusca("") : null)} aria-label="Buscar audiência" />
        <Seletor
          rotulo="Pessoa"
          className="sm:w-56"
          valor={pessoa}
          onChange={setPessoa}
          todos={{ rotulo: "Todas as pessoas", contagem: todas.length, icone: <IconeOpcao icone={Users} /> }}
          opcoes={(dados?.pessoas ?? [])
            .filter((p) => p.fazAudiencia && p.ativo)
            .map((p) => ({ valor: p.id, rotulo: p.nomeCurto, contagem: porPessoa.get(p.id) ?? 0, icone: <Avatar pessoa={p} className="size-5" /> }))}
        />
      </BarraAba>
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]" data-tour="pt-dist-dias">
        <CartaoDaReuniao hoje={dados?.hoje ?? null} dias={dias} pendentes={pendentes} emOrdem={designadasEmOrdem} total={totalDesignadas} />
        {dias.map((d) => (
          <CartaoDoDia
            key={d}
            dia={d}
            itens={itensDoDia(d)}
            hoje={dados?.hoje ?? ""}
            pessoas={pessoas}
            carregando={!dados}
            rotulo={dados && d === somarDias(dados.hoje, 1) ? "Amanhã" : diaPorExtenso(d).split(",")[0]}
            aoClicar={() => irParaOQuadro(d)}
          />
        ))}
      </div>

      {chips.length ? (
        <div data-tour="pt-dist-filtros">
          <ChipsDeFiltro valor={filtro} chips={chips} total={comPessoaEBusca.length} onChange={setFiltro} />
        </div>
      ) : null}
      <ResumoDoFiltro mostrando={decisoes.length + emOrdem.length} de={todas.length} unidade="audiências dos dois dias" filtros={filtrosAtivos} aoLimpar={limparFiltros} />

      <Painel data-tour="pt-dist-decisoes">
        <PainelTopo
          titulo={
            <span className={cn("flex items-center gap-2", decisoes.length ? "text-red-700" : "text-emerald-700")}>
              {decisoes.length ? <TriangleAlert className="size-4" aria-hidden /> : <CircleCheck className="size-4" aria-hidden />}
              {decisoes.length ? `Precisa de decisão · ${decisoes.length}` : "Tudo decidido"}
            </span>
          }
          descricao="Sem titular, conflito de horário, deslocamento, convite recusado, mudança ou cancelamento no tribunal, ou diferença com o VIOS. Cada linha traz a ação que resolve."
        />
        {!decisoes.length ? (
          <Vazio icone={CircleCheck} titulo="Nada pendente">
            {filtrosAtivos.length ? "Nada pendente com estes filtros." : "Todas as audiências dos dois dias têm titular e nada mudou no tribunal."}
          </Vazio>
        ) : (
          <ul>
            {decisoes.map((x) => (
              <ItemDaDecisao
                key={x.aud.id}
                item={x}
                pessoas={pessoas}
                contexto={contexto}
                conferindo={conferindo}
                aoAbrir={() => setAberta(x.aud)}
                aoTrocar={(papel) => setTroca({ aud: x.aud, papel })}
                aoConferir={() => void conferir([x.aud.id]).catch(() => undefined)}
              />
            ))}
          </ul>
        )}
      </Painel>

      {dia ? (
        <Painel id="quadro-da-equipe" style={{ scrollMarginTop: 80 }} data-tour="pt-dist-quadro">
          <PainelTopo
            titulo={
              <span className="flex items-center gap-2">
                <Users className="size-4 text-[#3e84a8]" aria-hidden />
                Quadro da equipe
              </span>
            }
            descricao="Quem está em qual audiência, hora a hora. Bloco cheio é titular, tracejado é backup; vermelho é conflito. Clique no bloco para abrir a audiência, ou no nome para filtrar a pessoa."
          >
            {dias.length > 1 ? (
              <Segmented label="Dia do quadro" value={dia} options={dias.map((d) => ({ value: d, label: diaCurto(d) }))} onChange={setDiaDoQuadro} />
            ) : null}
          </PainelTopo>
          <QuadroDaEquipe
            itens={comPessoaEBusca.filter((x) => local(x.aud.inicio).dia === dia && x.aud.situacao === "designada")}
            pessoas={dados?.pessoas ?? []}
            duracoes={dados?.duracoes}
            pessoaAtiva={pessoa}
            aoAbrir={(a) => setAberta(a)}
            aoFiltrarPessoa={(id) => setPessoa((atual) => (atual === id ? "" : id))}
          />
        </Painel>
      ) : null}

      <Painel>
        <PainelTopo titulo={`Em ordem · ${emOrdem.length}`} descricao="Com titular e nada a decidir. Dá para trocar titular ou backup direto daqui." />
        {dias.map((d) => {
          const doDia = emOrdem.filter((x) => local(x.aud.inicio).dia === d);
          return (
            <div key={d}>
              <p className="flex items-center gap-2 border-b border-[#e6eef0] bg-[#f2f8f9] px-4 py-2 text-sm font-semibold text-[#10293a]">
                <CalendarDays className="size-4 text-[#3e84a8]" aria-hidden />
                {diaPorExtenso(d)}
                <span className="text-xs font-normal text-muted-foreground">
                  {doDia.length} {doDia.length === 1 ? "audiência" : "audiências"}
                </span>
              </p>
              {!doDia.length ? <p className="px-4 py-3 text-sm text-muted-foreground">Nenhuma audiência em ordem neste dia.</p> : null}
              <ul>
                {doDia.map((x) => (
                  <ItemEmOrdem key={x.aud.id} item={x} pessoas={pessoas} contexto={contexto} aoAbrir={() => setAberta(x.aud)} aoTrocar={(papel) => setTroca({ aud: x.aud, papel })} />
                ))}
              </ul>
            </div>
          );
        })}
      </Painel>

      {dados && !dados.audiencias.length ? <Aviso tom="info">Nenhuma audiência lida para estes dias. Confira em Configurações quando foi a última leitura do PJe.</Aviso> : null}

      <DetalheAudiencia
        aud={aberta}
        dados={dados}
        contexto={contexto}
        aoFechar={() => setAberta(null)}
        aoAtualizar={atualizar}
        aoTrocar={(aud, papel) => setTroca({ aud, papel })}
        navegacao={navegacao}
        aoNavegar={(id) => setAberta(porId.get(id) ?? null)}
        aoConferir={conferirNoModal}
      />
      {dados ? <TrocaDialog aud={troca?.aud ?? null} papel={troca?.papel ?? "titular"} dados={dados} aberto={Boolean(troca)} aoFechar={() => setTroca(null)} aoTrocar={atualizar} /> : null}

      {desfazer ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
          <BarraDesfazer desfazer={desfazer} aoDesfazer={() => void desfazerConferencia()} aoFechar={fecharDesfazer} />
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ topo */

/** A reunião do dia: quantas decisões faltam e o andamento (quantas das audiências dos dois dias já estão em ordem). */
function CartaoDaReuniao({ hoje, dias, pendentes, emOrdem, total }: { hoje: string | null; dias: string[]; pendentes: number; emOrdem: number; total: number }) {
  const pct = total ? Math.round((emOrdem / total) * 100) : 100;
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-[#10293a] bg-[#10293a] p-4 text-white">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase text-[#47cdd0]">Reunião de hoje</p>
        <p className="text-xs capitalize text-white/70">{hoje ? diaCurto(hoje) : ""}</p>
      </div>
      <div className="mt-2 flex items-end gap-2">
        {pendentes ? (
          <>
            <p className="text-[2rem] font-semibold leading-none tabular-nums">{pendentes}</p>
            <p className="pb-0.5 text-sm text-white/80">{pendentes === 1 ? "decisão pendente" : "decisões pendentes"}</p>
          </>
        ) : (
          <p className="inline-flex items-center gap-2 text-xl font-semibold">
            <CircleCheck className="size-6 text-[#8fe3c5]" aria-hidden />
            Tudo decidido
          </p>
        )}
      </div>
      <p className="mt-1 text-xs text-white/70">Cobre {dias.map((d) => diaCurto(d)).join(" e ") || "os próximos dias úteis"}</p>
      <div className="mt-auto pt-3">
        <div className="flex items-center justify-between text-xs text-white/75">
          <span>
            {emOrdem} de {total} em ordem
          </span>
          <span className="tabular-nums">{pct}%</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Audiências em ordem">
          <div className="h-full rounded-full bg-[#47cdd0] transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ listas */

const pararClique = (e: { stopPropagation: () => void }) => e.stopPropagation();

function LinhaClicavel({ aoAbrir, className, children }: { aoAbrir: () => void; className?: string; children: ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={aoAbrir}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        aoAbrir();
      }}
      className={cn("w-full cursor-pointer px-4 py-3 text-left transition-colors duration-150 hover:bg-[#f6fafb] focus-visible:bg-[#f6fafb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#47cdd0]", className)}
    >
      {children}
    </div>
  );
}

function QuandoEQuem({ aud }: { aud: Audiencia }) {
  return (
    <span className="block">
      <span className="block text-base font-semibold tabular-nums text-[#10293a]">{hora(aud.inicio)}</span>
      <span className="block text-xs capitalize text-muted-foreground">{diaCurto(local(aud.inicio).dia)}</span>
    </span>
  );
}

function AudienciaResumo({ aud }: { aud: Audiencia }) {
  const cancelada = aud.situacao === "cancelada";
  return (
    <span className="flex min-w-0 items-start gap-2.5">
      <LogoCliente aud={aud} tamanho="md" className={cn("mt-0.5", cancelada && "opacity-60")} />
      <span className="block min-w-0">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("truncate text-sm font-semibold", cancelada && "text-muted-foreground line-through")}>{cliente(aud)}</span>
          <SeloTipo aud={aud} />
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          <CnjNoTribunal cnj={aud.cnj} tribunal={aud.tribunal} /> · {aud.orgao ?? "—"}
        </span>
        <span className="mt-1 flex flex-wrap gap-1">
          <SeloOrigem aud={aud} />
        </span>
      </span>
    </span>
  );
}

/** Uma decisão: o problema em destaque (ícone + nome + a frase), quem está e o botão que resolve. */
function ItemDaDecisao({
  item,
  pessoas,
  contexto,
  conferindo,
  aoAbrir,
  aoTrocar,
  aoConferir,
}: {
  item: ComAlertas;
  pessoas: Map<string, PessoaPauta>;
  contexto: Contexto;
  conferindo: boolean;
  aoAbrir: () => void;
  aoTrocar: (papel: Papel) => void;
  aoConferir: () => void;
}) {
  const { aud, alertas } = item;
  const graves = alertas.filter((a) => a.grave);
  const precisaPessoa = aud.situacao === "designada" && graves.some((a) => PROBLEMAS_DE_PESSOA.includes(a.tipo));
  const precisaConferir = graves.some((a) => ALERTAS_DO_VIOS.includes(a.tipo));
  return (
    <li className="border-b border-[#e6eef0] last:border-b-0">
      <LinhaClicavel aoAbrir={aoAbrir} className="grid gap-3 lg:grid-cols-[4.25rem_minmax(0,1.35fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto] lg:items-center lg:gap-4">
        <QuandoEQuem aud={aud} />
        <AudienciaResumo aud={aud} />
        <span className="block min-w-0 space-y-1.5">
          {graves.map((a) => {
            const p = PROBLEMA[a.tipo];
            const Icone = p?.icone ?? TriangleAlert;
            return (
              <span key={a.tipo + a.texto} className="flex items-start gap-2">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-red-50 text-red-700 ring-1 ring-red-200" aria-hidden>
                  <Icone className="size-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-red-800">{p?.rotulo ?? "Pede atenção"}</span>
                  <span className="block text-xs text-muted-foreground">
                    <TextoComCi texto={a.texto} />
                  </span>
                </span>
              </span>
            );
          })}
        </span>
        <Dupla aud={aud} pessoas={pessoas} respostas={contexto.respostas?.get(aud.id)} />
        <span className="flex flex-wrap items-center gap-1.5 lg:flex-col lg:items-stretch">
          {precisaPessoa ? (
            <Button
              size="sm"
              onClick={(e) => {
                pararClique(e);
                aoTrocar("titular");
              }}
              onKeyDown={pararClique}
            >
              {aud.titularId ? <Repeat /> : <UserRoundPlus />}
              {aud.titularId ? "Trocar titular" : "Definir titular"}
            </Button>
          ) : null}
          {precisaConferir ? (
            <Button
              size="sm"
              variant="outline"
              disabled={conferindo}
              onClick={(e) => {
                pararClique(e);
                aoConferir();
              }}
              onKeyDown={pararClique}
            >
              <CircleCheck />
              Conferido no VIOS
            </Button>
          ) : null}
        </span>
      </LinhaClicavel>
    </li>
  );
}

/** Uma audiência em ordem: hora, cliente, quem vai e os atalhos de troca. */
function ItemEmOrdem({
  item,
  pessoas,
  contexto,
  aoAbrir,
  aoTrocar,
}: {
  item: ComAlertas;
  pessoas: Map<string, PessoaPauta>;
  contexto: Contexto;
  aoAbrir: () => void;
  aoTrocar: (papel: Papel) => void;
}) {
  const { aud, alertas } = item;
  const leves = alertas.filter((a) => !a.grave && a.tipo !== "cedo");
  return (
    <li className="border-b border-[#e6eef0] last:border-b-0">
      <LinhaClicavel aoAbrir={aoAbrir} className="grid gap-3 py-2.5 lg:grid-cols-[4.25rem_minmax(0,1.35fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto] lg:items-center lg:gap-4">
        <span className="block">
          <span className="block text-base font-semibold tabular-nums text-[#10293a]">{hora(aud.inicio)}</span>
          {alertas.some((a) => a.tipo === "cedo") ? (
            <span className="inline-flex items-center gap-0.5 text-xs font-medium text-amber-800" title="Começa antes das 10h">
              <Clock className="size-3" aria-hidden />
              cedo
            </span>
          ) : null}
        </span>
        <AudienciaResumo aud={aud} />
        <span className="block min-w-0 text-xs text-muted-foreground">
          {leves.length ? (
            leves.map((a) => (
              <span key={a.tipo} className="flex items-center gap-1 font-medium text-amber-800">
                <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                {a.texto}
              </span>
            ))
          ) : (
            <span className="inline-flex items-center gap-1">
              <CircleCheck className="size-3.5 text-[#9fb4bc]" aria-hidden />
              Em ordem
            </span>
          )}
        </span>
        <Dupla aud={aud} pessoas={pessoas} respostas={contexto.respostas?.get(aud.id)} />
        <span className="flex items-center gap-1.5">
          {aud.correspondente?.trim() ? null : (
            <Button
              size="sm"
              variant="outline"
              onClick={(e) => {
                pararClique(e);
                aoTrocar("titular");
              }}
              onKeyDown={pararClique}
            >
              <Repeat />
              Titular
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              pararClique(e);
              aoTrocar("backup");
            }}
            onKeyDown={pararClique}
          >
            Backup
          </Button>
        </span>
      </LinhaClicavel>
    </li>
  );
}

/* ------------------------------------------------------------------ quadro */

interface Bloco {
  aud: Audiencia;
  papel: Papel | "sem_titular";
  ini: number;
  fim: number;
  conflito: boolean;
  faixa: number;
}

/** Distribui os blocos de uma pessoa em faixas, para os que se sobrepõem não ficarem um em cima do outro. */
function emFaixas(blocos: Omit<Bloco, "faixa">[]): { blocos: Bloco[]; faixas: number } {
  const fins: number[] = [];
  const saida: Bloco[] = [];
  for (const b of [...blocos].sort((x, y) => x.ini - y.ini)) {
    let faixa = fins.findIndex((fim) => fim <= b.ini);
    if (faixa < 0) {
      faixa = fins.length;
      fins.push(b.fim);
    } else fins[faixa] = b.fim;
    saida.push({ ...b, faixa });
  }
  return { blocos: saida, faixas: Math.max(1, fins.length) };
}

const ALTURA_FAIXA = 30;

/**
 * Quadro advogado × horário de um dia: cada pessoa numa linha, as audiências como blocos na hora certa (cheio =
 * titular, tracejado = backup, vermelho = conflito, amarelo-claro = prévia). Quem não tem audiência fica em "Livres".
 */
function QuadroDaEquipe({
  itens,
  pessoas,
  duracoes,
  pessoaAtiva,
  aoAbrir,
  aoFiltrarPessoa,
}: {
  itens: ComAlertas[];
  pessoas: PessoaPauta[];
  duracoes?: Record<string, number>;
  pessoaAtiva: string;
  aoAbrir: (aud: Audiencia) => void;
  aoFiltrarPessoa: (id: string) => void;
}) {
  const intervaloDe = (aud: Audiencia) => {
    const ini = local(aud.inicio).minutos;
    return [ini, ini + duracaoMin(aud, duracoes)] as const;
  };
  const comHora = itens.filter((x) => local(x.aud.inicio).hora !== "00:00");
  const inicios = comHora.map((x) => intervaloDe(x.aud)[0]);
  const fins = comHora.map((x) => intervaloDe(x.aud)[1]);
  const de = Math.min(8 * 60, ...inicios.map((m) => Math.floor(m / 60) * 60));
  const ate = Math.max(18 * 60, ...fins.map((m) => Math.ceil(m / 60) * 60));
  const total = ate - de;
  const horas = Array.from({ length: total / 60 + 1 }, (_, i) => de / 60 + i);

  const linhas = pessoas
    .filter((p) => p.ativo && p.fazAudiencia)
    .map((p) => {
      const blocos = comHora
        .filter((x) => x.aud.titularId === p.id || x.aud.backupId === p.id)
        .map((x) => {
          const [ini, fim] = intervaloDe(x.aud);
          const papel: Papel = x.aud.titularId === p.id ? "titular" : "backup";
          const conflito = papel === "titular" && x.alertas.some((al) => al.tipo === "choque" || al.tipo === "deslocamento");
          return { aud: x.aud, papel, ini, fim, conflito };
        });
      return { pessoa: p, ...emFaixas(blocos) };
    });
  const comAudiencia = linhas.filter((l) => l.blocos.length).sort((a, b) => Math.min(...a.blocos.map((x) => x.ini)) - Math.min(...b.blocos.map((x) => x.ini)));
  const livres = linhas.filter((l) => !l.blocos.length).map((l) => l.pessoa);
  const semTitular = emFaixas(
    comHora
      .filter((x) => !x.aud.titularId && !x.aud.correspondente?.trim() && entraNaDistribuicao(x.aud))
      .map((x) => {
        const [ini, fim] = intervaloDe(x.aud);
        return { aud: x.aud, papel: "sem_titular" as const, ini, fim, conflito: false };
      })
  );
  const semHorario = itens.filter((x) => local(x.aud.inicio).hora === "00:00");

  const posicao = (b: Bloco) => ({
    left: `${((b.ini - de) / total) * 100}%`,
    width: `max(${((b.fim - b.ini) / total) * 100}%, 3.25rem)`,
    top: b.faixa * ALTURA_FAIXA + 6,
  });

  // Uma função de desenho (e não um componente dentro do componente, que remontaria a cada render).
  const trilho = (blocos: Bloco[], faixas: number) => (
    <div className="relative" style={{ height: faixas * ALTURA_FAIXA + 12 }}>
      {horas.map((h) => (
        <span key={h} className="absolute inset-y-0 w-px bg-[#eef3f5]" style={{ left: `${((h * 60 - de) / total) * 100}%` }} aria-hidden />
      ))}
      {blocos.map((b) => {
        const previa = b.aud.tipo === "previa";
        const rotulo = `${hora(b.aud.inicio)} · ${cliente(b.aud)}`;
        return (
          <button
            key={b.aud.id + b.papel}
            type="button"
            onClick={() => aoAbrir(b.aud)}
            title={`${rotulo} · ${b.papel === "titular" ? "titular" : b.papel === "backup" ? "backup" : "sem titular"}${b.conflito ? " · conflito de horário" : ""}`}
            className={cn(
              "absolute flex h-6 items-center gap-1 overflow-hidden rounded-md px-1.5 text-left text-xs font-medium leading-none transition-[filter,box-shadow] duration-150 hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
              b.papel === "sem_titular"
                ? "border border-dashed border-red-400 bg-red-50 text-red-800"
                : b.papel === "backup"
                  ? "border border-dashed border-[#347796]/70 bg-white text-[#285f7a]"
                  : b.conflito
                    ? "bg-red-600 text-white shadow-sm"
                    : previa
                      ? "border border-[#c9de7a] bg-[#e7f9a5] text-[#10293a]"
                      : "bg-[#347796] text-white shadow-sm"
            )}
            style={posicao(b)}
          >
            {b.conflito ? <TriangleAlert className="size-3 shrink-0" aria-hidden /> : null}
            <span className="shrink-0 tabular-nums">{hora(b.aud.inicio)}</span>
            <span className="truncate opacity-90">{cliente(b.aud)}</span>
          </button>
        );
      })}
    </div>
  );

  if (!comHora.length && !semHorario.length)
    return (
      <Vazio icone={CalendarDays} titulo="Nenhuma audiência neste dia">
        Com estes filtros, ninguém tem audiência neste dia.
      </Vazio>
    );

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[760px]">
        {/* Régua das horas */}
        <div className="grid grid-cols-[12rem_minmax(0,1fr)] border-b border-[#e6eef0] bg-[#f7fbfc]">
          <span className="px-4 py-2 text-xs font-medium text-muted-foreground">Pessoa</span>
          <div className="relative h-8">
            {horas.map((h, i) => (
              <span
                key={h}
                // A última hora encosta na borda: alinha pela direita para não cortar.
                className={cn("absolute top-1/2 -translate-y-1/2 text-xs tabular-nums text-muted-foreground", i === horas.length - 1 ? "-translate-x-full pr-1" : "-translate-x-1/2")}
                style={{ left: `${((h * 60 - de) / total) * 100}%` }}
              >
                {String(h).padStart(2, "0")}h
              </span>
            ))}
          </div>
        </div>
        {semTitular.blocos.length ? (
          <div className="grid grid-cols-[12rem_minmax(0,1fr)] border-b border-[#e6eef0] bg-red-50/40">
            <span className="flex items-center gap-2 px-4 py-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-red-400 text-xs font-semibold text-red-700" aria-hidden>
                ?
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-red-800">Sem titular</span>
                <span className="block text-xs text-muted-foreground">{semTitular.blocos.length} para definir</span>
              </span>
            </span>
            {trilho(semTitular.blocos, semTitular.faixas)}
          </div>
        ) : null}
        {comAudiencia.map(({ pessoa, blocos, faixas }) => {
          const titular = blocos.filter((b) => b.papel === "titular").length;
          const backup = blocos.length - titular;
          const conflitos = blocos.filter((b) => b.conflito).length;
          return (
            <div key={pessoa.id} className={cn("grid grid-cols-[12rem_minmax(0,1fr)] border-b border-[#e6eef0] last:border-b-0", pessoaAtiva === pessoa.id && "bg-[#47cdd0]/[0.07]")}>
              <button
                type="button"
                onClick={() => aoFiltrarPessoa(pessoa.id)}
                title={pessoaAtiva === pessoa.id ? "Mostrar todas as pessoas" : `Mostrar só as audiências de ${pessoa.nomeCurto}`}
                className="flex min-w-0 items-center gap-2 px-4 py-2 text-left transition-colors duration-150 hover:bg-[#f6fafb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#47cdd0]"
              >
                <Avatar pessoa={pessoa} className="size-7" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{pessoa.nomeCurto}</span>
                  <span className={cn("block truncate text-xs", conflitos ? "font-medium text-red-700" : "text-muted-foreground")}>
                    {conflitos ? `${conflitos} em conflito · ` : ""}
                    {titular} titular{backup ? ` · ${backup} backup` : ""}
                  </span>
                </span>
              </button>
              {trilho(blocos, faixas)}
            </div>
          );
        })}
        {livres.length ? (
          <div className="grid grid-cols-[12rem_minmax(0,1fr)] items-center border-t border-[#e6eef0] bg-[#f7fbfc]">
            <span className="px-4 py-2.5">
              <span className="block text-sm font-semibold text-emerald-800">Livres</span>
              <span className="block text-xs text-muted-foreground">sem audiência neste dia</span>
            </span>
            <div className="flex flex-wrap gap-1.5 py-2 pr-4">
              {livres.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => aoFiltrarPessoa(p.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#dce9eb] bg-white py-0.5 pl-0.5 pr-2.5 text-xs font-medium transition-colors duration-150 hover:bg-[#f1f7f8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
                  title={`${p.nomeCurto}: sem audiência neste dia`}
                >
                  <Avatar pessoa={p} className="size-6" />
                  {p.nomeCurto}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {semHorario.length ? (
          <p className="border-t border-[#e6eef0] px-4 py-2 text-xs text-muted-foreground">
            {semHorario.length === 1 ? "1 audiência sem horário" : `${semHorario.length} audiências sem horário`} (tarefa do VIOS só com o dia) fica fora do quadro:{" "}
            {semHorario.map((x) => cliente(x.aud)).join(", ")}.
          </p>
        ) : null}
      </div>
    </div>
  );
}
