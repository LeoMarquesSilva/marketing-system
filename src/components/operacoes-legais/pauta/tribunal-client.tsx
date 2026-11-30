"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bot,
  CalendarClock,
  CalendarX2,
  Check,
  CircleCheck,
  CircleSlash,
  ClipboardCheck,
  ClipboardList,
  History,
  Landmark,
  ListTodo,
  LoaderCircle,
  Minus,
  RefreshCw,
  Repeat,
  TriangleAlert,
  Users,
  VideoOff,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { estadoNoVios, hojeEmBrasilia, local, respostasDosConvites, somarDias, type Contexto } from "@/lib/audiencias/agenda";
import { DICA_MOTIVO, ORDEM_MOTIVO, ROTULO_MOTIVO, motivosDaConferencia, quemConferiu, ultimaAtualizacao, type MotivoCheck } from "@/lib/audiencias/check";
import { tribunalDoCnj } from "@/lib/audiencias/conferencia-vios";
import { ROTULO_MUDANCA, type Audiencia, type Papel } from "@/lib/audiencias/tipos";
import { cn } from "@/lib/utils";
import { descricaoDoTribunal } from "@/lib/vistagem/tribunais";
import { IconeTribunal } from "../vistagem/marcas";
import { IconeOpcao, Seletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Carregando, Painel, PainelTopo, Selo, Vazio, type TomSelo } from "../vistagem/ui";
import { AcessoPauta, CiDoVios, CnjNoTribunal, LinkDaSala, LogoCliente, ResumoDoFiltro, SeloOrigem, SeloTipo, TrocaDialog, cliente, diaCurto, hora, mensagemDeErro, pautaApi, quando, type DadosDaPauta } from "./comum";
import { ChipsDeFiltro } from "./chips-de-filtro";
import { BarraDesfazer, useConferencia } from "./conferencia";
import { DetalheAudiencia, type NavegacaoNaLista } from "./detalhe-audiencia";

/** Quantos dias à frente o Check olha. */
const DIAS = 45;
const SO_NO_VIOS_INICIAL = 15;

/**
 * As três filas, como "A vistar / Vistado" na Vistagem: "A conferir" é o local de trabalho de quem confere (abre
 * nela), "Conferidas" é o que já passou pela conferência (de alguém ou da rotina) e "Todas" é a pauta dos 45 dias.
 */
type Fila = "conferir" | "conferidas" | "todas";

/** Os chips de filtro abaixo das filas: os motivos da conferência, "Só no VIOS", "Online sem link" e quem conferiu. */
type Filtro = "" | MotivoCheck | "soNoVios" | "semLink" | "pessoas" | "automaticas";

const ICONE_MOTIVO: Record<MotivoCheck, LucideIcon> = {
  falta: CalendarX2,
  horario: CalendarClock,
  aberta: ListTodo,
  concluida: ClipboardCheck,
  cancelada: CircleSlash,
  mudou: Repeat,
};

const TOM_MOTIVO: Record<MotivoCheck, TomSelo> = {
  falta: "perigo",
  horario: "perigo",
  aberta: "perigo",
  concluida: "alerta",
  cancelada: "perigo",
  mudou: "alerta",
};

interface Item {
  aud: Audiencia;
  motivos: MotivoCheck[];
}

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Data e hora de uma tarefa do VIOS (à meia-noite é tarefa sem horário). */
function quandoNoVios(iso: string): string {
  const v = local(iso);
  return v.hora === "00:00" ? `${diaCurto(v.dia)} (sem horário)` : `${diaCurto(v.dia)} · ${v.hora}`;
}

/** "09/12/2027 às 13h45": com o ano, porque a diferença com o VIOS costuma ser justamente o ano. */
function dataNoTribunal(iso: string): string {
  const v = local(iso);
  return `${v.dia.slice(8, 10)}/${v.dia.slice(5, 7)}/${v.dia.slice(0, 4)} às ${v.hora.replace(":", "h")}`;
}

function semLink(a: Audiencia): boolean {
  return a.situacao === "designada" && a.modalidadeTribunal === "video" && !a.linkSala;
}

export function TribunalClient() {
  return (
    <AcessoPauta>
      <CheckConferencias />
    </AcessoPauta>
  );
}

