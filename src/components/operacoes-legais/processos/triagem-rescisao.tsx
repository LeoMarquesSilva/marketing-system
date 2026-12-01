"use client";

import { useEffect, useState } from "react";
import { BellRing, CircleCheck, CircleHelp, FileText, LoaderCircle, OctagonAlert, PencilLine, Save, ScanSearch, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ALEGACOES_SAUDE,
  ALINEAS,
  CORES_TRIAGEM,
  DECISOES_TUTELA,
  ENQUADRAMENTOS,
  FASES_RESCISAO,
  NAO_LOCALIZADO,
  RESULTADOS_RESCISAO,
  SITUACOES_DECLARADAS,
  TIPOS_ESTABILIDADE,
  rotuloDe,
  type CampoRescisao,
  type CorTriagem,
  type DadosRescisao,
} from "@/lib/processos/rescisao-indireta";
import type { TriagemDoProcesso } from "@/lib/processos/rescisao-indireta-server";
import { cn } from "@/lib/utils";
import { DialogoAcao } from "../vistagem/dialogo-acao";
import { Seletor } from "../vistagem/seletor";
import { Aviso, Campo, Painel, PainelTopo, Selo, type TomSelo } from "../vistagem/ui";
import { abrirAutos, mensagemDeErro, processosApi } from "./processos-api";

/** Evento da janela: a triagem do processo mudou (a correção na ficha atualiza o selo do topo). */
const EVENTO = "orquestrai:triagem-rescisao";

const VISUAL: Record<CorTriagem, { tom: TomSelo; icone: LucideIcon }> = {
  vermelho: { tom: "perigo", icone: OctagonAlert },
  amarelo: { tom: "alerta", icone: TriangleAlert },
  verde: { tom: "sucesso", icone: CircleCheck },
  sem_cor: { tom: "neutro", icone: CircleHelp },
};

/** Selo da cor da triagem de rescisão indireta (Carteira e topo da ficha). Nulo: autos ainda não lidos para a triagem. */
export function SeloDaTriagem({ cor, motivos = [], className }: { cor: CorTriagem | null; motivos?: string[]; className?: string }) {
  if (!cor) {
    return (
      <Selo tom="neutro" icone={ScanSearch} className={className} titulo="Triagem de rescisão indireta: os autos ainda não foram lidos para a triagem">
        RI: sem leitura
      </Selo>
    );
  }
  const rotulo = CORES_TRIAGEM.find((item) => item.valor === cor)?.rotulo ?? cor;
  return (
    <Selo tom={VISUAL[cor].tom} icone={VISUAL[cor].icone} className={className} titulo={`Triagem de rescisão indireta (não é parecer)${motivos.length ? `: ${motivos.join("; ")}` : ""}`}>
      RI: {rotulo}
    </Selo>
  );
}

function useTriagem(processoId: string, atualizacao = 0) {
  const [triagem, setTriagem] = useState<TriagemDoProcesso | null>(null);
  const [falha, setFalha] = useState("");
  useEffect(() => {
    let ativo = true;
    processosApi.get<{ triagem: TriagemDoProcesso }>(`/${processoId}/trabalhista/rescisao`).then(
      (resposta) => {
        if (!ativo) return;
        setTriagem(resposta.triagem);
        setFalha("");
      },
      (erro: unknown) => {
        if (ativo) setFalha(mensagemDeErro(erro));
      }
    );
    const ouvir = (evento: Event) => {
      const detalhe = (evento as CustomEvent<{ processoId: string; triagem: TriagemDoProcesso }>).detail;
      if (detalhe?.processoId === processoId) setTriagem(detalhe.triagem);
    };
    window.addEventListener(EVENTO, ouvir);
    return () => {
      ativo = false;
      window.removeEventListener(EVENTO, ouvir);
    };
    // `atualizacao`: a ficha muda a versão quando uma leitura dos autos termina.
  }, [processoId, atualizacao]);
  return { triagem, setTriagem, falha };
}

/** O selo no topo da ficha do processo trabalhista (some sem a migration da triagem). */
export function SeloDaTriagemNaFicha({ processoId }: { processoId: string }) {
  const { triagem } = useTriagem(processoId);
  if (!triagem?.disponivel) return null;
  return (
    <>
      <SeloDaTriagem cor={triagem.triagem.cor} motivos={triagem.triagem.motivos} />
      {triagem.alertas.map((alerta) => (
        <Selo key={alerta.tipo} tom="alerta" icone={BellRing}>
          {alerta.texto}
        </Selo>
      ))}
    </>
  );
}

