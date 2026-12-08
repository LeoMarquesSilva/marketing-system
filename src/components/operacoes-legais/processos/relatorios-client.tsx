"use client";

import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, FileSpreadsheet, LoaderCircle, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authFetch } from "@/lib/auth-fetch";
import { ROTULO_DO_PERFIL, type PerfilArea } from "@/lib/processos/areas";
import { ORDEM_DOS_PERFIS } from "@/lib/processos/planilha";
import {
  ABAS_DO_RELATORIO,
  FONTES_DO_RELATORIO,
  SITUACOES_DO_RELATORIO,
  catalogoDoRelatorio,
  colunasDoModelo,
  type AbasDoRelatorio,
  type FonteDoRelatorio,
  type ModeloDeRelatorio,
  type SituacaoDoRelatorio,
} from "@/lib/processos/relatorios";
import { cn } from "@/lib/utils";
import { DialogoAcao } from "../vistagem/dialogo-acao";
import { Seletor, SeletorBusca } from "../vistagem/seletor";
import { Aviso, Busca, Campo, Carregando, Painel, PainelTopo, Selo, linhaLista } from "../vistagem/ui";
import { AcessoProcessos } from "./acesso-processos";
import { formatarDataHora, mensagemDeErro, processosApi } from "./processos-api";

/** Aba Relatórios: montar o Excel escolhendo e ordenando as colunas, com modelos prontos por área e os salvos da equipe. */
export function RelatoriosClient() {
  return (
    <AcessoProcessos>
      <Relatorios />
    </AcessoProcessos>
  );
}

interface Rascunho {
  /** Id do modelo salvo que está aberto (null: novo ou cópia de um pronto). */
  id: string | null;
  nome: string;
  descricao: string;
  fonte: FonteDoRelatorio;
  colunas: string[];
  areas: PerfilArea[];
  grupos: string[];
  situacao: SituacaoDoRelatorio;
  abas: AbasDoRelatorio;
}

interface Dados {
  prontos: ModeloDeRelatorio[];
  salvos: ModeloDeRelatorio[];
  grupos: string[];
}

const NOVO: Rascunho = { id: null, nome: "", descricao: "", fonte: "processos", colunas: ["ci", "cnj", "grupo_cliente", "cliente"], areas: [], grupos: [], situacao: "ativos", abas: "grupo" };

function rascunhoDe(modelo: ModeloDeRelatorio): Rascunho {
  return {
    id: modelo.pronto ? null : modelo.id,
    nome: modelo.nome,
    descricao: modelo.descricao ?? "",
    fonte: modelo.fonte,
    colunas: [...modelo.colunas],
    areas: [...modelo.areas],
    grupos: [...modelo.grupos],
    situacao: modelo.situacao,
    abas: modelo.abas,
  };
}

const chaveDoRascunho = (rascunho: Rascunho) => JSON.stringify({ ...rascunho, id: null });

async function baixarRelatorio(rascunho: Rascunho): Promise<void> {
  const resposta = await authFetch("/api/operacoes-legais/processos/relatorios/gerar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ modelo: { ...rascunho, nome: rascunho.nome.trim() || "Relatório" } }),
  });
  if (!resposta.ok) throw new Error(((await resposta.json().catch(() => null)) as { error?: string } | null)?.error ?? "Não foi possível gerar o relatório.");
  const nome = /filename="([^"]+)"/.exec(resposta.headers.get("Content-Disposition") ?? "")?.[1] ?? "relatorio.xlsx";
  const url = URL.createObjectURL(await resposta.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  URL.revokeObjectURL(url);
}

/** Move o item de `de` para `para` (os demais andam uma posição). */
function mover<T>(lista: T[], de: number, para: number): T[] {
  if (de === para || de < 0 || para < 0 || de >= lista.length || para >= lista.length) return lista;
  const copia = [...lista];
  const [item] = copia.splice(de, 1);
  copia.splice(para, 0, item);
  return copia;
}