function CheckConferencias() {
  const { profile } = useAuth();
  const [dados, setDados] = useState<DadosDaPauta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [fila, setFila] = useState<Fila>("conferir");
  const [filtro, setFiltro] = useState<Filtro>("");
  const [busca, setBusca] = useState("");
  const [tribunal, setTribunal] = useState("");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [aberta, setAberta] = useState<Audiencia | null>(null);
  const [troca, setTroca] = useState<{ aud: Audiencia; papel: Papel } | null>(null);
  const [todasSoNoVios, setTodasSoNoVios] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const hoje = hojeEmBrasilia();
      setDados(await pautaApi.get<DadosDaPauta>(`?de=${hoje}&ate=${somarDias(hoje, DIAS)}`));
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
  const contexto: Contexto = useMemo(
    () => ({ pessoas, todas: dados?.audiencias ?? [], duracoes: dados?.duracoes, respostas: respostasDosConvites(dados?.convites ?? [], dados?.audiencias ?? []) }),
    [pessoas, dados]
  );

  const termo = semAcento(busca.trim());
  // Busca e tribunal valem para as três filas e para os chips; a fila e o chip escolhem a lista.
  const daBusca: Item[] = useMemo(
    () =>
      (dados?.audiencias ?? [])
        .filter((a) => {
          if (a.situacao === "realizada") return false;
          if (tribunal && a.tribunal !== tribunal) return false;
          if (!termo) return true;
          return semAcento([a.cnj, cliente(a), a.parteContraria, a.orgao, a.viosTarefaCi, a.ciProcesso].filter(Boolean).join(" ")).includes(termo);
        })
        .map((aud) => ({ aud, motivos: motivosDaConferencia(aud) })),
    [dados, tribunal, termo]
  );

  const filas = useMemo(() => {
    const porData = (x: Item, y: Item) => x.aud.inicio.localeCompare(y.aud.inicio);
    return {
      conferir: daBusca.filter((x) => x.motivos.length).sort(porData),
      // As conferidas, da mais recente para a mais antiga (como o "Vistado").
      conferidas: daBusca
        .filter((x) => !x.motivos.length && x.aud.mudancaConferidaEm)
        .sort((x, y) => (y.aud.mudancaConferidaEm ?? "").localeCompare(x.aud.mudancaConferidaEm ?? "")),
      todas: daBusca.filter((x) => x.aud.situacao === "designada" || x.motivos.length).sort(porData),
    };
  }, [daBusca]);

  const vios = dados?.vios ?? null;
  const todasDoVios = vios?.soNoVios ?? [];
  const soNoVios = todasDoVios.filter((t) => {
    if (tribunal && tribunalDoCnj(t.cnj) !== tribunal) return false;
    if (!termo) return true;
    return semAcento([t.cnj, t.tarefa, t.tarefaCi, t.ciProcesso, ...t.responsaveis].filter(Boolean).join(" ")).includes(termo);
  });

  const universo = filas[fila];
  const lista = useMemo(() => {
    if (!filtro || filtro === "soNoVios") return universo;
    if (filtro === "semLink") return universo.filter((x) => semLink(x.aud));
    if (filtro === "pessoas" || filtro === "automaticas") return universo.filter((x) => quemConferiu(x.aud.mudancaConferidaPor)?.automatica === (filtro === "automaticas"));
    return universo.filter((x) => x.motivos.includes(filtro));
  }, [universo, filtro]);

  // Os chips da fila, com a contagem dela (os sem nenhuma ficam de fora).
  const chips = useMemo(() => {
    const saida: { valor: Exclude<Filtro, "">; rotulo: string; icone: LucideIcon; contagem: number; dica: string; grave?: boolean }[] = [];
    if (fila === "conferidas") {
      const pessoasN = universo.filter((x) => quemConferiu(x.aud.mudancaConferidaPor)?.automatica === false).length;
      const automaticasN = universo.filter((x) => quemConferiu(x.aud.mudancaConferidaPor)?.automatica).length;
      if (pessoasN || filtro === "pessoas") saida.push({ valor: "pessoas", rotulo: "Por alguém da equipe", icone: Users, contagem: pessoasN, dica: "Marcadas como conferidas no VIOS por alguém da equipe" });
      if (automaticasN || filtro === "automaticas") saida.push({ valor: "automaticas", rotulo: "Automáticas", icone: Bot, contagem: automaticasN, dica: "A rotina viu que o VIOS passou a bater (ou que a audiência foi redesignada) e tirou da fila sozinha" });
      return saida;
    }
    for (const m of ORDEM_MOTIVO) {
      const n = universo.filter((x) => x.motivos.includes(m)).length;
      if (n || filtro === m) saida.push({ valor: m, rotulo: ROTULO_MOTIVO[m], icone: ICONE_MOTIVO[m], contagem: n, dica: DICA_MOTIVO[m], grave: m === "falta" });
    }
    if (vios?.resumo && (soNoVios.length || filtro === "soNoVios"))
      saida.push({ valor: "soNoVios", rotulo: "Só no VIOS", icone: ClipboardList, contagem: soNoVios.length, dica: "Tarefas de audiência abertas no VIOS sem audiência no tribunal" });
    if (fila === "todas") {
      const n = universo.filter((x) => semLink(x.aud)).length;
      if (n || filtro === "semLink") saida.push({ valor: "semLink", rotulo: "Online sem link", icone: VideoOff, contagem: n, dica: "Audiências online ainda sem o link da sala" });
    }
    return saida;
  }, [fila, universo, vios, soNoVios.length, filtro]);

  // O alerta do topo: audiência designada no tribunal sem tarefa no VIOS (foi assim que se perdeu uma em 16/11/2026).
  const faltam = filas.conferir.filter((x) => x.motivos.includes("falta")).length;
  const leituras = dados?.leituras ?? [];
  const atualizadoEm = ultimaAtualizacao(leituras);
  const leiturasComErro = leituras.filter((l) => l.erro);

  // Tribunais das audiências e do "só no VIOS", com a contagem, para o filtro.
  const porTribunal = new Map<string, number>();
  for (const a of dados?.audiencias ?? []) if (a.tribunal && a.situacao !== "realizada") porTribunal.set(a.tribunal, (porTribunal.get(a.tribunal) ?? 0) + 1);
  for (const t of todasDoVios) {
    const sigla = tribunalDoCnj(t.cnj);
    if (sigla) porTribunal.set(sigla, (porTribunal.get(sigla) ?? 0) + 1);
  }

  const chipAtivo = chips.find((c) => c.valor === filtro);
  const filtrosAtivos = [chipAtivo?.rotulo ?? null, tribunal || null, busca.trim() ? `Busca: “${busca.trim()}”` : null].filter((f): f is string => Boolean(f));
  const soDoVios = filtro === "soNoVios";
  const mostrarSoNoVios = Boolean(vios?.resumo) && fila !== "conferidas" && (soDoVios || !filtro);
  const comMarcador = fila === "conferir" && !soDoVios;

  function escolherFila(f: Fila) {
    setFila(f);
    setFiltro("");
    setMarcadas(new Set());
  }

  function limparFiltros() {
    setFiltro("");
    setTribunal("");
    setBusca("");
  }

  const porId = useMemo(() => new Map((dados?.audiencias ?? []).map((a) => [a.id, a])), [dados]);

  function atualizar(aud: Audiencia) {
    setDados((d) => (d ? { ...d, audiencias: d.audiencias.map((a) => (a.id === aud.id ? aud : a)) } : d));
    setAberta((a) => (a?.id === aud.id ? aud : a));
  }

  const { conferindo, desfazer, fecharDesfazer, conferir: conferirIds, desfazerConferencia } = useConferencia({
    porId,
    setDados,
    setAberta,
    nome: profile?.name?.trim() || "Você",
    aoErro: setErro,
  });

  async function conferirMarcadas() {
    await conferirIds(marcadasVisiveis);
    setMarcadas(new Set());
  }

  // Setas do modal: a ordem da lista na tela.
  const idsDaLista = useMemo(() => lista.map((x) => x.aud.id), [lista]);
  const navegacao = useMemo<NavegacaoNaLista | null>(() => {
    if (!aberta) return null;
    const i = idsDaLista.indexOf(aberta.id);
    if (i < 0) return null;
    return { posicao: i + 1, total: idsDaLista.length, anterior: idsDaLista[i - 1] ?? null, proxima: idsDaLista[i + 1] ?? null };
  }, [aberta, idsDaLista]);
  const abrirPorId = (id: string) => setAberta(porId.get(id) ?? null);

  /** "Conferido no VIOS" de dentro do modal: na fila A conferir, ela sai da lista e o modal passa para a próxima. */
  async function conferirNoModal(aud: Audiencia) {
    const seguinte = navegacao?.proxima ?? navegacao?.anterior ?? null;
    await conferirIds([aud.id]);
    // Só esta sai das marcadas; as outras continuam marcadas.
    setMarcadas((m) => new Set([...m].filter((id) => id !== aud.id)));
    if (fila === "conferir") setAberta(seguinte ? porId.get(seguinte) ?? null : null);
  }

  const pendentesNaLista = comMarcador ? lista.map((x) => x.aud.id) : [];
  const todasMarcadas = pendentesNaLista.length > 0 && pendentesNaLista.every((id) => marcadas.has(id));
  const algumaMarcada = pendentesNaLista.some((id) => marcadas.has(id));
  const marcadasVisiveis = pendentesNaLista.filter((id) => marcadas.has(id));

  const colunas = comMarcador
    ? "lg:grid lg:grid-cols-[2rem_minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-4"
    : "lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-4";

  const tituloDaLista = fila === "conferir" ? "A conferir" : fila === "conferidas" ? "Conferidas" : `Todas (${DIAS} dias)`;
  const descricaoDaLista =
    fila === "conferir"
      ? "O que o tribunal mostra e o que está no VIOS, lado a lado. Corrija no VIOS e marque como conferida."
      : fila === "conferidas"
        ? "O que já passou pela conferência nos próximos 45 dias, da mais recente para a mais antiga."
        : "Todas as audiências designadas dos próximos 45 dias e as canceladas que ainda pedem conferência.";

  return (
    <div className={cn("space-y-4", ((comMarcador && algumaMarcada) || desfazer) && "pb-20")}>
      <BarraAba
        resumo={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-tour="pt-check-filas">
            <SegmentoFila
              valor={fila}
              onChange={escolherFila}
              opcoes={[
                { valor: "conferir", rotulo: "A conferir", contagem: dados ? filas.conferir.length : null, destaque: filas.conferir.length > 0 },
                { valor: "conferidas", rotulo: "Conferidas", contagem: dados ? filas.conferidas.length : null },
                { valor: "todas", rotulo: "Todas", contagem: dados ? filas.todas.length : null },
              ]}
            />
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title="Hora da leitura mais recente do tribunal (PJe e DJEN) e do VIOS">
              <History className="size-3.5 text-[#3e84a8]" aria-hidden />
              {atualizadoEm ? (
                <span>
                  Atualizado em <b className="font-medium tabular-nums text-foreground">{quando(atualizadoEm)}</b>
                </span>
              ) : dados ? (
                "Nenhuma leitura ainda"
              ) : (
                "Carregando…"
              )}
            </span>
            <Button variant="ghost" size="sm" onClick={() => void carregar()} disabled={carregando} title="Relê a pauta, o que mudou no tribunal e a última conferência com o VIOS">
              {carregando ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
              Atualizar
            </Button>
          </div>
        }
      >
        <Busca placeholder="Buscar cliente, processo, tarefa ou CI" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => (e.key === "Escape" ? setBusca("") : null)} aria-label="Buscar audiência ou tarefa" />
        <Seletor
          rotulo="Tribunal"
          className="sm:w-56"
          valor={tribunal}
          onChange={setTribunal}
          todos={{ rotulo: "Todos os tribunais", contagem: [...porTribunal.values()].reduce((soma, n) => soma + n, 0), icone: <IconeOpcao icone={Landmark} /> }}
          opcoes={[...porTribunal.entries()]
            .sort(([a], [b]) => a.localeCompare(b, "pt-BR", { numeric: true }))
            .map(([sigla, quantidade]) => ({ valor: sigla, rotulo: sigla, descricao: descricaoDoTribunal(sigla), contagem: quantidade, icone: <IconeTribunal sigla={sigla} /> }))}
        />
      </BarraAba>

      {faltam > 0 && fila !== "conferidas" && filtro !== "falta" ? (
        <Aviso
          tom="erro"
          titulo={faltam === 1 ? "1 audiência está no tribunal e não tem tarefa no VIOS" : `${faltam} audiências estão no tribunal e não têm tarefa no VIOS`}
          acao={
            <Button
              size="sm"
              variant="outline"
              className="shrink-0 border-red-300 bg-white text-red-800 hover:bg-red-50"
              onClick={() => {
                setFila("conferir");
                setFiltro("falta");
                setMarcadas(new Set());
              }}
            >
              Ver só essas
            </Button>
          }
        >
          Sem a tarefa, a audiência não aparece na agenda de ninguém no VIOS. Confira essas primeiro.
        </Aviso>
      ) : null}
      {leiturasComErro.length ? (
        <Aviso tom="alerta" titulo={leiturasComErro.length === 1 ? "Uma leitura falhou" : `${leiturasComErro.length} leituras falharam`}>
          {leiturasComErro
            .map((l) => `${l.fonte === "pje" ? `PJe ${l.tribunal ?? ""}`.trim() : l.fonte === "djen" ? "DJEN" : "VIOS"} em ${quando(l.iniciadaEm)}: ${l.erro}`)
            .join("\n")}
        </Aviso>
      ) : null}
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      {vios?.erro ? <Aviso tom="erro">A última conferência com o VIOS falhou: {vios.erro}</Aviso> : null}
      {vios?.resumo?.avisos?.length ? <Aviso tom="alerta">A conferência com o VIOS usou só uma fonte: {vios.resumo.avisos.join(" · ")}</Aviso> : null}

      {chips.length ? (
        <div data-tour="pt-check-motivos">
          <ChipsDeFiltro valor={filtro} onChange={(v) => { setFiltro(v); setMarcadas(new Set()); }} chips={chips} total={universo.length} />
        </div>
      ) : null}

      {carregando && !dados ? <Carregando rotulo="Carregando a conferência" /> : null}
      {dados ? (
        <ResumoDoFiltro
          mostrando={soDoVios ? soNoVios.length : lista.length}
          de={soDoVios ? todasDoVios.length : filas[fila].length}
          unidade={soDoVios ? "tarefas só no VIOS" : fila === "conferir" ? "audiências a conferir" : fila === "conferidas" ? "conferidas" : `audiências dos ${DIAS} dias`}
          filtros={filtrosAtivos}
          aoLimpar={limparFiltros}
        />
      ) : null}

      {dados && !soDoVios ? (
        <Painel data-tour="pt-check-lista">
          <PainelTopo titulo={`${tituloDaLista} · ${lista.length}`} descricao={descricaoDaLista} />
          {!lista.length ? (
            <Vazio icone={CircleCheck} titulo={fila === "conferir" ? "Nada a conferir" : fila === "conferidas" ? "Nada conferido ainda" : "Nenhuma audiência"}>
              {filtrosAtivos.length ? (
                <Button variant="outline" size="sm" className="mt-1" onClick={limparFiltros}>
                  Limpar filtros
                </Button>
              ) : fila === "conferir" ? (
                "Tudo o que o tribunal mostra bate com o VIOS nos próximos 45 dias."
              ) : fila === "conferidas" ? (
                "Quando alguém marcar uma audiência como conferida no VIOS, ela aparece aqui."
              ) : (
                "Nenhuma audiência lida nos próximos 45 dias."
              )}
            </Vazio>
          ) : (
            <>
              <div className={cn("hidden border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-xs font-medium text-muted-foreground", colunas)}>
                {comMarcador ? (
                  <Marcador
                    marcado={todasMarcadas}
                    parcial={algumaMarcada && !todasMarcadas}
                    rotulo={todasMarcadas ? "Desmarcar todas" : "Marcar todas da lista"}
                    aoMudar={(v) => setMarcadas(v ? new Set(pendentesNaLista) : new Set())}
                  />
                ) : null}
                <span>Audiência</span>
                <span>No tribunal</span>
                <span>No VIOS</span>
                <span>Link da sala</span>
                <span>Situação</span>
              </div>
              <ul>
                {lista.map(({ aud: a, motivos }) => (
                  <li key={a.id} className="border-b border-[#e6eef0] last:border-b-0">
                    {/* Linha clicável (e não <button>) porque leva links do tribunal e do VIOS dentro. */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setAberta(a)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                        e.preventDefault();
                        setAberta(a);
                      }}
                      className={cn(
                        "relative w-full cursor-pointer space-y-2 px-4 py-3 text-left transition-colors duration-150 hover:bg-[#f6fafb] focus-visible:bg-[#f6fafb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#47cdd0] lg:space-y-0",
                        colunas,
                        marcadas.has(a.id) && "bg-[#47cdd0]/10 hover:bg-[#47cdd0]/15"
                      )}
                    >
                      {comMarcador ? (
                        <Marcador
                          marcado={marcadas.has(a.id)}
                          rotulo={`Marcar ${cliente(a)} para conferir`}
                          aoMudar={(v) => setMarcadas((m) => (v ? new Set([...m, a.id]) : new Set([...m].filter((x) => x !== a.id))))}
                        />
                      ) : null}
                      <CelulaAudiencia aud={a} />
                      <CelulaTribunal aud={a} motivos={motivos} />
                      <CelulaVios aud={a} motivos={motivos} />
                      <span className="block min-w-0">
                        <span className="text-xs text-muted-foreground lg:hidden">Link da sala: </span>
                        <LinkDaSala aud={a} />
                      </span>
                      <CelulaSituacao aud={a} motivos={motivos} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Painel>
      ) : null}

      {mostrarSoNoVios ? (
        <Painel>
          <PainelTopo
            titulo={`Só no VIOS · ${soNoVios.length}`}
            descricao="Tarefas de audiência abertas no VIOS, de hoje em diante e dos tribunais que o robô lê, sem audiência correspondente no tribunal. Pode ser processo fora da pauta do certificado ou tarefa que ficou para trás no VIOS."
          />
          {!soNoVios.length ? (
            <Vazio icone={CircleCheck} titulo="Nada só no VIOS">
              {tribunal || termo ? "Nada com estes filtros." : "Toda tarefa de audiência aberta no VIOS tem a sua audiência no tribunal."}
            </Vazio>
          ) : (
            <>
              <div className="hidden border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-xs font-medium text-muted-foreground lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.6fr)_8rem] lg:items-center lg:gap-4">
                <span>Tarefa no VIOS</span>
                <span>No VIOS</span>
                <span>Responsáveis</span>
                <span>CI da tarefa</span>
              </div>
              <ul>
                {(todasSoNoVios || soDoVios ? soNoVios : soNoVios.slice(0, SO_NO_VIOS_INICIAL)).map((t) => (
                  <li key={t.tarefaCi} className="space-y-1 border-b border-[#e6eef0] px-4 py-3 last:border-b-0 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.6fr)_8rem] lg:items-center lg:gap-4 lg:space-y-0">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{t.tarefa}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        <CnjNoTribunal cnj={t.cnj} tribunal={tribunalDoCnj(t.cnj)} />
                        {t.ciProcesso ? (
                          <>
                            {" · processo "}
                            <CiDoVios ci={t.ciProcesso} tipo="processo" />
                          </>
                        ) : null}
                      </span>
                    </span>
                    <span className="block">
                      <span className="block text-sm font-medium tabular-nums">{quandoNoVios(t.inicio)}</span>
                      {t.noTribunal?.length ? (
                        <span className="mt-0.5 flex items-start gap-1 text-xs font-medium text-amber-800">
                          <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
                          No tribunal: {t.noTribunal.map(dataNoTribunal).join(" · ")}
                        </span>
                      ) : null}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{t.responsaveis.join(", ") || "—"}</span>
                    <span className="block text-xs">
                      <CiDoVios ci={t.tarefaCi} />
                    </span>
                  </li>
                ))}
              </ul>
              {soNoVios.length > SO_NO_VIOS_INICIAL && !soDoVios ? (
                <div className="border-t border-[#e6eef0] px-4 py-2">
                  <Button size="xs" variant="ghost" onClick={() => setTodasSoNoVios((v) => !v)}>
                    {todasSoNoVios ? "Mostrar menos" : `Mostrar todas (${soNoVios.length})`}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </Painel>
      ) : null}

      <DetalheAudiencia
        aud={aberta}
        dados={dados}
        contexto={contexto}
        aoFechar={() => setAberta(null)}
        aoAtualizar={atualizar}
        aoTrocar={(aud, papel) => setTroca({ aud, papel })}
        navegacao={navegacao}
        aoNavegar={abrirPorId}
        aoConferir={conferirNoModal}
      />
      {dados ? <TrocaDialog aud={troca?.aud ?? null} papel={troca?.papel ?? "titular"} dados={dados} aberto={Boolean(troca)} aoFechar={() => setTroca(null)} aoTrocar={atualizar} /> : null}

      {/* Rodapé flutuante: a ação das marcadas (fica à vista ao rolar a fila) e o "Desfazer" depois de conferir. */}
      {(comMarcador && algumaMarcada) || desfazer ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex flex-col items-center gap-2 px-4">
          {desfazer ? <BarraDesfazer desfazer={desfazer} aoDesfazer={() => void desfazerConferencia()} aoFechar={fecharDesfazer} /> : null}
          {comMarcador && algumaMarcada ? (
            <div role="region" aria-label="Audiências marcadas" className="pointer-events-auto flex max-w-full items-center gap-2 rounded-lg border border-[#dce9eb] bg-white py-2 pl-4 pr-2 text-sm shadow-lg">
              <span className="font-medium tabular-nums">{marcadasVisiveis.length === 1 ? "1 marcada" : `${marcadasVisiveis.length} marcadas`}</span>
              <Button size="sm" variant="ghost" onClick={() => setMarcadas(new Set())}>
                <X />
                Desmarcar
              </Button>
              <Button size="sm" onClick={() => void conferirMarcadas().catch(() => undefined)} disabled={conferindo}>
                {conferindo ? <LoaderCircle className="animate-spin" /> : <CircleCheck />}
                Conferido no VIOS
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ peças */

/** "A conferir · Conferidas · Todas", no desenho do "A vistar / Vistado" da Vistagem, com a contagem de cada fila. */
function SegmentoFila({
  valor,
  opcoes,
  onChange,
}: {
  valor: Fila;
  opcoes: { valor: Fila; rotulo: string; contagem: number | null; destaque?: boolean }[];
  onChange: (valor: Fila) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Fila da conferência" className="inline-flex shrink-0 rounded-md border border-input bg-white p-0.5">
      {opcoes.map((o) => {
        const ativo = valor === o.valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={ativo}
            onClick={() => onChange(o.valor)}
            className={cn(
              "inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-[5px] px-3 text-sm transition-colors duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50",
              ativo ? "bg-[#347796] font-medium text-white" : "text-muted-foreground hover:bg-[#47cdd0]/10 hover:text-foreground"
            )}
          >
            {o.rotulo}
            {o.contagem !== null ? (
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs font-semibold tabular-nums",
                  ativo ? "bg-white/20 text-white" : o.destaque ? "bg-red-50 text-red-700" : "bg-[#eef3f5] text-foreground/70"
                )}
              >
                {o.contagem}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Caixa de marcar da fila (sem o checkbox do navegador), com área de clique maior que o quadradinho. */
function Marcador({ marcado, parcial = false, rotulo, aoMudar }: { marcado: boolean; parcial?: boolean; rotulo: string; aoMudar: (marcado: boolean) => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={parcial ? "mixed" : marcado}
      aria-label={rotulo}
      title={rotulo}
      onClick={(e) => {
        e.stopPropagation();
        aoMudar(!(marcado || parcial));
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="group -m-1.5 grid size-8 shrink-0 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
    >
      <span
        className={cn(
          "grid size-[18px] place-items-center rounded-[5px] border transition-colors duration-150",
          marcado || parcial ? "border-[#347796] bg-[#347796] text-white" : "border-[#b9cdd3] bg-white group-hover:border-[#347796]"
        )}
        aria-hidden
      >
        {marcado ? <Check className="size-3" strokeWidth={3} /> : parcial ? <Minus className="size-3" strokeWidth={3} /> : null}
      </span>
    </button>
  );
}

function CelulaAudiencia({ aud }: { aud: Audiencia }) {
  return (
    <span className="flex min-w-0 items-start gap-2.5">
      <LogoCliente aud={aud} tamanho="md" className={cn("mt-0.5", aud.situacao === "cancelada" && "opacity-60")} />
      <span className="block min-w-0">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("truncate text-sm font-semibold", aud.situacao === "cancelada" && "text-muted-foreground")}>{cliente(aud)}</span>
          <SeloTipo aud={aud} />
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          <CnjNoTribunal cnj={aud.cnj} tribunal={aud.tribunal} />
        </span>
        {aud.parteContraria ? (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground" title={`Parte contrária: ${aud.parteContraria}`}>
            × {aud.parteContraria}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** O que o tribunal mostra agora: dia e hora (ou cancelada), a vara e o que mudou desde a leitura anterior. */
function CelulaTribunal({ aud, motivos }: { aud: Audiencia; motivos: MotivoCheck[] }) {
  const cancelada = aud.situacao === "cancelada";
  const diverge = motivos.includes("horario");
  const mudancas = !cancelada && !aud.mudancaConferidaEm ? aud.mudancas : [];
  return (
    <span className="block min-w-0 text-sm">
      <span className="text-xs text-muted-foreground lg:hidden">No tribunal: </span>
      {cancelada ? (
        <span className="inline-flex items-center gap-1 font-medium text-red-700">
          <CircleSlash className="size-3.5" aria-hidden />
          Cancelada
        </span>
      ) : (
        <span className={cn("font-medium tabular-nums", diverge && "text-red-700")}>
          {diaCurto(local(aud.inicio).dia)} · {hora(aud.inicio)}
        </span>
      )}
      <span className="block truncate text-xs text-muted-foreground">{aud.orgao ?? "—"}</span>
      {mudancas.length ? (
        <span className="mt-0.5 flex items-center gap-1 text-xs font-medium text-amber-800">
          <Repeat className="size-3 shrink-0" aria-hidden />
          {mudancas.map((m) => ROTULO_MUDANCA[m]).join(", ")}
        </span>
      ) : null}
    </span>
  );
}

/** Como está no VIOS: a tarefa (com link), o dia dela e a situação; a falta e a diferença em vermelho. */
function CelulaVios({ aud, motivos }: { aud: Audiencia; motivos: MotivoCheck[] }) {
  const estado = estadoNoVios(aud);
  const rotulo = <span className="text-xs text-muted-foreground lg:hidden">No VIOS: </span>;
  if (!aud.viosConferidoEm && !aud.viosInicio)
    return (
      <span className="block text-xs text-muted-foreground">
        {rotulo}
        Ainda não conferida com o VIOS
      </span>
    );
  if (motivos.includes("falta") || (estado === "falta" && !aud.viosTarefaCi))
    return (
      <span className="block text-sm">
        {rotulo}
        <span className={cn("inline-flex items-center gap-1 font-medium", motivos.includes("falta") ? "text-red-700" : "text-muted-foreground")}>
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
          {aud.viosTarefaCi && aud.viosSituacao === "cancelada" ? "Tarefa cancelada" : "Sem tarefa de audiência"}
        </span>
        {aud.viosTarefaCi ? (
          <span className="block text-xs text-muted-foreground">
            Tarefa <CiDoVios ci={aud.viosTarefaCi} />
          </span>
        ) : null}
      </span>
    );
  if (!aud.viosTarefaCi && !aud.viosInicio)
    return (
      <span className="block text-xs text-muted-foreground">
        {rotulo}
        {aud.situacao === "cancelada" ? "Nenhuma tarefa aberta" : "Nenhuma tarefa de audiência"}
      </span>
    );
  const situacao = aud.viosSituacao === "concluida" ? "concluída" : aud.viosSituacao ?? "";
  const situacaoRuim = motivos.includes("aberta") || motivos.includes("concluida");
  return (
    <span className="block min-w-0 text-sm">
      {rotulo}
      {aud.viosInicio ? <span className={cn("font-medium tabular-nums", motivos.includes("horario") && "text-red-700")}>{quandoNoVios(aud.viosInicio)}</span> : null}
      <span className="block text-xs text-muted-foreground">
        {aud.viosTarefaCi ? (
          <>
            Tarefa <CiDoVios ci={aud.viosTarefaCi} />
            {situacao ? " · " : null}
          </>
        ) : null}
        {situacao ? <span className={cn(situacaoRuim && "font-medium text-red-700")}>{situacao}</span> : null}
      </span>
    </span>
  );
}

/** A situação da audiência na conferência: os motivos (com ícone), ou conferida e por quem, ou confere com o VIOS. */
function CelulaSituacao({ aud, motivos }: { aud: Audiencia; motivos: MotivoCheck[] }) {
  let principal: ReactNode;
  if (motivos.length) {
    principal = motivos.map((m) => (
      <Selo key={m} tom={TOM_MOTIVO[m]} icone={m === "falta" ? TriangleAlert : ICONE_MOTIVO[m]} titulo={DICA_MOTIVO[m]}>
        {ROTULO_MOTIVO[m]}
      </Selo>
    ));
  } else if (aud.mudancaConferidaEm) {
    const quem = quemConferiu(aud.mudancaConferidaPor);
    principal = (
      <span className="block">
        <Selo tom="sucesso" icone={CircleCheck}>
          Conferida
        </Selo>
        <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          {quem?.automatica ? <Bot className="size-3 shrink-0" aria-hidden /> : null}
          <span className="truncate" title={quem ? (quem.automatica ? `Automática: ${quem.texto}` : quem.texto) : undefined}>
            {quem ? (quem.automatica ? `Automática · ${quem.texto}` : quem.texto.split(" ").slice(0, 2).join(" ")) : "—"} · {quando(aud.mudancaConferidaEm)}
          </span>
        </span>
      </span>
    );
  } else if (estadoNoVios(aud) === "confere") {
    principal = (
      <Selo tom="sucesso" icone={CircleCheck}>
        Confere com o VIOS
      </Selo>
    );
  } else {
    principal = (
      <Selo tom="neutro" icone={History} titulo="A conferência automática com o VIOS ainda não passou por esta audiência">
        Ainda sem conferência
      </Selo>
    );
  }
  return (
    <span className="flex min-w-0 flex-wrap items-start gap-1">
      {principal}
      <SeloOrigem aud={aud} />
    </span>
  );
}