/* ----------------------------------------------------------------- painel */

type Tipo = "booleano" | "opcao" | "lista" | "data" | "texto" | "texto_longo" | "valor";
interface Linha {
  campo: CampoRescisao;
  letra: string;
  rotulo: string;
  tipo: Tipo;
  opcoes?: readonly { valor: string; rotulo: string }[];
}

const LINHAS: Linha[] = [
  { campo: "pedidoRi", letra: "A", rotulo: "Pedido de rescisão indireta", tipo: "booleano" },
  { campo: "alineas", letra: "B", rotulo: "Alíneas do art. 483", tipo: "lista", opcoes: ALINEAS.map((item) => ({ valor: item.valor, rotulo: item.rotulo })) },
  { campo: "alineasInferidas", letra: "B", rotulo: "Alíneas inferidas pelos fatos", tipo: "booleano" },
  { campo: "fatosRi", letra: "C", rotulo: "Fatos alegados para a RI", tipo: "texto_longo" },
  { campo: "situacaoDeclarada", letra: "E", rotulo: "Situação declarada na inicial", tipo: "opcao", opcoes: SITUACOES_DECLARADAS },
  { campo: "dataAfastamento", letra: "E", rotulo: "Afastou-se em", tipo: "data" },
  { campo: "tutelaPedida", letra: "F", rotulo: "Tutela de urgência de RI", tipo: "booleano" },
  { campo: "tutelaDecisao", letra: "F", rotulo: "Decisão da tutela", tipo: "opcao", opcoes: DECISOES_TUTELA },
  { campo: "estabilidadeAlegada", letra: "I", rotulo: "Estabilidade alegada", tipo: "booleano" },
  { campo: "estabilidadeTipos", letra: "I", rotulo: "Tipo de estabilidade", tipo: "lista", opcoes: TIPOS_ESTABILIDADE },
  { campo: "alegacoesSaude", letra: "", rotulo: "Alegação de doença, acidente ou gestação", tipo: "lista", opcoes: ALEGACOES_SAUDE },
  { campo: "assedio", letra: "J", rotulo: "Assédio", tipo: "booleano" },
  { campo: "danoMoral", letra: "J", rotulo: "Dano moral", tipo: "booleano" },
  { campo: "discriminacao", letra: "J", rotulo: "Discriminação", tipo: "booleano" },
  { campo: "fase", letra: "L", rotulo: "Fase processual", tipo: "opcao", opcoes: FASES_RESCISAO },
  { campo: "proximoAtoData", letra: "M", rotulo: "Ato designado nos autos", tipo: "data" },
  { campo: "proximoAtoDescricao", letra: "M", rotulo: "Qual ato", tipo: "texto" },
  { campo: "resultadoRi", letra: "N", rotulo: "Resultado sobre a RI", tipo: "opcao", opcoes: RESULTADOS_RESCISAO },
  { campo: "propostaAcordoAta", letra: "O", rotulo: "Proposta de acordo em ata", tipo: "booleano" },
  { campo: "propostaAcordoValor", letra: "O", rotulo: "Valor da proposta", tipo: "valor" },
  { campo: "dataAjuizamento", letra: "", rotulo: "Data do ajuizamento", tipo: "data" },
  { campo: "afastamentoInssEmCurso", letra: "", rotulo: "Afastamento INSS em curso", tipo: "booleano" },
  { campo: "afastamentoInssDesde", letra: "", rotulo: "Afastado desde", tipo: "data" },
];

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const reais = (valor: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);
const CONFIANCA: Record<string, { rotulo: string; tom: TomSelo }> = { alta: { rotulo: "alta", tom: "sucesso" }, media: { rotulo: "média", tom: "alerta" }, baixa: { rotulo: "baixa", tom: "perigo" } };

function mostrar(linha: Linha, dados: DadosRescisao | null): string | null {
  const valor = dados?.[linha.campo];
  if (valor === null || valor === undefined || (Array.isArray(valor) && !valor.length)) return null;
  if (linha.tipo === "booleano") return valor ? "Sim" : "Não";
  if (linha.tipo === "data") return br(String(valor));
  if (linha.tipo === "valor") return reais(Number(valor));
  if (linha.tipo === "opcao") return rotuloDe(linha.opcoes ?? [], String(valor));
  if (linha.tipo === "lista") return (valor as string[]).map((item) => (linha.campo === "alineas" ? item : (rotuloDe(linha.opcoes ?? [], item) ?? item))).join(", ");
  return String(valor);
}