function Relatorios() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");
  /** Modelo de onde o rascunho saiu (para saber se mudou e o que salvar). */
  const [base, setBase] = useState<ModeloDeRelatorio | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho>(NOVO);
  const [ocupado, setOcupado] = useState<"" | "gerar" | "salvar" | "excluir">("");
  const [excluindo, setExcluindo] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const resposta = await processosApi.get<Dados>("/relatorios");
      setDados(resposta);
      return resposta;
    } catch (falha) {
      setErro(mensagemDeErro(falha));
      return null;
    }
  }, []);

  useEffect(() => {
    void carregar().then((resposta) => {
      // Abre com o primeiro modelo pronto, para a tela já mostrar como funciona.
      if (resposta?.prontos[0]) {
        setBase(resposta.prontos[0]);
        setRascunho(rascunhoDe(resposta.prontos[0]));
      }
    });
  }, [carregar]);

  const alterado = base ? chaveDoRascunho(rascunhoDe(base)) !== chaveDoRascunho(rascunho) : chaveDoRascunho(NOVO) !== chaveDoRascunho(rascunho);
  const salvo = base && !base.pronto ? base : null;

  function abrir(modelo: ModeloDeRelatorio | null) {
    setErro("");
    setFeito("");
    setBase(modelo);
    setRascunho(modelo ? rascunhoDe(modelo) : NOVO);
  }

  const alterar = (mudanca: Partial<Rascunho>) => setRascunho((atual) => ({ ...atual, ...mudanca }));

  function trocarFonte(fonte: FonteDoRelatorio) {
    if (fonte === rascunho.fonte) return;
    // As colunas de uma fonte não valem na outra: ficam só as que existem nas duas (CI, CNJ, cliente…).
    const existentes = new Set(catalogoDoRelatorio(fonte).map((coluna) => coluna.chave));
    alterar({ fonte, colunas: rascunho.colunas.filter((chave) => existentes.has(chave)), areas: fonte === "carteira" ? [] : rascunho.areas, abas: fonte === "carteira" && rascunho.abas === "area" ? "grupo" : rascunho.abas });
  }

  async function gerar() {
    setErro("");
    setFeito("");
    setOcupado("gerar");
    try {
      await baixarRelatorio(rascunho);
      setFeito("Relatório gerado.");
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  async function salvar(comoNovo: boolean) {
    setErro("");
    setFeito("");
    setOcupado("salvar");
    try {
      const { modelo } = await processosApi.post<{ modelo: ModeloDeRelatorio }>("/relatorios", { modelo: { ...rascunho, id: comoNovo ? null : rascunho.id } });
      await carregar();
      setBase(modelo);
      setRascunho(rascunhoDe(modelo));
      setFeito(comoNovo || !rascunho.id ? `Modelo "${modelo.nome}" salvo para toda a equipe.` : `Modelo "${modelo.nome}" atualizado.`);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  async function excluir() {
    if (!salvo) return;
    setErro("");
    setOcupado("excluir");
    try {
      await processosApi.del(`/relatorios?id=${encodeURIComponent(salvo.id)}`);
      await carregar();
      setExcluindo(false);
      abrir(null);
      setFeito(`Modelo "${salvo.nome}" excluído.`);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  if (!dados && !erro) return <Carregando rotulo="Carregando os relatórios" />;

  return (
    <div className="space-y-4">
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      {feito ? <Aviso tom="sucesso">{feito}</Aviso> : null}
      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <ListaDeModelos dados={dados} aberto={base} onAbrir={abrir} />
        <Painel>
          <PainelTopo
            titulo={base ? base.nome : "Novo relatório"}
            descricao={
              base?.pronto
                ? "Modelo pronto: gere como está ou mude e salve como um modelo seu."
                : salvo
                  ? `Modelo da equipe${salvo.atualizadoPorNome ? `, salvo por ${salvo.atualizadoPorNome}` : ""}${salvo.atualizadoEm ? ` em ${formatarDataHora(salvo.atualizadoEm)}` : ""}.`
                  : "Escolha as colunas, a ordem, as áreas e os grupos; gere o Excel ou salve como modelo para a equipe."
            }
          >
            {alterado ? <Selo tom="alerta">Alterado</Selo> : null}
            {salvo ? (
              <Button size="sm" variant="ghost" onClick={() => setExcluindo(true)} disabled={Boolean(ocupado)}>
                <Trash2 /> Excluir
              </Button>
            ) : null}
            {salvo ? (
              <Button size="sm" variant="outline" onClick={() => void salvar(true)} disabled={Boolean(ocupado) || !rascunho.nome.trim() || rascunho.nome.trim().toLowerCase() === salvo.nome.toLowerCase()} title="Dê outro nome para salvar uma cópia">
                <Plus /> Salvar como novo
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => void salvar(!salvo)} disabled={Boolean(ocupado) || !rascunho.nome.trim() || !rascunho.colunas.length || (Boolean(salvo) && !alterado)}>
              {ocupado === "salvar" ? <LoaderCircle className="animate-spin" /> : <Save />} {salvo ? "Salvar alterações" : "Salvar como modelo"}
            </Button>
            <Button size="sm" onClick={() => void gerar()} disabled={Boolean(ocupado) || !rascunho.colunas.length}>
              {ocupado === "gerar" ? <LoaderCircle className="animate-spin" /> : <FileSpreadsheet />} Gerar Excel
            </Button>
          </PainelTopo>
          <Configuracao rascunho={rascunho} grupos={dados?.grupos ?? []} onAlterar={alterar} onFonte={trocarFonte} />
          <Colunas rascunho={rascunho} onColunas={(colunas) => alterar({ colunas })} />
        </Painel>
      </div>

      <DialogoAcao
        aberto={excluindo}
        onFechar={() => setExcluindo(false)}
        ocupado={ocupado === "excluir"}
        icone={Trash2}
        tom="perigo"
        titulo="Excluir o modelo?"
        descricao={`"${salvo?.nome ?? ""}" sai da lista de toda a equipe. Os relatórios já baixados não mudam.`}
        rodape={
          <>
            <Button variant="outline" onClick={() => setExcluindo(false)} disabled={ocupado === "excluir"}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={() => void excluir()} disabled={ocupado === "excluir"}>
              {ocupado === "excluir" ? <LoaderCircle className="animate-spin" /> : <Trash2 />} Excluir
            </Button>
          </>
        }
      >
        {null}
      </DialogoAcao>
    </div>
  );
}

function ListaDeModelos({ dados, aberto, onAbrir }: { dados: Dados | null; aberto: ModeloDeRelatorio | null; onAbrir: (modelo: ModeloDeRelatorio | null) => void }) {
  const porArea = useMemo(() => {
    const mapa = new Map<string, ModeloDeRelatorio[]>();
    for (const modelo of dados?.prontos ?? []) mapa.set(modelo.areaDoModelo ?? "Outros", [...(mapa.get(modelo.areaDoModelo ?? "Outros") ?? []), modelo]);
    return [...mapa.entries()];
  }, [dados]);
  const item = (modelo: ModeloDeRelatorio) => (
    <li key={modelo.id}>
      <button type="button" onClick={() => onAbrir(modelo)} className={linhaLista(aberto?.id === modelo.id)} aria-current={aberto?.id === modelo.id ? "true" : undefined}>
        <span className="block text-sm font-medium text-[#10293a]">{modelo.nome}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {modelo.fonte === "carteira" ? "Carteira Rec. Crédito" : "Cadastro"} · {ABAS_DO_RELATORIO.find((opcao) => opcao.valor === modelo.abas)?.rotulo.toLowerCase()}
        </span>
      </button>
    </li>
  );
  return (
    <Painel className="self-start">
      <PainelTopo titulo="Modelos">
        <Button size="sm" variant="outline" onClick={() => onAbrir(null)}>
          <Plus /> Novo
        </Button>
      </PainelTopo>
      <div className="max-h-[70dvh] overflow-y-auto">
        <p className="border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-xs font-semibold text-[#10293a]">Salvos pela equipe</p>
        {dados?.salvos.length ? (
          <ul className="divide-y divide-[#e6eef0]">{dados.salvos.map(item)}</ul>
        ) : (
          <p className="px-4 py-3 text-xs text-muted-foreground">Nenhum ainda. Monte um relatório e use &quot;Salvar como modelo&quot;.</p>
        )}
        {porArea.map(([area, modelos]) => (
          <div key={area}>
            <p className="border-y border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-xs font-semibold text-[#10293a]">Prontos · {area}</p>
            <ul className="divide-y divide-[#e6eef0]">{modelos.map(item)}</ul>
          </div>
        ))}
      </div>
    </Painel>
  );
}

const OPCOES_FONTE = FONTES_DO_RELATORIO.map((item) => ({ valor: item.valor, rotulo: item.rotulo, descricao: item.descricao }));
const OPCOES_SITUACAO = SITUACOES_DO_RELATORIO.map((item) => ({ valor: item.valor, rotulo: item.rotulo }));

function Configuracao({
  rascunho,
  grupos,
  onAlterar,
  onFonte,
}: {
  rascunho: Rascunho;
  grupos: string[];
  onAlterar: (mudanca: Partial<Rascunho>) => void;
  onFonte: (fonte: FonteDoRelatorio) => void;
}) {
  const opcoesAbas = ABAS_DO_RELATORIO.filter((item) => rascunho.fonte === "processos" || item.valor !== "area").map((item) => ({ valor: item.valor, rotulo: item.rotulo }));
  const opcoesGrupo = grupos.filter((grupo) => !rascunho.grupos.includes(grupo)).map((grupo) => ({ valor: grupo, rotulo: grupo }));
  const alternarArea = (area: PerfilArea) => onAlterar({ areas: rascunho.areas.includes(area) ? rascunho.areas.filter((item) => item !== area) : [...rascunho.areas, area] });
  return (
    <div className="space-y-4 border-b border-[#e6eef0] px-4 py-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Campo rotulo="Nome do relatório">
          <Input value={rascunho.nome} onChange={(evento) => onAlterar({ nome: evento.target.value })} maxLength={80} placeholder="Ex.: Fechamento mensal do cliente" />
        </Campo>
        <Campo rotulo="Descrição (opcional)">
          <Input value={rascunho.descricao} onChange={(evento) => onAlterar({ descricao: evento.target.value })} maxLength={300} placeholder="Para que serve, a quem vai" />
        </Campo>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Campo rotulo="De onde vêm os dados">
          <Seletor valor={rascunho.fonte} onChange={(valor) => onFonte(valor as FonteDoRelatorio)} opcoes={OPCOES_FONTE} rotulo="De onde vêm os dados" />
        </Campo>
        <Campo rotulo="Processos">
          <Seletor valor={rascunho.situacao} onChange={(valor) => onAlterar({ situacao: valor as SituacaoDoRelatorio })} opcoes={OPCOES_SITUACAO} rotulo="Processos" />
        </Campo>
        <Campo rotulo="Abas do Excel">
          <Seletor valor={rascunho.abas} onChange={(valor) => onAlterar({ abas: valor as AbasDoRelatorio })} opcoes={opcoesAbas} rotulo="Abas do Excel" />
        </Campo>
      </div>
      {rascunho.fonte === "processos" ? (
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-muted-foreground">Áreas {rascunho.areas.length ? "" : "(nenhuma marcada: todas as áreas, o fechamento completo)"}</legend>
          <div className="flex flex-wrap gap-2">
            {ORDEM_DOS_PERFIS.map((area) => {
              const marcada = rascunho.areas.includes(area);
              return (
                <button
                  key={area}
                  type="button"
                  aria-pressed={marcada}
                  onClick={() => alternarArea(area)}
                  className={cn("rounded-full border px-3 py-1 text-xs transition-colors", marcada ? "border-[#347796] bg-[#347796] text-white" : "border-[#dce9eb] bg-white text-[#285f7a] hover:bg-[#f6fafb]")}
                >
                  {ROTULO_DO_PERFIL[area]}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Grupos de cliente {rascunho.grupos.length ? "" : "(nenhum escolhido: todos)"}</p>
        <div className="flex flex-wrap items-center gap-2">
          {rascunho.grupos.map((grupo) => (
            <span key={grupo} className="inline-flex items-center gap-1 rounded-full border border-[#dce9eb] bg-[#f7fbfc] py-1 pl-3 pr-1 text-xs text-[#10293a]">
              {grupo}
              <button type="button" onClick={() => onAlterar({ grupos: rascunho.grupos.filter((item) => item !== grupo) })} className="rounded-full p-0.5 hover:bg-[#e6eef0]" aria-label={`Tirar ${grupo}`}>
                <X className="size-3.5" />
              </button>
            </span>
          ))}
          <SeletorBusca valor="" onChange={(grupo) => grupo && onAlterar({ grupos: [...rascunho.grupos, grupo] })} opcoes={opcoesGrupo} placeholder="Incluir grupo…" rotulo="Incluir grupo de cliente" className="sm:w-56" />
        </div>
      </div>
    </div>
  );
}

function Colunas({ rascunho, onColunas }: { rascunho: Rascunho; onColunas: (colunas: string[]) => void }) {
  const [busca, setBusca] = useState("");
  const [arrastando, setArrastando] = useState<number | null>(null);
  const escolhidas = colunasDoModelo(rascunho);
  const usadas = new Set(escolhidas.map((coluna) => coluna.chave));
  const termo = busca.trim().toLowerCase();
  const secoes = useMemo(() => {
    const mapa = new Map<string, ReturnType<typeof catalogoDoRelatorio>>();
    for (const coluna of catalogoDoRelatorio(rascunho.fonte)) mapa.set(coluna.secao, [...(mapa.get(coluna.secao) ?? []), coluna]);
    return [...mapa.entries()];
  }, [rascunho.fonte]);
  const chaves = escolhidas.map((coluna) => coluna.chave);

  const soltar = (evento: DragEvent, para: number) => {
    evento.preventDefault();
    if (arrastando !== null) onColunas(mover(chaves, arrastando, para));
    setArrastando(null);
  };

  return (
    <div className="grid gap-px bg-[#e6eef0] lg:grid-cols-2">
      <section className="bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-[#e6eef0] px-4 py-2.5">
          <h3 className="text-sm font-semibold text-[#10293a]">Colunas do relatório ({escolhidas.length})</h3>
          {escolhidas.length ? (
            <Button size="xs" variant="ghost" onClick={() => onColunas([])}>
              Tirar todas
            </Button>
          ) : null}
        </div>
        <p className="px-4 pt-2 text-xs text-muted-foreground">Arraste ou use as setas para mudar a ordem. A primeira coluna fica fixa no Excel.</p>
        {escolhidas.length ? (
          <ol className="max-h-[60dvh] space-y-1 overflow-y-auto px-4 py-2">
            {escolhidas.map((coluna, indice) => (
              <li
                key={coluna.chave}
                draggable
                onDragStart={() => setArrastando(indice)}
                onDragOver={(evento) => evento.preventDefault()}
                onDrop={(evento) => soltar(evento, indice)}
                onDragEnd={() => setArrastando(null)}
                className={cn("flex cursor-grab items-center gap-2 rounded-md border border-[#e6eef0] bg-white px-2 py-1.5 text-sm", arrastando === indice && "opacity-50")}
              >
                <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{indice + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[#10293a]">{coluna.rotulo}</span>
                  <span className="block text-xs text-muted-foreground">{coluna.secao}</span>
                </span>
                <Button size="icon-xs" variant="ghost" onClick={() => onColunas(mover(chaves, indice, indice - 1))} disabled={indice === 0} aria-label={`Subir ${coluna.rotulo}`}>
                  <ArrowUp />
                </Button>
                <Button size="icon-xs" variant="ghost" onClick={() => onColunas(mover(chaves, indice, indice + 1))} disabled={indice === escolhidas.length - 1} aria-label={`Descer ${coluna.rotulo}`}>
                  <ArrowDown />
                </Button>
                <Button size="icon-xs" variant="ghost" onClick={() => onColunas(chaves.filter((chave) => chave !== coluna.chave))} aria-label={`Tirar ${coluna.rotulo}`}>
                  <X />
                </Button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="px-4 py-6 text-sm text-muted-foreground">Nenhuma coluna. Inclua ao lado.</p>
        )}
      </section>
      <section className="bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-[#e6eef0] px-4 py-2">
          <h3 className="text-sm font-semibold text-[#10293a]">Colunas disponíveis</h3>
          <Busca value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="Buscar coluna" aria-label="Buscar coluna" className="sm:w-52" />
        </div>
        <div className="max-h-[64dvh] overflow-y-auto px-4 py-2">
          {secoes.map(([secao, colunas]) => {
            const livres = colunas.filter((coluna) => !usadas.has(coluna.chave) && (!termo || coluna.rotulo.toLowerCase().includes(termo)));
            if (!livres.length) return null;
            return (
              <div key={secao} className="py-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#10293a]">{secao}</p>
                  <Button size="xs" variant="ghost" onClick={() => onColunas([...chaves, ...livres.map((coluna) => coluna.chave)])}>
                    Incluir todas
                  </Button>
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {livres.map((coluna) => (
                    <button
                      key={coluna.chave}
                      type="button"
                      onClick={() => onColunas([...chaves, coluna.chave])}
                      className="inline-flex items-center gap-1 rounded-full border border-[#dce9eb] bg-white px-2.5 py-1 text-xs text-[#285f7a] hover:border-[#47cdd0]/70 hover:bg-[#47cdd0]/10"
                    >
                      <Plus className="size-3" aria-hidden /> {coluna.rotulo}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
