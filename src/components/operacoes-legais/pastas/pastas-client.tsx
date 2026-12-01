"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Ban,
  Bot,
  CircleCheck,
  ClipboardCheck,
  Clock,
  FolderOpen,
  Hand,
  Inbox,
  Layers,
  LoaderCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  UserRound,
  UserRoundX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { chavePessoa, ciDoLink } from "@/lib/pastas/regras";
import type { DadosDaLista } from "@/lib/pastas/solicitacoes-server";
import { ROTULO_TIPO, TIPOS, type EstadoDaCentral, type ListasDoFormulario, type Solicitacao, type TipoSolicitacao } from "@/lib/pastas/tipos";
import { cn } from "@/lib/utils";
import { IconeOpcao, Seletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Carregando, Indicador, Indicadores, Painel, PainelTopo, Selo, Vazio, linhaLista } from "../vistagem/ui";
import { AcessoPastas, SeloStatus, SeloTipo, dataCurta, diasDesde, foiCorrigido, idade, mensagemDeErro, pastasApi, primeiroNome, quando, semAcento } from "./comum";
import { DetalhePedido } from "./detalhe";

export type VisaoPastas = "fila" | "conferencia" | "solicitacoes";

interface Cartao {
  id: string;
  rotulo: string;
  icone: LucideIcon;
  dica: string;
  filtro: (s: Solicitacao, eu: string) => boolean;
  /** Número em vermelho/âmbar quando há algo (o que pede ação). */
  tom?: "perigo" | "alerta";
}

const PARADO_DIAS = 3;
const comigo = (s: Solicitacao, eu: string) => Boolean(s.assumidoPor) && chavePessoa(s.assumidoPor) === eu;

const CARTOES: Record<VisaoPastas, Cartao[]> = {
  fila: [
    { id: "pendentes", rotulo: "Pendentes", icone: Inbox, dica: "Todos os pedidos na fila do cadastro", filtro: (s) => s.status === "pendente" },
    { id: "semDono", rotulo: "Sem dono", icone: UserRoundX, dica: "Pedidos que ninguém assumiu", filtro: (s) => s.status === "pendente" && !s.assumidoPor, tom: "alerta" },
    { id: "comigo", rotulo: "Comigo", icone: UserRound, dica: "Pedidos que eu assumi", filtro: (s, eu) => s.status === "pendente" && comigo(s, eu) },
    { id: "corrigidos", rotulo: "Corrigidos pelo jurídico", icone: RotateCcw, dica: "Voltaram corrigidos depois de uma devolução", filtro: (s) => foiCorrigido(s), tom: "alerta" },
    {
      id: "parados",
      rotulo: `Há ${PARADO_DIAS} dias ou mais`,
      icone: Clock,
      dica: `Pendentes pedidos há ${PARADO_DIAS} dias ou mais`,
      filtro: (s) => s.status === "pendente" && diasDesde(s.criadoEm) >= PARADO_DIAS,
      tom: "perigo",
    },
    { id: "comJuridico", rotulo: "Com o jurídico", icone: Share2, dica: "Devolvidos ao jurídico para corrigir", filtro: (s) => s.status === "corrigir" },
    { id: "robo", rotulo: "Com o robô", icone: Bot, dica: "O robô está abrindo a pasta e lançando as tarefas", filtro: (s) => s.status === "robo" },
  ],
  conferencia: [
    { id: "conferir", rotulo: "A conferir", icone: ClipboardCheck, dica: "O cadastro abriu no VIOS: falta conferir", filtro: (s) => s.status === "conferir", tom: "alerta" },
    { id: "cumpridos", rotulo: "Cumpridos (30 dias)", icone: CircleCheck, dica: "Conferidos nos últimos 30 dias", filtro: (s) => s.status === "cumprido" },
    { id: "cancelados", rotulo: "Cancelados (30 dias)", icone: Ban, dica: "Cancelados nos últimos 30 dias", filtro: (s) => s.status === "cancelado" },
  ],
  solicitacoes: [
    { id: "todos", rotulo: "Todos", icone: Layers, dica: "Todos os pedidos da lista", filtro: () => true },
    { id: "andamento", rotulo: "Em andamento", icone: FolderOpen, dica: "Com o robô, na fila do cadastro ou na conferência", filtro: (s) => s.status === "pendente" || s.status === "robo" || s.status === "conferir" },
    { id: "corrigir", rotulo: "Para corrigir", icone: RotateCcw, dica: "O cadastro devolveu: falta corrigir e reenviar", filtro: (s) => s.status === "corrigir", tom: "perigo" },
    { id: "cumpridos", rotulo: "Cumpridos", icone: CircleCheck, dica: "Pastas abertas e conferidas", filtro: (s) => s.status === "cumprido" },
    { id: "cancelados", rotulo: "Cancelados", icone: Ban, dica: "Pedidos cancelados", filtro: (s) => s.status === "cancelado" },
  ],
};