const SIM_NAO = [
  { valor: "sim", rotulo: "Sim" },
  { valor: "nao", rotulo: "Não" },
];

/**
 * Triagem de rescisão indireta na ficha trabalhista: a cor e por quê, os alertas, e cada dado lido nos autos com a
 * página e a confiança. A pessoa corrige o que a leitura errou; o campo corrigido fica com o valor dela.
 */
export function PainelDaTriagem({ processoId, atualizacao = 0, onErro }: { processoId: string; atualizacao?: number; onErro: (mensagem: string) => void }) {
  const { triagem, setTriagem, falha } = useTriagem(processoId, atualizacao);
  const [edicao, setEdicao] = useState<{ linha: Linha; valor: unknown } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroDialogo, setErroDialogo] = useState("");

  if (falha) return <Aviso tom="erro">Triagem de rescisão indireta: {falha}</Aviso>;
  if (!triagem?.disponivel) return null;
  const { dados, origens, editados } = triagem;
  const t = triagem.triagem;

  function abrir(linha: Linha) {
    setErroDialogo("");
    setEdicao({ linha, valor: dados?.[linha.campo] ?? (linha.tipo === "lista" ? [] : null) });
  }

  async function salvar() {
    if (!edicao) return;
    setSalvando(true);
    setErroDialogo("");
    try {
      const resposta = await processosApi.patch<{ triagem: TriagemDoProcesso }>(`/${processoId}/trabalhista/rescisao`, { campo: edicao.linha.campo, valor: edicao.valor });
      setTriagem(resposta.triagem);
      window.dispatchEvent(new CustomEvent(EVENTO, { detail: { processoId, triagem: resposta.triagem } }));
      setEdicao(null);
    } catch (erro) {
      setErroDialogo(mensagemDeErro(erro));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Painel>
      <PainelTopo
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            Triagem de rescisão indireta <SeloDaTriagem cor={t.cor} motivos={t.motivos} />
          </span>
        }
        descricao="Triagem automática pelos autos lidos, não é parecer. O que não está nos autos aparece como não localizado."
      />
      <div className="space-y-3 px-4 py-3 text-sm">
        {t.motivos.length && t.cor !== "sem_cor" ? <p className="text-[#10293a]">{t.motivos.join("; ")}.</p> : null}
        <p className="text-xs text-muted-foreground">
          D. Enquadramento no §3º: <strong className="font-medium text-foreground">{rotuloDe(ENQUADRAMENTOS, t.enquadramento)}</strong>
          {triagem.proximoAto ? (
            <>
              {" "}
              · Próxima audiência ou ato: <strong className="font-medium text-foreground">{br(triagem.proximoAto.data)}</strong>
              {triagem.proximoAto.descricao ? ` (${triagem.proximoAto.descricao})` : ""}
              {triagem.proximoAto.origem === "pauta" ? ", pela Pauta" : ", lido nos autos"}
            </>
          ) : null}
        </p>
        {triagem.alertas.map((alerta) => (
          <Aviso key={alerta.tipo} tom="alerta">
            {alerta.texto}
          </Aviso>
        ))}
        {t.revisao.length ? (
          <Aviso tom="alerta">
            Revisão humana: {t.revisao.join("; ")}.
          </Aviso>
        ) : null}
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#e6eef0] text-muted-foreground">
            <tr>
              <th scope="col" className="w-8 py-1.5 font-medium">
                Col.
              </th>
              <th scope="col" className="py-1.5 font-medium">
                Dado
              </th>
              <th scope="col" className="py-1.5 font-medium">
                Valor
              </th>
              <th scope="col" className="py-1.5 font-medium">
                Origem
              </th>
              <th scope="col" className="w-10 py-1.5">
                <span className="sr-only">Corrigir</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f5] align-top">
            {LINHAS.map((linha) => {
              const valor = mostrar(linha, dados);
              const origem = origens[linha.campo];
              const editado = editados.includes(linha.campo);
              return (
                <tr key={linha.campo}>
                  <td className="py-1.5 font-semibold text-[#285f7a]">{linha.letra}</td>
                  <td className="py-1.5 pr-2 text-muted-foreground">{linha.rotulo}</td>
                  <td className={cn("max-w-[22rem] py-1.5 pr-2", valor ? "text-foreground" : "text-muted-foreground")}>{valor ?? NAO_LOCALIZADO}</td>
                  <td className="whitespace-nowrap py-1.5 pr-2">
                    {editado ? (
                      <span className="text-muted-foreground">corrigido à mão</span>
                    ) : origem ? (
                      <span className="inline-flex items-center gap-1.5">
                        {origem.documentoId && origem.pagina ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-[#285f7a] underline-offset-2 hover:underline"
                            title={origem.trecho ?? undefined}
                            onClick={() => void abrirAutos(origem.documentoId as string, origem.pagina).catch((erro: unknown) => onErro(mensagemDeErro(erro)))}
                          >
                            <FileText className="size-3" aria-hidden />
                            {origem.numPje ? `Num. ${origem.numPje}, ` : ""}p. {origem.pagina}
                          </button>
                        ) : null}
                        <Selo tom={CONFIANCA[origem.confianca]?.tom ?? "neutro"}>{CONFIANCA[origem.confianca]?.rotulo ?? origem.confianca}</Selo>
                      </span>
                    ) : null}
                  </td>
                  <td className="py-1">
                    <Button size="icon" variant="ghost" className="size-7" onClick={() => abrir(linha)} aria-label={`Corrigir ${linha.rotulo}`} title="Corrigir">
                      <PencilLine className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <DialogoAcao
        aberto={Boolean(edicao)}
        onFechar={() => setEdicao(null)}
        ocupado={salvando}
        icone={PencilLine}
        titulo={edicao ? `Corrigir: ${edicao.linha.rotulo}` : "Corrigir"}
        descricao="O valor corrigido prevalece: uma nova leitura dos autos não o muda."
        aviso={erroDialogo ? <span className="text-red-700">{erroDialogo}</span> : undefined}
        rodape={
          <Button onClick={() => void salvar()} disabled={salvando}>
            {salvando ? <LoaderCircle className="animate-spin" /> : <Save />} Salvar
          </Button>
        }
      >
        {edicao ? <EditorDoValor linha={edicao.linha} valor={edicao.valor} onChange={(valor) => setEdicao({ ...edicao, valor })} /> : null}
      </DialogoAcao>
    </Painel>
  );
}

function EditorDoValor({ linha, valor, onChange }: { linha: Linha; valor: unknown; onChange: (valor: unknown) => void }) {
  if (linha.tipo === "booleano") {
    return (
      <Campo rotulo={linha.rotulo}>
        <Seletor
          valor={valor === true ? "sim" : valor === false ? "nao" : ""}
          onChange={(escolha) => onChange(escolha === "sim" ? true : escolha === "nao" ? false : null)}
          opcoes={SIM_NAO}
          todos={{ rotulo: NAO_LOCALIZADO }}
          rotulo={linha.rotulo}
        />
      </Campo>
    );
  }
  if (linha.tipo === "opcao") {
    return (
      <Campo rotulo={linha.rotulo}>
        <Seletor valor={typeof valor === "string" ? valor : ""} onChange={(escolha) => onChange(escolha || null)} opcoes={[...(linha.opcoes ?? [])]} todos={{ rotulo: NAO_LOCALIZADO }} rotulo={linha.rotulo} />
      </Campo>
    );
  }
  if (linha.tipo === "lista") {
    const marcados = Array.isArray(valor) ? (valor as string[]) : [];
    return (
      <fieldset className="space-y-1.5">
        <legend className="mb-1 text-xs font-medium text-muted-foreground">{linha.rotulo}</legend>
        {(linha.opcoes ?? []).map((opcao) => (
          <label key={opcao.valor} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[#183f50]"
              checked={marcados.includes(opcao.valor)}
              onChange={(evento) => onChange(evento.target.checked ? [...marcados, opcao.valor] : marcados.filter((item) => item !== opcao.valor))}
            />
            {opcao.rotulo}
          </label>
        ))}
      </fieldset>
    );
  }
  if (linha.tipo === "texto_longo") {
    return (
      <Campo rotulo={linha.rotulo} dica="Até 300 caracteres.">
        <Textarea value={typeof valor === "string" ? valor : ""} maxLength={300} rows={4} onChange={(evento) => onChange(evento.target.value)} />
      </Campo>
    );
  }
  return (
    <Campo rotulo={linha.rotulo}>
      <Input
        type={linha.tipo === "data" ? "date" : linha.tipo === "valor" ? "number" : "text"}
        step={linha.tipo === "valor" ? "0.01" : undefined}
        value={valor === null || valor === undefined ? "" : String(valor)}
        onChange={(evento) => onChange(linha.tipo === "valor" ? (evento.target.value === "" ? null : Number(evento.target.value)) : evento.target.value)}
      />
    </Campo>
  );
}
