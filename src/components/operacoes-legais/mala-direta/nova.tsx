"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronLeft, ChevronRight, Download, ExternalLink, FileText, FileUp, Loader2, Paperclip, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MALA_DIRETA_MODELOS_PATH } from "@/lib/access-control";
import type { GrupoDoSioe, PastaDoGrupo, ProcessoForaDaMala } from "@/lib/mala-direta/lotes-server";
import { modeloUsaReferencia } from "@/lib/mala-direta/referencia";
import { cnjsDoTexto, modeloExigeAnexo, separarNomes } from "@/lib/mala-direta/regras";
import { LIMITE_ARQUIVO_MB, ROTULO_ROTA, rotuloDoTipo, type Modelo } from "@/lib/mala-direta/tipos";
import { cn } from "@/lib/utils";
import { Seletor, SeletorBusca } from "../vistagem/seletor";
import { Aviso, Selo } from "../vistagem/ui";
import { AcessoMalaDireta, AvisosDoModelo, PdfPaginas, ROTA_MALA, abrirPdf, baixar, enviarArquivo, malaApi, mensagemDeErro } from "./comum";

/**
 * Nova mala direta (o pedido do jurídico), no formato da tela de Certificados: à esquerda o modelo, o grupo cliente,
 * as situações das pastas e os anexos; à direita a prévia da peça de cada pasta do grupo.
 */

interface AnexoNaTela {
  chave: string;
  nome: string;
  tamanho: number;
  path: string | null;
  erro: string | null;
}