const DESCRICAO_VISAO: Record<VisaoPastas, string> = {
  fila: "O mais antigo primeiro. Assuma, abra no VIOS e cole o link; ou devolva ao jurídico com o motivo.",
  conferencia: "O que o cadastro abriu no VIOS. Confira a pasta e as tarefas e marque Cumprido, ou volte para quem fez.",
  solicitacoes: "Os pedidos de abertura de pasta e de serviço, com o andamento de cada um.",
};

/** Fila: o mais antigo primeiro. Conferência: o feito há mais tempo primeiro. Encerrados e Solicitações: o mais novo primeiro. */
function ordenar(lista: Solicitacao[], visao: VisaoPastas): Solicitacao[] {
  const aberto = (s: Solicitacao) => s.status === "pendente" || s.status === "robo" || s.status === "conferir";
  return [...lista].sort((a, b) => {
    if (visao !== "solicitacoes" && aberto(a) && aberto(b)) {
      const chave = (s: Solicitacao) => (s.status === "conferir" ? s.feitoEm ?? s.atualizadoEm : s.criadoEm);
      return chave(a).localeCompare(chave(b));
    }
    return (visao === "solicitacoes" ? b.criadoEm.localeCompare(a.criadoEm) : b.atualizadoEm.localeCompare(a.atualizadoEm));
  });
}

const COLUNAS = "lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_12rem] lg:items-center lg:gap-4";

export function PastasClient({ visao }: { visao: VisaoPastas }) {
  return (
    <AcessoPastas>
      <Pastas visao={visao} />
    </AcessoPastas>
  );
}

