"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleAlert, FolderInput, LoaderCircle, RefreshCw, Send, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ConferenciaDaLinha, EnvioDaLinha, ResponsaveisDaArea } from "@/lib/processos/entrada-server";
import type { CampoDaCapa, ChaveDaCapa } from "@/lib/vistagem/capa-abertura";
import { cn } from "@/lib/utils";
import { DialogoAcao } from "../vistagem/dialogo-acao";
import { SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, Campo, Painel, PainelTopo, Selo } from "../vistagem/ui";
import { dataBr } from "./prazos-painel";
import { mensagemDeErro, processosApi } from "./processos-api";

/**
 * Antes do robô: o advogado responsável e o revisor de cada área (de uma vez para todos os processos da área sem pasta)
 * e, por linha, a conferência do pré-cadastro da pasta (cliente, ação, responsáveis, capa e prazos) que já manda ao
 * robô de abertura de pasta e agendamento.
 */

const opcoesDe = (nomes: string[], atual?: string | null): OpcaoSeletor[] =>
  [...new Set([...(atual ? [atual] : []), ...nomes])].map((nome) => ({ valor: nome, rotulo: nome }));

/** 11144477735 → 111.444.777-35; 14 dígitos → CNPJ com máscara. */
function formatarDocumento(digitos: string) {
  if (digitos.length === 11) return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (digitos.length === 14) return digitos.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return digitos;
}

/* ------------------------------------------------------------------------------------- responsáveis por área */

export function ResponsaveisPorArea({ entradaId, versao, onFeito }: { entradaId: string; versao: number; onFeito: (mensagem: string) => void }) {
  const [areas, setAreas] = useState<ResponsaveisDaArea[] | null>(null);
  const [grupo, setGrupo] = useState<{ grupo: string | null; grupos: string[] }>({ grupo: null, grupos: [] });
  const [grupoEscolhido, setGrupoEscolhido] = useState("");
  const [salvandoGrupo, setSalvandoGrupo] = useState(false);
  const [erro, setErro] = useState("");
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let ativo = true;
    processosApi.post<{ areas: ResponsaveisDaArea[]; grupo: string | null; grupos: string[] }>(`/entrada/${entradaId}`, { acao: "responsaveis-ler" }).then(
      (resposta) => {
        if (!ativo) return;
        setAreas(resposta.areas);
        setGrupo({ grupo: resposta.grupo, grupos: resposta.grupos });
        setErro("");
      },
      (falha: unknown) => {
        if (ativo) setErro(mensagemDeErro(falha));
      }
    );
    return () => {
      ativo = false;
    };
  }, [entradaId, versao, recarga]);
  const carregar = () => setRecarga((n) => n + 1);

  async function salvarGrupo() {
    setSalvandoGrupo(true);
    setErro("");
    try {
      const { resultado } = await processosApi.post<{ resultado: { processos: number } }>(`/entrada/${entradaId}`, { acao: "grupo", grupo: grupoEscolhido });
      onFeito(`Grupo do cliente: ${grupoEscolhido} (na entrada e em ${resultado.processos} processo(s) sem pasta).`);
      carregar();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setSalvandoGrupo(false);
    }
  }

  return (
    <Painel>
      <PainelTopo
        titulo="Responsáveis por área"
        descricao="O advogado responsável e o revisor vão para a capa da pasta e para as tarefas dos prazos. Defina uma vez por área: vale para todos os processos da área ainda sem pasta (e para os prazos ainda não enviados sem responsável). Com várias pessoas, a carteira da área é repartida igualmente entre elas."
      />
      <div className="space-y-3 p-4">
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        {areas && !grupo.grupo ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="text-sm text-amber-900">
              A entrada ainda não tem o grupo do cliente no VIOS. Sem ele não há sugestão de responsáveis pelas pastas do grupo, a lista de
              empresas do cliente nem a etiqueta do grupo na capa.
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <SeletorBusca valor={grupoEscolhido} onChange={setGrupoEscolhido} opcoes={opcoesDe(grupo.grupos)} rotulo="Grupo do cliente" placeholder="Escolha o grupo…" buscaPlaceholder="Buscar grupo…" className="sm:w-80" />
              <Button size="sm" disabled={!grupoEscolhido || salvandoGrupo} onClick={() => void salvarGrupo()}>
                {salvandoGrupo ? <LoaderCircle className="animate-spin" /> : null} Gravar o grupo
              </Button>
            </div>
          </div>
        ) : grupo.grupo ? (
          <p className="text-xs text-muted-foreground">
            Grupo do cliente no VIOS: <strong className="text-[#10293a]">{grupo.grupo}</strong>
          </p>
        ) : null}
        {!areas ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Lendo as áreas e as pastas do grupo no VIOS…
          </p>
        ) : !areas.length ? (
          <p className="text-sm text-muted-foreground">Nenhuma linha com área ainda.</p>
        ) : (
          areas.map((area) => <LinhaDeResponsaveis key={area.area} entradaId={entradaId} area={area} onFeito={onFeito} onSalvo={() => void carregar()} />)
        )}
      </div>
    </Painel>
  );
}