function Bloco({ titulo, descricao, acao, children }: { titulo: string; descricao?: ReactNode; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-[#dce9eb] bg-white p-5 shadow-[0_1px_2px_rgba(3,32,47,0.05)]">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">{titulo}</h2>
          {descricao ? <p className="mt-0.5 text-sm text-muted-foreground">{descricao}</p> : null}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

function tamanhoLegivel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function NovaMalaDireta() {
  return (
    <AcessoMalaDireta>
      <Nova />
    </AcessoMalaDireta>
  );
}

function Nova() {
  const router = useRouter();
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [trata, setTrata] = useState(false);
  const [grupos, setGrupos] = useState<GrupoDoSioe[] | null>(null);
  const [erroListas, setErroListas] = useState<string | null>(null);

  const [modeloId, setModeloId] = useState("");
  const [grupo, setGrupo] = useState("");
  const [suspensos, setSuspensos] = useState(false);
  const [arquivados, setArquivados] = useState(false);
  const [exClientes, setExClientes] = useState(false);
  const [processosTexto, setProcessosTexto] = useState("");
  const [anexos, setAnexos] = useState<AnexoNaTela[]>([]);
  const [observacao, setObservacao] = useState("");

  const [pastas, setPastas] = useState<PastaDoGrupo[] | null>(null);
  const [fora, setFora] = useState<ProcessoForaDaMala[]>([]);
  const [lendoPastas, setLendoPastas] = useState(false);
  const [erroPastas, setErroPastas] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);

  const [previa, setPrevia] = useState<Uint8Array | null>(null);
  const [gerandoPrevia, setGerandoPrevia] = useState(false);
  const [erroPrevia, setErroPrevia] = useState<{ mensagem: string; semConversor: boolean } | null>(null);
  const tokenPrevia = useRef(0);

  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const entradaArquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([malaApi.get<{ modelos: Modelo[]; trata: boolean }>("/modelos"), malaApi.get<GrupoDoSioe[]>("/grupos")])
      .then(([m, g]) => {
        const ativos = m.modelos.filter((x) => x.ativo);
        setModelos(ativos);
        setTrata(m.trata);
        setGrupos(g);
        if (ativos.length === 1) setModeloId(ativos[0]!.id);
      })
      .catch((e) => setErroListas(mensagemDeErro(e)));
  }, []);

  const situacoes = useMemo(
    () => ["Ativo", ...(suspensos ? ["Suspenso"] : []), ...(arquivados ? ["Arquivado Provisoriamente"] : []), ...(exClientes ? ["Encerrado - Ex-Cliente"] : [])],
    [suspensos, arquivados, exClientes]
  );
  const grupoAtual = grupos?.find((g) => g.grupo === grupo) ?? null;
  // "Só estes processos": os CNJs colados (a chave em texto evita reler o SIOE a cada letra que não muda a lista).
  const chaveCnjs = useMemo(() => cnjsDoTexto(processosTexto).join(" "), [processosTexto]);
  const cnjs = useMemo(() => (chaveCnjs ? chaveCnjs.split(" ") : []), [chaveCnjs]);

  // As pastas do grupo (só leitura no SIOE), a cada troca de grupo, de situações ou dos processos escolhidos.
  useEffect(() => {
    if (!grupo) {
      setPastas(null);
      setFora([]);
      return;
    }
    let cancelado = false;
    setLendoPastas(true);
    setErroPastas(null);
    const timer = setTimeout(() => {
      malaApi
        .post<{ pastas: PastaDoGrupo[]; fora: ProcessoForaDaMala[] }>("/grupos", { grupo, situacoes, cnjs })
        .then((r) => {
          if (cancelado) return;
          setPastas(r.pastas);
          setFora(r.fora ?? []);
          setIndice(0);
        })
        .catch((e) => !cancelado && setErroPastas(mensagemDeErro(e)))
        .finally(() => !cancelado && setLendoPastas(false));
    }, 300);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [grupo, situacoes, cnjs]);

  const pastaAtual = pastas?.[indice] ?? null;
  const anexosProntos = anexos.filter((a) => a.path);
  // O modelo diz se a mala precisa de anexo (a Reiteração de Renúncia vai sem). Sem anexo, a prévia não inventa DOC1.
  const modeloEscolhido = modelos?.find((m) => m.id === modeloId);
  const exigeAnexo = modeloEscolhido ? modeloExigeAnexo(modeloEscolhido) : true;
  const anexosDaPrevia = exigeAnexo ? Math.max(1, anexosProntos.length) : anexosProntos.length;

  // Prévia da peça da pasta escolhida (o modelo preenchido e convertido em PDF pelo SharePoint).
  useEffect(() => {
    if (!modeloId) {
      setPrevia(null);
      return;
    }
    const token = ++tokenPrevia.current;
    setGerandoPrevia(true);
    const timer = setTimeout(async () => {
      try {
        const { bytes } = await malaApi.arquivo("/previa", { modeloId, grupoCliente: grupo, anexos: anexosDaPrevia, pasta: pastaAtual ?? {} });
        if (token !== tokenPrevia.current) return;
        setPrevia(bytes);
        setErroPrevia(null);
      } catch (e) {
        if (token !== tokenPrevia.current) return;
        setPrevia(null);
        setErroPrevia({ mensagem: mensagemDeErro(e), semConversor: (e as { status?: number }).status === 503 });
      } finally {
        if (token === tokenPrevia.current) setGerandoPrevia(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [modeloId, grupo, pastaAtual, anexosDaPrevia]);

  async function baixarDocx() {
    try {
      const { bytes, tipo } = await malaApi.arquivo("/previa", { modeloId, grupoCliente: grupo, anexos: anexosDaPrevia, pasta: pastaAtual ?? {}, formato: "docx" });
      baixar(bytes, tipo, `${pastaAtual?.cnj ?? "previa"}.docx`);
    } catch (e) {
      setErroPrevia({ mensagem: mensagemDeErro(e), semConversor: false });
    }
  }

  async function adicionarAnexos(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    const novos = [...arquivos].map((arquivo) => ({ arquivo, chave: `${arquivo.name}-${arquivo.size}-${Math.random().toString(36).slice(2)}` }));
    setAnexos((atual) => [...atual, ...novos.map(({ arquivo, chave }) => ({ chave, nome: arquivo.name, tamanho: arquivo.size, path: null, erro: null }))]);
    for (const { arquivo, chave } of novos) {
      let erro: string | null = null;
      let path: string | null = null;
      if (!/\.pdf$/i.test(arquivo.name)) erro = "Envie em PDF.";
      else if (arquivo.size > LIMITE_ARQUIVO_MB * 1024 * 1024) erro = `Passa de ${LIMITE_ARQUIVO_MB} MB (limite do Jus.br por arquivo).`;
      else {
        try {
          path = await enviarArquivo("anexo", arquivo);
        } catch (e) {
          erro = mensagemDeErro(e);
        }
      }
      setAnexos((atual) => atual.map((a) => (a.chave === chave ? { ...a, path, erro } : a)));
    }
    if (entradaArquivo.current) entradaArquivo.current.value = "";
  }

  const porResponsavel = useMemo(() => {
    const mapa = new Map<string, number>();
    // Processo com pastas de dois advogados conta para os dois (qualquer um responde na conferência).
    for (const p of pastas ?? []) {
      const nomes = separarNomes(p.advogadoResponsavel);
      for (const nome of nomes.length ? nomes : ["Sem responsável no VIOS"]) mapa.set(nome, (mapa.get(nome) ?? 0) + 1);
    }
    return [...mapa].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
  }, [pastas]);
  // Cada item é um processo; as pastas (CIs) do mesmo CNJ vêm juntas nele.
  const totalDePastas = useMemo(() => (pastas ?? []).reduce((soma, p) => soma + (p.pastas ?? 1), 0), [pastas]);
  const porRota = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const p of pastas ?? []) mapa.set(p.rota, (mapa.get(p.rota) ?? 0) + 1);
    return mapa;
  }, [pastas]);

  const pendencias = [
    !modeloId && "Escolha o modelo da petição.",
    !grupo && "Escolha o grupo cliente.",
    processosTexto.trim() && cnjs.length === 0 && "Nenhum número de processo (CNJ) em Só estes processos.",
    grupo && pastas && pastas.length === 0 && (cnjs.length ? "Nenhum dos processos informados entra: veja o motivo em Processos que entram." : "O grupo não tem pastas nas situações escolhidas."),
    exigeAnexo && anexosProntos.length === 0 && "Anexe o documento que acompanha a petição.",
    anexos.some((a) => !a.path && !a.erro) && "Espere os anexos terminarem de subir.",
    anexos.some((a) => a.erro) && "Tire da lista os anexos com erro.",
  ].filter((p): p is string => Boolean(p));

  async function pedir() {
    if (pendencias.length || enviando) return;
    setEnviando(true);
    setErroEnvio(null);
    try {
      const criado = await malaApi.post<{ id: string }>("", {
        modeloId,
        grupoCliente: grupo,
        situacoes,
        cnjs,
        observacao,
        anexos: anexosProntos.map((a) => ({ path: a.path, nome: a.nome, tamanho: a.tamanho })),
      });
      router.push(`${ROTA_MALA}/${criado.id}`);
    } catch (e) {
      setErroEnvio(mensagemDeErro(e));
      setEnviando(false);
    }
  }

  const modeloAtual = modelos?.find((m) => m.id === modeloId) ?? null;

  return (
    <div className="mx-auto grid w-full max-w-[1500px] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="min-w-0 space-y-5">
        {erroListas ? <Aviso tom="erro">{erroListas}</Aviso> : null}

        <Bloco titulo="Petição" descricao="O modelo que vai para cada processo. Os campos (número do processo, cliente, data) são preenchidos pelo Orquestra.">
          {modelos && modelos.length === 0 ? (
            <Aviso tom="alerta" titulo="Nenhum modelo cadastrado">
              {trata ? (
                <>
                  Cadastre os modelos em{" "}
                  <Link href={MALA_DIRETA_MODELOS_PATH} className="underline">
                    Modelos
                  </Link>
                  .
                </>
              ) : (
                "Peça à controladoria para cadastrar o modelo."
              )}
            </Aviso>
          ) : (
            <Seletor
              rotulo="Modelo da petição"
              valor={modeloId}
              onChange={setModeloId}
              placeholder={modelos ? "Escolha o modelo" : "Carregando os modelos…"}
              opcoes={(modelos ?? []).map((m) => ({ valor: m.id, rotulo: m.nome, descricao: rotuloDoTipo(m.tipo) }))}
            />
          )}
          {modeloEscolhido?.avisos.length ? (
            <div className="mt-3 space-y-1">
              <AvisosDoModelo avisos={modeloEscolhido.avisos} />
              <p className="text-xs text-muted-foreground">
                {trata ? "Corrija o .docx em Modelos (Trocar arquivo) antes de pedir." : "Avise a controladoria antes de pedir: o modelo precisa ser corrigido."}
              </p>
            </div>
          ) : null}
          {modeloUsaReferencia(modeloEscolhido) ? (
            <Aviso tom="info" className="mt-3" titulo="Cita a última renúncia de cada processo">
              Depois do pedido, o robô procura no Jus.br a nossa última renúncia ou substabelecimento sem reserva em cada processo. Onde não houver, a peça não sai.
            </Aviso>
          ) : null}
        </Bloco>

        <Bloco titulo="Grupo cliente" descricao="O Orquestra traz todas as pastas do grupo no VIOS (pela base do SIOE, atualizada todo dia).">
          <div className="space-y-4">
            <SeletorBusca
              rotulo="Grupo cliente"
              valor={grupo}
              onChange={setGrupo}
              placeholder={grupos ? "Escolha o grupo" : "Carregando os grupos…"}
              buscaPlaceholder="Buscar grupo…"
              opcoes={(grupos ?? []).map((g) => ({
                valor: g.grupo,
                rotulo: g.grupo,
                contagem: g.ativo,
                descricao: [
                  `${g.ativo} ativas`,
                  g.suspenso ? `${g.suspenso} suspensas` : null,
                  g.arquivadoProvisoriamente ? `${g.arquivadoProvisoriamente} arquiv. provisoriamente` : null,
                  g.exCliente ? `${g.exCliente} ex-cliente` : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
              }))}
            />
            <fieldset className="space-y-2">
              <legend className="mb-1 text-xs font-medium text-muted-foreground">Pastas que entram</legend>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" checked disabled className="size-4 accent-[#347796]" />
                Ativas{grupoAtual ? ` (${grupoAtual.ativo})` : ""}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={suspensos} onChange={(e) => setSuspensos(e.target.checked)} className="size-4 accent-[#347796]" />
                Suspensas{grupoAtual ? ` (${grupoAtual.suspenso})` : ""}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={arquivados} onChange={(e) => setArquivados(e.target.checked)} className="size-4 accent-[#347796]" />
                Arquivadas provisoriamente{grupoAtual ? ` (${grupoAtual.arquivadoProvisoriamente})` : ""}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={exClientes} onChange={(e) => setExClientes(e.target.checked)} className="size-4 accent-[#347796]" />
                Encerradas (ex-cliente){grupoAtual ? ` (${grupoAtual.exCliente})` : ""}
                <span className="text-xs text-muted-foreground">— as do cliente que saiu, para a renúncia</span>
              </label>
            </fieldset>
            <div className="space-y-1.5">
              <label htmlFor="so-estes-processos" className="text-xs font-medium text-muted-foreground">
                Só estes processos (opcional)
              </label>
              <Textarea
                id="so-estes-processos"
                value={processosTexto}
                onChange={(e) => setProcessosTexto(e.target.value)}
                rows={3}
                placeholder="Cole os números (CNJ), um por linha ou como vierem da planilha. Em branco, entram todas as pastas do grupo nas situações marcadas."
              />
              {cnjs.length ? <p className="text-xs text-muted-foreground">{cnjs.length} processo(s) informado(s): entram só as pastas deles, nas situações marcadas.</p> : null}
            </div>
          </div>
        </Bloco>

        <Bloco
          titulo={exigeAnexo ? "Anexos da petição" : "Anexos da petição (opcional)"}
          descricao={`${exigeAnexo ? "O documento que acompanha a petição" : "Este modelo não exige anexo; se houver documento para juntar"} (substabelecimento, notificação da renúncia…), em PDF, até ${LIMITE_ARQUIVO_MB} MB cada. No texto da peça, viram DOC1, DOC2…`}
          acao={
            <Button variant="outline" size="sm" onClick={() => entradaArquivo.current?.click()}>
              <FileUp />
              Anexar PDF
            </Button>
          }
        >
          <input ref={entradaArquivo} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => void adicionarAnexos(e.target.files)} />
          {anexos.length === 0 ? (
            <button
              type="button"
              onClick={() => entradaArquivo.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void adicionarAnexos(e.dataTransfer.files);
              }}
              className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-[#3e84a8]/35 bg-[#f6fafb] px-4 py-6 text-sm text-muted-foreground hover:border-[#47cdd0] hover:bg-[#f2fbfb]"
            >
              <Paperclip className="size-5 text-[#3e84a8]" aria-hidden />
              Arraste o PDF aqui ou clique para escolher
            </button>
          ) : (
            <ul className="divide-y divide-[#e6eef0] rounded-md border border-[#e6eef0]">
              {anexos.map((a, i) => (
                <li key={a.chave} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">DOC{i + 1}</span>
                  <FileText className="size-4 shrink-0 text-[#3e84a8]" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{a.nome}</span>
                    <span className={cn("block text-xs", a.erro ? "text-red-700" : "text-muted-foreground")}>
                      {a.erro ?? (a.path ? tamanhoLegivel(a.tamanho) : "Enviando…")}
                    </span>
                  </span>
                  {!a.path && !a.erro ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Enviando" /> : null}
                  <Button variant="ghost" size="icon-xs" aria-label={`Tirar ${a.nome}`} onClick={() => setAnexos((atual) => atual.filter((x) => x.chave !== a.chave))}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Bloco>

        <Bloco titulo="Observação" descricao="Opcional: o que o jurídico e a controladoria precisam saber (prazo, orientação do cliente…).">
          <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} maxLength={2000} placeholder="Ex.: renúncia pedida pelo cliente em 01/12; manter os processos de execução." />
        </Bloco>

        {grupo ? (
          <Bloco
            titulo="Processos que entram"
            descricao="Cada advogado responsável no VIOS vai dizer, na Conferência jurídico, quais recebem a mala direta."
            acao={pastas ? <Selo tom="marca" titulo={totalDePastas > pastas.length ? `${totalDePastas} pastas no VIOS: as do mesmo CNJ viram um processo só` : undefined}>{pastas.length} {pastas.length === 1 ? "processo" : "processos"}</Selo> : null}
          >
            {lendoPastas && !pastas ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Lendo as pastas no SIOE…
              </p>
            ) : erroPastas ? (
              <Aviso tom="erro">{erroPastas}</Aviso>
            ) : pastas ? (
              <div className="space-y-4">
                {fora.length ? (
                  <Aviso tom="alerta" titulo={`${fora.length} processo(s) informado(s) não entra(m)`}>
                    <ul className="space-y-1">
                      {fora.map((f) => (
                        <li key={f.cnj}>
                          <span className="font-mono">{f.cnj}</span>: {f.motivo}
                        </li>
                      ))}
                    </ul>
                  </Aviso>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {(["jusbr", "eproc", "manual"] as const).map((rota) =>
                    porRota.get(rota) ? (
                      <Selo key={rota} tom={rota === "manual" ? "alerta" : "neutro"} titulo={rota === "manual" ? "Sem CNJ ou sistema fora do Jus.br (Projudi, físico…): a controladoria protocola à mão" : undefined}>
                        {ROTULO_ROTA[rota]}: {porRota.get(rota)}
                      </Selo>
                    ) : null
                  )}
                </div>
                <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  {porResponsavel.map(([nome, n]) => (
                    <li key={nome} className="flex items-center justify-between gap-3 border-b border-dashed border-[#e6eef0] py-1">
                      <span className="truncate">{nome}</span>
                      <span className="tabular-nums text-muted-foreground">{n}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Bloco>
        ) : null}
      </div>

      <aside className="min-w-0 xl:sticky xl:top-20 xl:self-start">
        <section aria-label="Prévia da peça" className="rounded-lg border border-[#dce9eb] bg-white p-4 shadow-[0_1px_2px_rgba(3,32,47,0.05)] sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="text-base font-semibold text-foreground">Prévia</h2>
              {gerandoPrevia && previa ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Atualizando a prévia" /> : null}
            </div>
            {pastas && pastas.length > 0 ? (
              <div className="flex min-w-0 items-center gap-1">
                <Button variant="ghost" size="icon-sm" aria-label="Processo anterior" onClick={() => setIndice((i) => (i - 1 + pastas.length) % pastas.length)}>
                  <ChevronLeft />
                </Button>
                <span className="max-w-72 truncate text-sm text-muted-foreground" title={`${pastaAtual?.cnj ?? ""} · ${pastaAtual?.cliente ?? ""}`}>
                  {indice + 1}/{pastas.length} · {pastaAtual?.cnj ?? `CI ${pastaAtual?.ci}`}
                </span>
                <Button variant="ghost" size="icon-sm" aria-label="Próximo processo" onClick={() => setIndice((i) => (i + 1) % pastas.length)}>
                  <ChevronRight />
                </Button>
              </div>
            ) : null}
          </div>

          <div className="min-h-[24rem] rounded-md border border-[#e8f0f1] bg-[#f6fafb] p-3">
            {!modeloId ? (
              <div className="flex h-96 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
                <FileText className="size-6 text-[#3e84a8]" aria-hidden />
                Escolha o modelo para ver a peça.
              </div>
            ) : erroPrevia ? (
              <div className="flex h-96 flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertCircle className={cn("size-6", erroPrevia.semConversor ? "text-amber-600" : "text-destructive")} />
                <p className="text-sm text-foreground">{erroPrevia.mensagem}</p>
                <Button variant="outline" size="sm" onClick={() => void baixarDocx()}>
                  <Download />
                  Baixar o .docx preenchido
                </Button>
              </div>
            ) : previa ? (
              <PdfPaginas bytes={previa} rotulo="Prévia da peça" onErro={() => setErroPrevia({ mensagem: "Não foi possível mostrar a prévia.", semConversor: false })} />
            ) : (
              <div className="flex h-96 items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Gerando a prévia…
              </div>
            )}
          </div>
          {previa ? (
            <div className="mt-2 flex flex-wrap gap-3">
              <button type="button" onClick={() => abrirPdf(previa)} className="inline-flex items-center gap-1 text-sm text-[#347796] hover:underline">
                <ExternalLink className="size-3.5" />
                Abrir em outra aba
              </button>
              <button type="button" onClick={() => void baixarDocx()} className="inline-flex items-center gap-1 text-sm text-[#347796] hover:underline">
                <Download className="size-3.5" />
                Baixar .docx
              </button>
            </div>
          ) : null}
          {pastaAtual ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {pastaAtual.cliente ?? "—"} · {pastaAtual.advogadoResponsavel ?? "sem responsável"} · {pastaAtual.situacao ?? ""}
            </p>
          ) : null}

          <div className="mt-4 border-t border-[#e8f0f1] pt-4">
            {pendencias.length > 0 ? (
              <ul className="mb-3 space-y-1 text-sm text-muted-foreground">
                {pendencias.map((p) => (
                  <li key={p} className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                    {p}
                  </li>
                ))}
              </ul>
            ) : null}
            {erroEnvio ? <Aviso tom="erro" className="mb-3">{erroEnvio}</Aviso> : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void pedir()} disabled={pendencias.length > 0 || enviando}>
                {enviando ? <Loader2 className="animate-spin" /> : <Send />}
                Pedir mala direta
              </Button>
              {modeloAtual && pastas ? (
                <span className="text-sm text-muted-foreground">
                  {modeloAtual.nome} em até {pastas.length} processo(s)
                </span>
              ) : null}
            </div>
          </div>
        </section>
      </aside>
    </div>
  );
}