function Pastas({ visao }: { visao: VisaoPastas }) {
  const [dados, setDados] = useState<DadosDaLista | null>(null);
  const [listas, setListas] = useState<ListasDoFormulario | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [lendo, setLendo] = useState(false);
  const [cartao, setCartao] = useState(CARTOES[visao][0]!.id);
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("");
  const [area, setArea] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const router = useRouter();
  /** Mandar os pedidos novos ao robô sozinho (chave dos administradores). */
  const [robo, setRobo] = useState<boolean | null>(null);
  const [assumindo, setAssumindo] = useState<string | null>(null);

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    setErro(null);
    try {
      setDados(await pastasApi.get<DadosDaLista>());
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
    pastasApi
      .get<{ ligado: boolean }>("/robo")
      .then((r) => setRobo(r.ligado))
      .catch(() => setRobo(null));
    // Volta do pedido novo (ou link): abre o pedido.
    const pedido = new URLSearchParams(window.location.search).get("aberto");
    if (pedido) setAberto(pedido);
    pastasApi
      .get<ListasDoFormulario>("/listas")
      .then(setListas)
      .catch(() => setListas({ tiposDeAcao: [], clientes: [], departamentos: [], areas: [], pessoas: [], inconsistencias: [], daCentral: false }));
  }, [carregar]);

  const eu = chavePessoa(dados?.ator.nome);
  const trata = dados?.ator.trata ?? false;
  const cartoes = CARTOES[visao];
  const cartaoAtual = cartoes.find((c) => c.id === cartao) ?? cartoes[0]!;

  const termo = semAcento(busca.trim());
  const daBusca = useMemo(
    () =>
      (dados?.solicitacoes ?? []).filter((s) => {
        if (tipo && s.tipo !== tipo) return false;
        if (area && s.area !== area) return false;
        if (!termo) return true;
        return semAcento([s.processo, s.cliente, s.descricao, s.solicitante, s.assumidoPor, s.sharepointId, s.tipoAcao, s.enviar.responsavel].filter(Boolean).join(" ")).includes(termo);
      }),
    [dados, tipo, area, termo]
  );
  const lista = useMemo(() => ordenar(daBusca.filter((s) => cartaoAtual.filtro(s, eu)), visao), [daBusca, cartaoAtual, eu, visao]);
  const contagens = useMemo(() => Object.fromEntries(cartoes.map((c) => [c.id, daBusca.filter((s) => c.filtro(s, eu)).length])), [cartoes, daBusca, eu]);

  const areas = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const s of dados?.solicitacoes ?? []) if (s.area) mapa.set(s.area, (mapa.get(s.area) ?? 0) + 1);
    return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [dados]);

  async function lerCentral() {
    setLendo(true);
    setErro(null);
    try {
      const r = await pastasApi.post<{ leitura: { novos: number; atualizados: number; erro: string | null }; central: EstadoDaCentral }>("/central");
      if (r.leitura.erro) setErro(`A leitura da Central falhou: ${r.leitura.erro}`);
      else setAviso(r.leitura.novos || r.leitura.atualizados ? `Central lida: ${r.leitura.novos} pedido(s) novo(s), ${r.leitura.atualizados} atualizado(s).` : "Central lida: nada novo.");
      await carregar(true);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setLendo(false);
    }
  }

  async function mudarRobo(ligado: boolean) {
    const texto = ligado
      ? "Ligar o envio automático? Cada pedido novo vai sozinho ao robô: abre a pasta no VIOS (se ainda não existe) e lança as tarefas."
      : "Desligar o envio automático? Os pedidos novos ficam na fila do cadastro (o botão Mandar ao robô continua funcionando).";
    if (!window.confirm(texto)) return;
    try {
      setRobo((await pastasApi.patch<{ ligado: boolean }>("/robo", { ligado })).ligado);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }

  async function assumir(s: Solicitacao) {
    setAssumindo(s.id);
    setErro(null);
    try {
      await pastasApi.patch(`/${s.id}`, { acao: "assumir" });
      await carregar(true);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setAssumindo(null);
    }
  }

  const central = dados?.central ?? null;
  const filtros = [tipo ? ROTULO_TIPO[tipo as TipoSolicitacao] : null, area || null, busca.trim() ? `Busca: “${busca.trim()}”` : null].filter((f): f is string => Boolean(f));
  const titulo = visao === "solicitacoes" ? (trata ? "Todas as solicitações" : "Minhas solicitações") : cartaoAtual.rotulo;

  return (
    <div className="space-y-4">
      <BarraAba
        resumo={
          trata && central ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => void lerCentral()} disabled={lendo} title="Lê agora a lista do SharePoint (Power Apps e fluxos) e grava o que estiver esperando">
                {lendo ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
                Atualizar
              </Button>
              <Selo tom={central.erro ? "perigo" : "neutro"} titulo={central.erro ?? "A lista do SharePoint é lida ao abrir a tela (no máximo a cada 3 minutos) e no Atualizar."}>
                Central lida {central.lidaEm ? quando(central.lidaEm) : "ainda não"}
              </Selo>
              {robo !== null ? (
                dados?.ator.admin ? (
                  <Button variant="ghost" size="xs" onClick={() => void mudarRobo(!robo)} title="Mandar os pedidos novos ao robô sozinho (só administradores)">
                    <Bot />
                    Envio ao robô: {robo ? "automático" : "desligado"}
                  </Button>
                ) : (
                  <Selo tom={robo ? "sucesso" : "neutro"} icone={Bot}>
                    Envio ao robô {robo ? "automático" : "desligado"}
                  </Selo>
                )
              ) : null}
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">{DESCRICAO_VISAO[visao]}</span>
          )
        }
      >
        <Busca placeholder="Buscar processo, cliente, pessoa ou nº" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => (e.key === "Escape" ? setBusca("") : null)} aria-label="Buscar pedido" />
        <Seletor
          rotulo="Tipo"
          className="sm:w-56"
          valor={tipo}
          onChange={setTipo}
          todos={{ rotulo: "Todos os tipos", icone: <IconeOpcao icone={Layers} /> }}
          opcoes={TIPOS.map((t) => ({ valor: t, rotulo: ROTULO_TIPO[t] }))}
        />
        {areas.length > 1 ? (
          <Seletor
            rotulo="Área"
            className="sm:w-52"
            valor={area}
            onChange={setArea}
            todos={{ rotulo: "Todas as áreas", icone: <IconeOpcao icone={Layers} /> }}
            opcoes={areas.map(([valor, n]) => ({ valor, rotulo: valor, contagem: n }))}
          />
        ) : null}
        <Button onClick={() => router.push("/operacoes-legais/pastas/solicitacoes/novo")}>
          <Plus />
          Novo pedido
        </Button>
      </BarraAba>

      <Indicadores className={cn("sm:grid-cols-2", cartoes.length > 4 ? "lg:grid-cols-3 xl:grid-cols-6" : cartoes.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-5")}>
        {cartoes.map((c) => {
          const n = contagens[c.id] ?? 0;
          return (
            <Indicador
              key={c.id}
              icone={c.icone}
              rotulo={c.rotulo}
              valor={dados ? n : "—"}
              tom={n && c.tom ? c.tom : "neutro"}
              ativo={cartaoAtual.id === c.id}
              onClick={() => setCartao(c.id)}
              dica={c.dica}
            />
          );
        })}
      </Indicadores>

      {aviso ? (
        <Aviso tom="sucesso" acao={<Button variant="ghost" size="xs" onClick={() => setAviso(null)}>Fechar</Button>}>
          {aviso}
        </Aviso>
      ) : null}
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      {central?.erro && trata ? <Aviso tom="alerta" titulo="A última leitura da Central do SharePoint falhou">{central.erro}</Aviso> : null}
      {filtros.length ? (
        <p className="text-xs text-muted-foreground">
          Mostrando {lista.length} com {filtros.join(" · ")}.{" "}
          <button type="button" className="font-medium text-[#347796] hover:underline" onClick={() => (setTipo(""), setArea(""), setBusca(""))}>
            Limpar filtros
          </button>
        </p>
      ) : null}

      {carregando && !dados ? <Carregando rotulo="Carregando os pedidos" /> : null}
      {dados ? (
        <Painel>
          <PainelTopo titulo={`${titulo} (${lista.length})`} descricao={trata ? DESCRICAO_VISAO[visao] : undefined} />
          {!lista.length ? (
            <Vazio icone={CircleCheck} titulo={filtros.length ? "Nada com estes filtros" : "Nenhum pedido aqui"}>
              {visao === "solicitacoes" && !trata ? "Para pedir a abertura de uma pasta ou de um serviço, clique em Novo pedido." : null}
            </Vazio>
          ) : (
            <>
              <div className={cn("hidden border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-xs font-medium text-muted-foreground", COLUNAS)}>
                <span>Pedido</span>
                <span>Descrição</span>
                <span>Pedido por</span>
                <span>Enviar</span>
                <span>Situação</span>
              </div>
              <ul>
                {lista.map((s) => {
                  const ci = ciDoLink(s.linkVios);
                  const parado = s.status === "pendente" && diasDesde(s.criadoEm) >= PARADO_DIAS;
                  return (
                    <li key={s.id} className="border-b border-[#e6eef0] last:border-b-0">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setAberto(s.id)}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " " ? (e.preventDefault(), setAberto(s.id)) : null)}
                        className={cn("cursor-pointer space-y-2 lg:space-y-0", linhaLista(aberto === s.id), COLUNAS)}
                      >
                        <span className="block min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <SeloTipo tipo={s.tipo} />
                            {s.demandaRisco ? <Selo tom="perigo">Risco</Selo> : null}
                          </span>
                          <span className="mt-1 block truncate font-mono text-sm font-medium" title={s.processo}>
                            {s.processo}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground" title={s.cliente ?? undefined}>
                            {s.cliente ?? "Sem cliente"}
                          </span>
                        </span>
                        <span className="block min-w-0 text-sm">
                          <span className="line-clamp-2 break-words">{s.descricao || "—"}</span>
                          <span className="block truncate text-xs text-muted-foreground">{[s.tipoAcao, s.area].filter(Boolean).join(" · ") || "—"}</span>
                        </span>
                        <span className="block min-w-0 text-sm">
                          <span className="block truncate">{s.solicitante ? primeiroNome(s.solicitante) : "—"}</span>
                          <span className={cn("block text-xs", parado ? "font-medium text-red-700" : "text-muted-foreground")} title={quando(s.criadoEm)}>
                            {idade(s.criadoEm)}
                            {s.sharepointId ? ` · nº ${s.sharepointId}` : ""}
                          </span>
                        </span>
                        <span className="block min-w-0 text-sm">
                          <span className="block truncate">{s.enviar.responsavel ? primeiroNome(s.enviar.responsavel) : "—"}</span>
                          <span className="block text-xs text-muted-foreground">{dataCurta(s.enviar.data)}</span>
                        </span>
                        <span className="flex min-w-0 flex-col items-start gap-1">
                          <SeloStatus s={s} />
                          {ci ? <span className="text-xs text-muted-foreground">{ci.tipo === "pasta" ? `Pasta CI ${ci.ci}` : `Tarefa CI ${ci.ci}`}</span> : null}
                          {visao === "fila" && trata && s.status === "pendente" && !s.assumidoPor ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                void assumir(s);
                              }}
                              disabled={assumindo === s.id}
                            >
                              {assumindo === s.id ? <LoaderCircle className="animate-spin" /> : <Hand />}
                              Assumir
                            </Button>
                          ) : null}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Painel>
      ) : null}

      <DetalhePedido id={aberto} listas={listas} aoFechar={() => setAberto(null)} aoMudar={() => void carregar(true)} />
    </div>
  );
}