const RODIZIO = "__rodizio__";

function LinhaDeResponsaveis({ entradaId, area, onFeito, onSalvo }: { entradaId: string; area: ResponsaveisDaArea; onFeito: (mensagem: string) => void; onSalvo: () => void }) {
  const repartidaHoje = area.reparticao.length > 1;
  const pessoasHoje = repartidaHoje ? area.reparticao.map((item) => item.nome) : area.responsavel ? [area.responsavel] : [];
  const [repartir, setRepartir] = useState(repartidaHoje);
  const [pessoas, setPessoas] = useState<string[]>(pessoasHoje);
  const [revisor, setRevisor] = useState(area.revisor ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const responsavel = pessoas[0] ?? "";
  const rodizio = revisor === RODIZIO;
  const escolhidas = repartir ? pessoas : pessoas.slice(0, 1);
  const mudou = escolhidas.join("|") !== pessoasHoje.join("|") || revisor !== (area.revisor ?? "");
  const completo = area.semPasta > 0 && area.preenchidos === area.semPasta;
  const prontoParaSalvar = escolhidas.length > 0 && (rodizio ? escolhidas.length > 1 : Boolean(revisor));

  async function salvar() {
    setSalvando(true);
    setErro("");
    try {
      const { resultado } = await processosApi.post<{ resultado: { processos: number; prazos: number; reparticao: { nome: string; processos: number }[] } }>(`/entrada/${entradaId}`, {
        acao: "responsaveis",
        area: area.area,
        responsaveis: escolhidas,
        revisor: rodizio ? null : revisor,
        rodizio,
      });
      const quem = escolhidas.length > 1 ? resultado.reparticao.map((item) => `${item.nome} ${item.processos}`).join(", ") : `${responsavel} e ${revisor}`;
      onFeito(`${area.area}: ${quem}${resultado.processos ? ` (${resultado.processos} processo(s) mudaram)` : " (nada mudou)"}${resultado.prazos ? ` e ${resultado.prazos} prazo(s)` : ""}.`);
      onSalvo();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setSalvando(false);
    }
  }

  const opcoesDoRevisor: OpcaoSeletor[] = [
    ...(repartir ? [{ valor: RODIZIO, rotulo: "Rodízio: o colega seguinte da lista revisa" }] : []),
    ...opcoesDe(area.usuarios, rodizio ? null : revisor),
  ];

  return (
    <div className="rounded-lg border border-[#e6eef0] bg-white p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-[#10293a]">
          {area.area}{" "}
          <span className="font-normal text-muted-foreground">
            · {area.linhas} processo{area.linhas === 1 ? "" : "s"} · {area.semPasta} sem pasta
          </span>
        </p>
        {area.semPasta ? (
          <Selo tom={completo ? "sucesso" : area.preenchidos ? "alerta" : "neutro"}>
            {completo ? "Todos com responsável e revisor" : `${area.preenchidos} de ${area.semPasta} com os dois`}
          </Selo>
        ) : (
          <Selo tom="neutro">Todos já têm pasta no VIOS</Selo>
        )}
      </div>
      {area.semPasta ? (
        <>
          <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-[#10293a]">
            <input
              type="checkbox"
              className="size-3.5 accent-[#347796]"
              checked={repartir}
              onChange={(evento) => {
                setRepartir(evento.target.checked);
                if (!evento.target.checked && rodizio) setRevisor("");
              }}
            />
            Repartir igualmente entre várias pessoas
          </label>
          <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            {repartir ? (
              <Campo rotulo={`Advogados responsáveis (${pessoas.length})`}>
                <div className="space-y-2">
                  {pessoas.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {pessoas.map((nome) => (
                        <span key={nome} className="inline-flex items-center gap-1 rounded-full border border-[#d4e3e8] bg-[#f3f8fa] px-2 py-0.5 text-xs text-[#10293a]">
                          {nome}
                          <button type="button" aria-label={`Tirar ${nome}`} className="text-muted-foreground hover:text-red-700" onClick={() => setPessoas((atual) => atual.filter((outro) => outro !== nome))}>
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <SeletorBusca
                    valor=""
                    onChange={(nome) => {
                      if (nome) setPessoas((atual) => (atual.includes(nome) ? atual : [...atual, nome]));
                    }}
                    opcoes={opcoesDe(area.usuarios.filter((nome) => !pessoas.includes(nome)))}
                    rotulo="Incluir pessoa"
                    placeholder="Incluir pessoa…"
                    buscaPlaceholder="Buscar pessoa…"
                  />
                </div>
              </Campo>
            ) : (
              <Campo rotulo="Advogado responsável">
                <SeletorBusca valor={responsavel} onChange={(nome) => setPessoas(nome ? [nome] : [])} opcoes={opcoesDe(area.usuarios, responsavel)} rotulo="Advogado responsável" placeholder="Escolha…" buscaPlaceholder="Buscar pessoa…" />
              </Campo>
            )}
            <Campo rotulo="Revisor (auxiliar da pasta)">
              <SeletorBusca valor={revisor} onChange={setRevisor} opcoes={opcoesDoRevisor} rotulo="Revisor" placeholder="Escolha…" buscaPlaceholder="Buscar pessoa…" />
            </Campo>
            <Button size="sm" disabled={salvando || !prontoParaSalvar || (!mudou && completo)} onClick={() => void salvar()}>
              {salvando ? <LoaderCircle className="animate-spin" /> : <UsersRound />} {escolhidas.length > 1 ? `Repartir os ${area.semPasta}` : `Aplicar aos ${area.semPasta}`}
            </Button>
          </div>
          {repartir && escolhidas.length > 1 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Cerca de {Math.floor(area.semPasta / escolhidas.length)}
              {area.semPasta % escolhidas.length ? ` a ${Math.ceil(area.semPasta / escolhidas.length)}` : ""} processos para cada um. Quem já tem processo da área fica com ele enquanto couber
              na parte dele.{rodizio ? " Cada pasta é revisada pelo colega seguinte da lista." : revisor && escolhidas.includes(revisor) ? ` Nas pastas de ${revisor}, revisa o colega seguinte da lista.` : ""}
            </p>
          ) : null}
          {area.reparticao.length > 1 ? (
            <p className="mt-1 text-xs text-muted-foreground">Hoje: {area.reparticao.map((item) => `${item.nome} ${item.processos}`).join(" · ")}</p>
          ) : null}
        </>
      ) : null}
      {area.semPasta && area.sugerido && (area.sugerido.responsavel || area.sugerido.revisor) ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Nas {area.sugerido.pastas} pasta{area.sugerido.pastas === 1 ? "" : "s"} viva{area.sugerido.pastas === 1 ? "" : "s"} do grupo nesta área: {area.sugerido.responsavel ?? "—"} e {area.sugerido.revisor ?? "—"}.{" "}
          {!repartir && (area.sugerido.responsavel !== responsavel || area.sugerido.revisor !== revisor) ? (
            <button
              type="button"
              className="font-medium text-[#347796] hover:underline"
              onClick={() => {
                setPessoas(area.sugerido?.responsavel ? [area.sugerido.responsavel] : []);
                setRevisor(area.sugerido?.revisor ?? "");
              }}
            >
              Usar este par
            </button>
          ) : null}
        </p>
      ) : null}
      {erro ? <p className="mt-2 text-xs text-red-700">{erro}</p> : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------- conferência da linha */

const GRUPOS: { id: CampoDaCapa["grupo"]; titulo: string }[] = [
  { id: "processo", titulo: "Processo" },
  { id: "partes", titulo: "Partes e cliente" },
  { id: "escritorio", titulo: "Escritório" },
];
/** Os campos que a pessoa escolhe no topo do diálogo (não se repetem na capa). */
const NO_TOPO = new Set<ChaveDaCapa>(["cliente", "acao", "responsavel", "auxiliar"]);

export function DialogoConferencia({
  entradaId,
  itemId,
  onFechar,
  onEnviado,
}: {
  entradaId: string;
  itemId: string | null;
  onFechar: () => void;
  onEnviado: (mensagem: string) => void;
}) {
  const [conferencia, setConferencia] = useState<ConferenciaDaLinha | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [cliente, setCliente] = useState("");
  const [acao, setAcao] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [revisor, setRevisor] = useState("");
  const [capa, setCapa] = useState<Partial<Record<ChaveDaCapa, string>>>({});
  const [aprovar, setAprovar] = useState<Set<string>>(new Set());
  // O vínculo com o processo principal: ligado quando a leitura sugere um; a pessoa confirma, troca ou desliga.
  const [vincular, setVincular] = useState<boolean | null>(null);
  const [principal, setPrincipal] = useState("");
  const [tipoVinculo, setTipoVinculo] = useState("");

  const escolhas = useCallback(
    (extra: Partial<Record<ChaveDaCapa, string>> = capa) => ({
      cliente: cliente || null,
      tipoAcao: acao || null,
      responsavel: responsavel || null,
      revisor: revisor || null,
      capa: Object.fromEntries(Object.entries(extra).filter(([, valor]) => valor?.trim())),
      aprovar: [...aprovar],
      vinculo: vincular && principal.trim() && tipoVinculo ? { principal: principal.trim(), tipo: tipoVinculo, subtipo: conferencia?.vinculo?.subtipo ?? null } : null,
    }),
    [acao, aprovar, capa, cliente, conferencia?.vinculo?.subtipo, principal, responsavel, revisor, tipoVinculo, vincular]
  );

  const ler = useCallback(
    async (corpo: Record<string, unknown>) => {
      if (!itemId) return;
      setCarregando(true);
      setErro("");
      try {
        const { conferencia: lida } = await processosApi.post<{ conferencia: ConferenciaDaLinha }>(`/entrada/${entradaId}`, { acao: "conferencia", item: itemId, ...corpo });
        setConferencia(lida);
        setCliente((atual) => atual || lida.cliente || lida.clienteSugerido || "");
        setAcao((atual) => atual || lida.acao || "");
        setResponsavel((atual) => atual || lida.responsavel || "");
        setRevisor((atual) => atual || lida.revisor || "");
        setCapa((atual) => ({ ...lida.doCadastro, ...atual }));
        // Marcado quando dá para ligar: o principal tem pasta, está nesta entrada (abre antes) ou já está vinculado.
        setVincular((atual) =>
          atual === null ? Boolean(lida.vinculo && (lida.vinculo.pastaDoPrincipal || lida.vinculo.linhaDoPrincipal || lida.vinculo.confirmado)) : atual
        );
        setPrincipal((atual) => atual || lida.vinculo?.principal || "");
        setTipoVinculo((atual) => atual || lida.vinculo?.tipo || "incidente");
        // Os campos que a IA leu vêm marcados para aprovar; o resto (acordos, pagamentos, partes) a pessoa escolhe.
        setAprovar((atual) => (atual.size ? atual : new Set(lida.sugestoes.filter((sugestao) => sugestao.tipo === "campo").map((sugestao) => sugestao.id))));
      } catch (falha) {
        setErro(mensagemDeErro(falha));
      } finally {
        setCarregando(false);
      }
    },
    [entradaId, itemId]
  );

  useEffect(() => {
    setConferencia(null);
    setCliente("");
    setAcao("");
    setResponsavel("");
    setRevisor("");
    setCapa({});
    setAprovar(new Set());
    if (itemId) void ler({});
  }, [itemId, ler]);

  const temPasta = Boolean(conferencia?.pastaCi);
  const campos = useMemo(() => (conferencia?.campos ?? []).filter((campo) => !NO_TOPO.has(campo.chave)), [conferencia]);
  const faltando = campos.filter((campo) => campo.obrigatorio && !campo.valor && !capa[campo.chave]?.trim());
  const aceitos = (conferencia?.prazos ?? []).filter((prazo) => prazo.situacao === "aceito" && !prazo.enviado);
  const aDecidir = (conferencia?.prazos ?? []).filter((prazo) => prazo.situacao === "sugerido");
  const jaFoi = conferencia?.envio && ["fila", "feito"].includes(conferencia.envio.situacao);
  const falta = [
    !cliente ? "o cliente" : null,
    !acao ? "a ação" : null,
    !responsavel ? "o advogado responsável" : null,
    !revisor ? "o revisor" : null,
    !temPasta && faltando.length ? `${faltando.length} campo(s) da capa` : null,
  ].filter(Boolean) as string[];

  async function mandar() {
    if (!itemId) return;
    setEnviando(true);
    setErro("");
    try {
      const { envio } = await processosApi.post<{ envio: EnvioDaLinha }>(`/entrada/${entradaId}`, { acao: "conferir", item: itemId, ...escolhas() });
      const linha = conferencia ? `Linha ${conferencia.linha}` : "Linha";
      onEnviado(
        envio.situacao === "fila"
          ? `${linha}: conferida e na fila do robô (${temPasta ? `tarefas na pasta CI ${conferencia?.pastaCi}` : "abertura da pasta"}${aceitos.length ? ` e ${aceitos.length} prazo(s)` : ""}).`
          : envio.situacao === "feito"
            ? `${linha}: conferida. A pasta já existia e não havia prazo para agendar.`
            : `${linha}: conferida, mas o robô não aceitou ainda: ${envio.erro ?? "veja a linha"}.`
      );
      onFechar();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <DialogoAcao
      aberto={Boolean(itemId)}
      onFechar={onFechar}
      ocupado={enviando}
      icone={FolderInput}
      className="sm:max-w-3xl"
      titulo={conferencia ? `Conferir a linha ${conferencia.linha}: ${conferencia.cnj}` : "Conferir a linha"}
      descricao={
        temPasta
          ? `O processo já tem pasta no VIOS (CI ${conferencia?.pastaCi}): nenhuma pasta nova; os prazos aceitos vão como tarefas nela.`
          : "O pré-cadastro da pasta. Ao confirmar, o robô abre a pasta no VIOS com esta capa e, logo atrás, agenda os prazos aceitos."
      }
      aviso={falta.length && conferencia ? <span className="text-amber-800">Falta {falta.join(", ")}.</span> : undefined}
      rodape={
        <>
          <Button variant="ghost" onClick={onFechar} disabled={enviando}>
            Cancelar
          </Button>
          <Button onClick={() => void mandar()} disabled={enviando || carregando || !conferencia || Boolean(jaFoi) || falta.length > 0}>
            {enviando ? <LoaderCircle className="animate-spin" /> : <Send />}
            {temPasta ? (aceitos.length ? " Conferido: agendar na pasta" : " Conferido") : " Conferido: abrir a pasta e agendar"}
          </Button>
        </>
      }
    >
      {!conferencia ? (
        erro ? (
          <Aviso tom="erro">{erro}</Aviso>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Montando a capa (DJEN, e-SAJ e as pastas do grupo no VIOS)…
          </p>
        )
      ) : (
        <div className="space-y-5 text-sm">
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          {jaFoi ? <Aviso tom="sucesso">Esta linha já foi ao robô ({conferencia.envio?.situacao === "feito" ? "feito" : "na fila"}).</Aviso> : null}

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-[#10293a]">Pré-cadastro da pasta</h3>
            <p className="text-xs text-muted-foreground">
              Área: <strong className="text-[#10293a]">{conferencia.area ?? "—"}</strong>
              {conferencia.areaConfirmada ? " (confirmada)" : " (sugerida: fica confirmada ao mandar)"}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Cliente (como no VIOS)" dica={conferencia.clienteSugerido && conferencia.clienteSugerido !== cliente ? `Sugestão pela lista: ${conferencia.clienteSugerido}` : !conferencia.opcoes.clientes.length ? "Nenhum cliente do grupo no VIOS: confira o grupo da entrada." : undefined}>
                <SeletorBusca valor={cliente} onChange={setCliente} opcoes={opcoesDe(conferencia.opcoes.clientes, cliente)} rotulo="Cliente" placeholder="Escolha a empresa do grupo…" buscaPlaceholder="Buscar cliente…" />
              </Campo>
              <Campo rotulo="Ação (lista do VIOS)">
                <SeletorBusca valor={acao} onChange={setAcao} opcoes={opcoesDe(conferencia.opcoes.acoes, acao)} rotulo="Ação" placeholder="Escolha…" buscaPlaceholder="Buscar ação…" />
              </Campo>
              <Campo rotulo="Advogado responsável">
                <SeletorBusca valor={responsavel} onChange={setResponsavel} opcoes={opcoesDe(conferencia.opcoes.usuarios, responsavel)} rotulo="Advogado responsável" placeholder="Escolha…" buscaPlaceholder="Buscar pessoa…" />
              </Campo>
              <Campo rotulo="Revisor (auxiliar da pasta)">
                <SeletorBusca valor={revisor} onChange={setRevisor} opcoes={opcoesDe(conferencia.opcoes.usuarios, revisor)} rotulo="Revisor" placeholder="Escolha…" buscaPlaceholder="Buscar pessoa…" />
              </Campo>
            </div>
          </section>

          {conferencia.sugestoes.length ? (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#10293a]">Saneamento: o que a IA leu nos autos</h3>
                <span className="text-xs text-muted-foreground">
                  {aprovar.size} de {conferencia.sugestoes.length} marcada{aprovar.size === 1 ? "" : "s"} para aprovar ·{" "}
                  <button type="button" className="font-medium text-[#347796] hover:underline" onClick={() => setAprovar(new Set(conferencia.sugestoes.map((sugestao) => sugestao.id)))}>
                    todas
                  </button>{" "}
                  ·{" "}
                  <button type="button" className="font-medium text-[#347796] hover:underline" onClick={() => setAprovar(new Set())}>
                    nenhuma
                  </button>
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                As marcadas entram no cadastro do processo ao confirmar (e, com ele, na capa e na fila de gravação no VIOS). As desmarcadas continuam a conferir na ficha.
              </p>
              <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-[#e6eef0] p-2">
                {conferencia.sugestoes.map((sugestao) => (
                  <li key={sugestao.id}>
                    <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-[#f4f7f8]">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-[#347796]"
                        checked={aprovar.has(sugestao.id)}
                        onChange={() =>
                          setAprovar((atual) => {
                            const proxima = new Set(atual);
                            if (proxima.has(sugestao.id)) proxima.delete(sugestao.id);
                            else proxima.add(sugestao.id);
                            return proxima;
                          })
                        }
                      />
                      <span className="min-w-0 text-xs">
                        <span className="font-medium text-[#10293a]">{sugestao.campo}</span>
                        {sugestao.pagina ? <span className="text-muted-foreground"> · p. {sugestao.pagina}</span> : null}
                        <span className="block text-muted-foreground">{sugestao.valor || sugestao.resumo}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-[#10293a]">Prazos que vão como tarefa</h3>
            {!aceitos.length && !aDecidir.length ? <p className="text-xs text-muted-foreground">Nenhum prazo em curso aceito: {temPasta ? "nada a agendar." : "só a abertura da pasta."}</p> : null}
            <ul className="space-y-1.5">
              {aceitos.map((prazo) => (
                <li key={prazo.id} className="rounded-md border border-[#e6eef0] px-3 py-2">
                  <p className="font-medium text-[#10293a]">
                    {prazo.tarefa ?? prazo.ato} <span className="font-normal text-muted-foreground">· fatal {prazo.dataFatal ? dataBr(prazo.dataFatal) : "—"}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {prazo.ato} · responsável {prazo.responsavel ?? responsavel ?? "—"} · revisor {prazo.revisor ?? revisor ?? "—"}
                  </p>
                </li>
              ))}
            </ul>
            {aDecidir.length ? (
              <p className="flex items-start gap-1.5 text-xs text-amber-800">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                {aDecidir.length} prazo{aDecidir.length === 1 ? "" : "s"} ainda a decidir não vai{aDecidir.length === 1 ? "" : "ão"}: aceite ou recuse no painel de prazos da linha antes de confirmar.
              </p>
            ) : null}
          </section>

          {!temPasta ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-[#10293a]">Processo principal</h3>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={Boolean(vincular)} onChange={(evento) => setVincular(evento.target.checked)} />
                Este processo depende de outro (recurso, incidente, cumprimento, apenso): ligar a pasta nova à do principal
              </label>
              {conferencia.vinculo ? (
                <p className="text-xs text-muted-foreground">
                  {conferencia.vinculo.confirmado ? "Já vinculado no cadastro" : "Sugerido"}: {conferencia.vinculo.motivo}
                  {conferencia.vinculo.linhaDoPrincipal
                    ? ` O principal é a linha ${conferencia.vinculo.linhaDoPrincipal} desta entrada.`
                    : conferencia.vinculo.pastaDoPrincipal
                      ? ""
                      : ` O principal (${conferencia.vinculo.principal}) não tem pasta no VIOS: marque só se a pasta dele for aberta antes.`}
                </p>
              ) : null}
              {vincular ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="text-muted-foreground">CNJ do processo principal</span>
                    <input
                      className="w-full rounded-md border border-[#d7e3e7] px-2 py-1.5 text-sm"
                      value={principal}
                      onChange={(evento) => setPrincipal(evento.target.value)}
                      placeholder="0000000-00.0000.0.00.0000"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-muted-foreground">Tipo do vínculo</span>
                    <select className="w-full rounded-md border border-[#d7e3e7] px-2 py-1.5 text-sm" value={tipoVinculo} onChange={(evento) => setTipoVinculo(evento.target.value)}>
                      {conferencia.opcoes.tiposVinculo.map((opcao) => (
                        <option key={opcao.valor} value={opcao.valor}>
                          {opcao.rotulo}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    {["conexo", "rj_do_devedor"].includes(tipoVinculo)
                      ? "Ação conexa e RJ do devedor ficam só no cadastro: o VIOS só liga apenso, incidente e recurso."
                      : conferencia.vinculo && principal.replace(/\D/g, "") === conferencia.vinculo.principal.replace(/\D/g, "")
                        ? conferencia.vinculo.pastaDoPrincipal
                          ? `A pasta nova vai ligada à do principal (CI ${conferencia.vinculo.pastaDoPrincipal})${conferencia.vinculo.subtipo ? `, como ${conferencia.vinculo.subtipo}` : ""}.`
                          : "O principal ainda não tem pasta no VIOS: abra a dele antes, ou desligue o vínculo e ligue depois no VIOS."
                        : "Ao confirmar, o sistema procura a pasta do principal no VIOS; sem ela, o envio para e avisa."}
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}

          {!temPasta ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-[#10293a]">Partes que entram na pasta</h3>
              <p className="text-xs text-muted-foreground">
                O cliente entra pelo polo da capa. As demais o robô acha no VIOS pelo CPF/CNPJ (quem não existe é cadastrado) ou, sem documento, pelo nome igual; o que não der para achar fica como aviso para incluir à mão.
              </p>
              {conferencia.partes.length ? (
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {conferencia.partes.map((parte) => (
                    <li key={`${parte.polo}:${parte.nome}`} className="rounded-md border border-[#e6eef0] px-3 py-2">
                      <p className="font-medium text-[#10293a]">{parte.nome}</p>
                      <p className="text-xs text-muted-foreground">
                        {parte.polo === "Ativo" ? "Polo ativo" : parte.polo === "Passivo" ? "Polo passivo" : "Terceiro"} · {parte.cpf_cnpj ? formatarDocumento(parte.cpf_cnpj) : "sem CPF/CNPJ"}
                        {parte.origem === "ia" ? " · lida pela IA nos autos" : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">Nenhuma parte no cadastro nem lida nos autos: só o cliente entra.</p>
              )}
            </section>
          ) : null}

          {!temPasta ? (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#10293a]">Capa para o VIOS</h3>
                <Button size="sm" variant="ghost" disabled={carregando} onClick={() => void ler(escolhas())}>
                  {carregando ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Montar de novo com as escolhas
                </Button>
              </div>
              {GRUPOS.map((grupo) => (
                <div key={grupo.id}>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{grupo.titulo}</p>
                  <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                    {campos
                      .filter((campo) => campo.grupo === grupo.id)
                      .map((campo) => (
                        <CampoDaConferencia key={campo.chave} campo={campo} valor={capa[campo.chave] ?? ""} onMudar={(valor) => setCapa((atual) => ({ ...atual, [campo.chave]: valor }))} />
                      ))}
                  </dl>
                </div>
              ))}
            </section>
          ) : null}
        </div>
      )}
    </DialogoAcao>
  );
}

function CampoDaConferencia({ campo, valor, onMudar }: { campo: CampoDaCapa; valor: string; onMudar: (valor: string) => void }) {
  const vazio = campo.obrigatorio && !campo.valor;
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {campo.campo}
        {campo.obrigatorio ? <span className="text-red-600">*</span> : null}
        {campo.conferir && campo.valor ? <span className="size-1.5 rounded-full bg-amber-500" title="Conferir" /> : null}
      </dt>
      <dd className={cn("truncate text-[#10293a]", !campo.valor && "text-muted-foreground")} title={campo.nota ?? undefined}>
        {vazio || valor ? (
          <Input className="h-8 text-sm" value={valor} onChange={(evento) => onMudar(evento.target.value)} placeholder={vazio ? "Obrigatório: preencha" : (campo.valor ?? "")} aria-label={campo.campo} />
        ) : (
          <button type="button" className="max-w-full truncate text-left hover:underline" onClick={() => onMudar(campo.valor ?? "")} title={`${campo.nota ? `${campo.nota}. ` : ""}Clique para editar`}>
            {campo.valor ?? "—"}
          </button>
        )}
      </dd>
    </div>
  );
}
