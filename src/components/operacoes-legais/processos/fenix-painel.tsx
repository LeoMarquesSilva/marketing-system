"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowUp, BookOpenText, Check, Copy, FileText, History, LoaderCircle, MessageSquarePlus, Search, Square, Trash2, TriangleAlert, X } from "lucide-react";
import { authFetch } from "@/lib/auth-fetch";
import { separarCitacoes, type DocumentoDaFenix, type TrechoDaResposta } from "@/lib/processos/fenix";
import type { ConversaDaFenix, MensagemDaFenix, MetadadosDaResposta, PainelDaFenix } from "@/lib/processos/fenix-server";
import { cn } from "@/lib/utils";
import { abrirAutos, formatarDataHora, mensagemDeErro, processosApi } from "./processos-api";

const LOGO = "/fenix.png";

type Metadados = MetadadosDaResposta & { ferramentas?: MensagemDaFenix["ferramentas"] };
type Mensagem = UIMessage<Metadados>;

/** Erro da rota chega como o corpo JSON em texto: mostra só a mensagem. */
function textoDoErro(erro: Error | undefined): string {
  if (!erro) return "";
  try {
    const corpo = JSON.parse(erro.message) as { error?: string };
    if (corpo?.error) return corpo.error;
  } catch {
    // não era JSON
  }
  return erro.message || "A Fenix não conseguiu responder agora.";
}

function textoDaMensagem(mensagem: Mensagem): string {
  return mensagem.parts
    .filter((parte): parte is { type: "text"; text: string } => parte.type === "text")
    .map((parte) => parte.text)
    .join("\n\n");
}

/* ---------------------------------------------------------------- texto da resposta */

/** **negrito** dentro de um trecho de texto. */
function comNegrito(texto: string): ReactNode[] {
  return texto.split(/(\*\*[^*\n]+\*\*)/g).map((pedaco, indice) =>
    /^\*\*[^*]+\*\*$/.test(pedaco) ? (
      <strong key={indice} className="font-semibold text-slate-900">
        {pedaco.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={indice}>{pedaco}</Fragment>
    )
  );
}

function Citacao({ trecho, documentos }: { trecho: Extract<TrechoDaResposta, { tipo: "citacao" }>; documentos: DocumentoDaFenix[] }) {
  const [erro, setErro] = useState("");
  return (
    <span className="inline-flex flex-wrap gap-1 align-baseline">
      {trecho.ficha ? <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-px text-[11px] font-medium text-slate-500">ficha</span> : null}
      {trecho.citacoes.map((citacao) => {
        const documento = documentos.find((doc) => doc.numero === citacao.documento);
        const rotulo = `doc ${citacao.documento} · p. ${citacao.pagina}${citacao.ate ? `–${citacao.ate}` : ""}`;
        if (!documento) {
          return (
            <span key={rotulo} title="Documento não encontrado neste processo" className="rounded border border-amber-200 bg-amber-50 px-1.5 py-px text-[11px] font-medium text-amber-800">
              {rotulo}
            </span>
          );
        }
        return (
          <button
            key={rotulo}
            type="button"
            title={erro || `Abrir ${documento.nome} na página ${citacao.pagina}`}
            onClick={() => void abrirAutos(documento.id, citacao.pagina).catch((falha: unknown) => setErro(mensagemDeErro(falha)))}
            className="rounded border border-[#d9c48a] bg-[#fbf6e6] px-1.5 py-px text-[11px] font-semibold text-[#7a5b12] hover:bg-[#f5ebc8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            {rotulo}
          </button>
        );
      })}
    </span>
  );
}

function Linha({ texto, documentos }: { texto: string; documentos: DocumentoDaFenix[] }) {
  return (
    <>
      {separarCitacoes(texto).map((trecho, indice) =>
        trecho.tipo === "texto" ? <Fragment key={indice}>{comNegrito(trecho.texto)}</Fragment> : <Citacao key={indice} trecho={trecho} documentos={documentos} />
      )}
    </>
  );
}

/** Markdown simples da resposta: parágrafos, listas com "- " ou "1. ", títulos com "#" e negrito; citações viram links. */
function TextoDaFenix({ texto, documentos }: { texto: string; documentos: DocumentoDaFenix[] }) {
  const blocos: ReactNode[] = [];
  let lista: { ordenada: boolean; itens: string[] } | null = null;
  const fecharLista = () => {
    if (!lista) return;
    const { ordenada, itens } = lista;
    const Tag = ordenada ? "ol" : "ul";
    blocos.push(
      <Tag key={blocos.length} className={cn("space-y-1 pl-5", ordenada ? "list-decimal" : "list-disc")}>
        {itens.map((item, indice) => (
          <li key={indice}>
            <Linha texto={item} documentos={documentos} />
          </li>
        ))}
      </Tag>
    );
    lista = null;
  };
  for (const bruta of texto.split("\n")) {
    const linha = bruta.trimEnd();
    const item = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(linha);
    if (item) {
      const ordenada = Boolean(item[1]);
      if (lista && lista.ordenada !== ordenada) fecharLista();
      lista ??= { ordenada, itens: [] };
      lista.itens.push(item[2]);
      continue;
    }
    fecharLista();
    if (!linha.trim()) continue;
    const titulo = /^#{1,6}\s+(.*)$/.exec(linha);
    blocos.push(
      titulo ? (
        <p key={blocos.length} className="font-semibold text-slate-900">
          <Linha texto={titulo[1]} documentos={documentos} />
        </p>
      ) : (
        <p key={blocos.length}>
          <Linha texto={linha} documentos={documentos} />
        </p>
      )
    );
  }
  fecharLista();
  return <div className="space-y-2 text-[13.5px] leading-relaxed text-slate-700">{blocos}</div>;
}

/* ---------------------------------------------------------------- ferramentas usadas */

function descreverFerramenta(nome: string, entrada: Record<string, unknown> | undefined): { icone: typeof Search; texto: string } {
  if (nome === "ler_paginas") {
    const de = Number(entrada?.de);
    const ate = Number(entrada?.ate);
    return { icone: BookOpenText, texto: `Leu doc ${entrada?.documento ?? "?"}, p. ${Number.isFinite(de) ? de : "?"}${Number.isFinite(ate) && ate > de ? `–${ate}` : ""}` };
  }
  const consulta = typeof entrada?.consulta === "string" ? entrada.consulta : "";
  return { icone: Search, texto: `Buscou “${consulta}”${entrada?.documento ? ` no doc ${entrada.documento}` : " nos autos"}` };
}

function Ferramentas({ itens, trabalhando }: { itens: { nome: string; entrada?: Record<string, unknown> }[]; trabalhando: boolean }) {
  if (!itens.length) return null;
  return (
    <details className="group text-[11.5px] text-slate-500" open={trabalhando}>
      <summary className="cursor-pointer select-none list-none font-medium hover:text-slate-700">
        {trabalhando ? <LoaderCircle className="mr-1 inline size-3 animate-spin" aria-hidden /> : null}
        Consultou os autos {itens.length} {itens.length === 1 ? "vez" : "vezes"}
        <span className="ml-1 group-open:hidden">· ver</span>
      </summary>
      <ul className="mt-1 space-y-0.5 border-l border-slate-200 pl-2.5">
        {itens.map((item, indice) => {
          const { icone: Icone, texto } = descreverFerramenta(item.nome, item.entrada);
          return (
            <li key={indice} className="flex items-start gap-1.5">
              <Icone className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">{texto}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function ferramentasDaMensagem(mensagem: Mensagem): { nome: string; entrada?: Record<string, unknown> }[] {
  const salvas = mensagem.metadata?.ferramentas;
  if (salvas?.length) return salvas.map((item) => ({ nome: item.ferramenta, entrada: item.entrada }));
  return mensagem.parts
    .filter((parte) => parte.type.startsWith("tool-"))
    .map((parte) => ({ nome: parte.type.slice(5), entrada: (parte as { input?: Record<string, unknown> }).input }));
}

function BotaoCopiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(texto).then(() => {
          setCopiado(true);
          window.setTimeout(() => setCopiado(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] text-slate-400 hover:bg-slate-100 hover:text-slate-600"
    >
      {copiado ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
      {copiado ? "Copiado" : "Copiar"}
    </button>
  );
}

/* ---------------------------------------------------------------- painel */

/**
 * Fenix IA na ficha do processo: aba na lateral direita (como no SIOE) que abre o chat. A Fenix já recebe a ficha
 * inteira e busca nos autos; cada afirmação sobre os autos vem com a página, que abre o PDF ali mesmo.
 */
export function FenixNaFicha({ processoId }: { processoId: string }) {
  const [aberto, setAberto] = useState(false);
  // No <body>: o <main> do app isola as camadas e a barra de cima ficaria por cima do painel.
  const noNavegador = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  if (!noNavegador) return null;
  return createPortal(
    <>
      {!aberto ? (
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="group fixed right-0 top-1/2 z-40 flex -translate-y-1/2 items-center gap-2 rounded-l-2xl border border-r-0 border-white/10 bg-[#101f2e] py-2.5 pl-2.5 pr-2 text-white shadow-lg shadow-slate-900/20 transition-all hover:pl-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          aria-label="Fenix IA: conversar sobre este processo"
          title="Fenix IA: pergunte sobre este processo e os autos"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO} alt="" className="size-7 object-contain" />
          <span className="max-w-0 overflow-hidden whitespace-nowrap text-sm font-semibold opacity-0 transition-all duration-200 group-hover:max-w-[6rem] group-hover:opacity-100 group-focus-visible:max-w-[6rem] group-focus-visible:opacity-100">
            Fenix IA
          </span>
        </button>
      ) : null}
      {aberto ? <PainelFenix processoId={processoId} onFechar={() => setAberto(false)} /> : null}
    </>,
    document.body
  );
}

function PainelFenix({ processoId, onFechar }: { processoId: string; onFechar: () => void }) {
  const [painel, setPainel] = useState<PainelDaFenix | null>(null);
  const [erroPainel, setErroPainel] = useState("");
  const [preparando, setPreparando] = useState(false);
  const [avisoPreparo, setAvisoPreparo] = useState("");
  const [vendoHistorico, setVendoHistorico] = useState(false);
  const [carregandoConversa, setCarregandoConversa] = useState(false);
  const [conversaSomenteLeitura, setConversaSomenteLeitura] = useState(false);
  const [texto, setTexto] = useState("");
  const conversaRef = useRef<string | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);

  const transporte = useMemo(
    () =>
      new DefaultChatTransport<Mensagem>({
        api: `/api/operacoes-legais/processos/${processoId}/fenix`,
        fetch: authFetch as typeof fetch,
        prepareSendMessagesRequest: ({ messages }) => ({
          body: { pergunta: textoDaMensagem(messages[messages.length - 1]), conversaId: conversaRef.current },
        }),
      }),
    [processoId]
  );
  const { messages, setMessages, sendMessage, status, stop, error, clearError } = useChat<Mensagem>({
    transport: transporte,
    onFinish: () => void recarregarPainel(),
  });
  const ocupado = status === "submitted" || status === "streaming";

  const recarregarPainel = useCallback(async () => {
    try {
      const resposta = await processosApi.get<{ fenix: PainelDaFenix }>(`/${processoId}/fenix`);
      setPainel(resposta.fenix);
      setErroPainel("");
      return resposta.fenix;
    } catch (falha) {
      setErroPainel(mensagemDeErro(falha));
      return null;
    }
  }, [processoId]);

  // Ao abrir: carrega as conversas e deixa pesquisáveis os PDFs lidos antes da Fenix existir.
  useEffect(() => {
    let ativo = true;
    void (async () => {
      const carregado = await recarregarPainel();
      if (!ativo || !carregado) return;
      if (!carregado.documentos.some((doc) => !doc.pesquisavel && !doc.arquivoRemovido)) return;
      setPreparando(true);
      try {
        const resposta = await processosApi.post<{ preparo: { documentos: DocumentoDaFenix[]; pendentes: number; avisos: string[] } }>(`/${processoId}/fenix/preparar`);
        if (!ativo) return;
        setPainel((atual) => (atual ? { ...atual, documentos: resposta.preparo.documentos } : atual));
        setAvisoPreparo(resposta.preparo.avisos.join(" "));
      } catch (falha) {
        if (ativo) setAvisoPreparo(mensagemDeErro(falha));
      } finally {
        if (ativo) setPreparando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [processoId, recarregarPainel]);

  // A conversa nova ganha id na primeira resposta (metadados do stream).
  useEffect(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const id = messages[i].metadata?.conversaId;
      if (id) {
        conversaRef.current = id;
        break;
      }
    }
  }, [messages]);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") onFechar();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [onFechar]);

  function novaConversa() {
    if (ocupado) void stop();
    conversaRef.current = null;
    setConversaSomenteLeitura(false);
    setMessages([]);
    clearError();
    setVendoHistorico(false);
    campoRef.current?.focus();
  }

  async function abrirConversa(conversa: ConversaDaFenix) {
    if (ocupado) void stop();
    setCarregandoConversa(true);
    clearError();
    try {
      const resposta = await processosApi.get<{ mensagens: MensagemDaFenix[] }>(`/${processoId}/fenix/conversas/${conversa.id}`);
      conversaRef.current = conversa.id;
      setConversaSomenteLeitura(!conversa.minha);
      setMessages(
        resposta.mensagens.map((mensagem) => ({
          id: mensagem.id,
          role: mensagem.papel,
          parts: [{ type: "text", text: mensagem.texto }],
          metadata: { conversaId: conversa.id, ferramentas: mensagem.ferramentas },
        }))
      );
      setVendoHistorico(false);
    } catch (falha) {
      setErroPainel(mensagemDeErro(falha));
    } finally {
      setCarregandoConversa(false);
    }
  }

  async function excluir(conversa: ConversaDaFenix) {
    if (!window.confirm(`Excluir a conversa “${conversa.titulo}”? Não dá para desfazer.`)) return;
    try {
      await processosApi.del(`/${processoId}/fenix/conversas/${conversa.id}`);
      if (conversaRef.current === conversa.id) novaConversa();
      await recarregarPainel();
    } catch (falha) {
      setErroPainel(mensagemDeErro(falha));
    }
  }

  function perguntar(pergunta: string) {
    const limpa = pergunta.trim();
    if (!limpa || ocupado || conversaSomenteLeitura) return;
    clearError();
    setTexto("");
    void sendMessage({ text: limpa });
  }

  const documentos = painel?.documentos ?? [];
  const pesquisaveis = documentos.filter((doc) => doc.pesquisavel && doc.leitura !== "sem_texto").length;
  const ultima = messages[messages.length - 1];
  const esperandoResposta = ocupado && (!ultima || ultima.role === "user");

  return (
    <aside aria-label="Fenix IA" className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-slate-200 bg-white shadow-2xl sm:w-[440px]">
      <header className="flex items-center gap-3 bg-[#101f2e] px-4 py-3 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO} alt="" className="size-9 object-contain" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold leading-tight">Fenix IA</h2>
          <p className="truncate text-xs text-white/60">Conversa sobre este processo, com os autos</p>
        </div>
        <button
          type="button"
          onClick={() => setVendoHistorico((atual) => !atual)}
          className={cn("rounded-md p-1.5 text-white/70 hover:bg-white/10 hover:text-white", vendoHistorico && "bg-white/15 text-white")}
          aria-label="Conversas anteriores"
          title="Conversas anteriores"
        >
          <History className="size-4" />
        </button>
        <button type="button" onClick={novaConversa} className="rounded-md p-1.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Nova conversa" title="Nova conversa">
          <MessageSquarePlus className="size-4" />
        </button>
        <button type="button" onClick={onFechar} className="rounded-md p-1.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Fechar a Fenix" title="Fechar (Esc)">
          <X className="size-4" />
        </button>
      </header>

      {preparando ? (
        <p className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[12.5px] text-amber-900">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Preparando o texto dos autos para a busca (só na primeira vez)…
        </p>
      ) : null}

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {erroPainel ? (
          <p className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {erroPainel}
          </p>
        ) : null}

        {vendoHistorico ? (
          <Historico conversas={painel?.conversas ?? []} atual={conversaRef.current} onAbrir={(conversa) => void abrirConversa(conversa)} onExcluir={(conversa) => void excluir(conversa)} />
        ) : carregandoConversa ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> Abrindo a conversa…
          </p>
        ) : !messages.length ? (
          <Inicio painel={painel} pesquisaveis={pesquisaveis} avisoPreparo={avisoPreparo} onPerguntar={perguntar} desligado={ocupado || !painel?.iaConfigurada} />
        ) : (
          <div className="space-y-5">
            {messages.map((mensagem) => {
              const conteudo = textoDaMensagem(mensagem);
              if (mensagem.role === "user") {
                return (
                  <div key={mensagem.id} className="flex justify-end">
                    <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#101f2e] px-3.5 py-2 text-[13.5px] text-white">{conteudo}</p>
                  </div>
                );
              }
              const trabalhando = ocupado && mensagem.id === ultima?.id;
              return (
                <div key={mensagem.id} className="flex gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={LOGO} alt="" className="mt-0.5 size-6 shrink-0 object-contain" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Ferramentas itens={ferramentasDaMensagem(mensagem)} trabalhando={trabalhando} />
                    {conteudo ? <TextoDaFenix texto={conteudo} documentos={documentos} /> : trabalhando ? <p className="text-[13px] text-slate-400">Consultando os autos…</p> : null}
                    {conteudo && !trabalhando ? <BotaoCopiar texto={conteudo} /> : null}
                  </div>
                </div>
              );
            })}
            {esperandoResposta ? (
              <div className="flex items-center gap-2.5 text-[13px] text-slate-400">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={LOGO} alt="" className="size-6 object-contain" />
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Lendo a ficha e os autos…
              </div>
            ) : null}
            {error ? (
              <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {textoDoErro(error)}
              </p>
            ) : null}
            <div ref={fimRef} />
          </div>
        )}
      </div>

      <footer className="border-t border-slate-200 bg-slate-50 px-3 py-3">
        {conversaSomenteLeitura ? (
          <p className="px-1 text-center text-[12px] text-slate-500">Conversa de outra pessoa: só leitura. Comece uma nova para perguntar.</p>
        ) : (
          <form
            onSubmit={(evento) => {
              evento.preventDefault();
              perguntar(texto);
            }}
            className="flex items-end gap-2"
          >
            <textarea
              ref={campoRef}
              value={texto}
              onChange={(evento) => setTexto(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === "Enter" && !evento.shiftKey && !evento.nativeEvent.isComposing) {
                  evento.preventDefault();
                  perguntar(texto);
                }
              }}
              rows={2}
              maxLength={4000}
              placeholder={painel && !painel.iaConfigurada ? "A chave da IA não está configurada no servidor." : "Pergunte sobre o processo ou os autos…"}
              disabled={Boolean(painel && !painel.iaConfigurada)}
              className="max-h-40 min-h-[2.75rem] flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13.5px] text-slate-800 placeholder:text-slate-400 focus-visible:border-[#101f2e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 disabled:opacity-60"
            />
            {ocupado ? (
              <button type="button" onClick={() => void stop()} className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300" aria-label="Parar">
                <Square className="size-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!texto.trim() || Boolean(painel && !painel.iaConfigurada)}
                className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#101f2e] text-white hover:bg-[#1a3046] disabled:opacity-40"
                aria-label="Enviar"
              >
                <ArrowUp className="size-4" />
              </button>
            )}
          </form>
        )}
        <p className="mt-1.5 text-center text-[10.5px] text-slate-400">A Fenix cita a página dos autos; confira antes de usar. A decisão é sempre do advogado.</p>
      </footer>
    </aside>
  );
}

function Inicio({
  painel,
  pesquisaveis,
  avisoPreparo,
  onPerguntar,
  desligado,
}: {
  painel: PainelDaFenix | null;
  pesquisaveis: number;
  avisoPreparo: string;
  onPerguntar: (pergunta: string) => void;
  desligado: boolean;
}) {
  if (!painel) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin" aria-hidden /> Carregando…
      </p>
    );
  }
  const documentos = painel.documentos;
  return (
    <div className="space-y-4 text-sm text-slate-600">
      <p>
        A Fenix já conhece a ficha deste processo ({painel.trabalhista ? "contrato, pedidos, decisões, prescrição, risco" : "títulos, citações, pedidos, bens"}, partes, andamentos e acordos) e
        busca nos autos para responder, sempre com a página.
      </p>
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Autos disponíveis</p>
        {documentos.length ? (
          <ul className="mt-1 space-y-0.5 text-[12.5px]">
            {documentos.map((doc) => (
              <li key={doc.id} className="flex items-start gap-1.5">
                <FileText className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden />
                <span className="min-w-0 break-words">
                  <span className="font-medium text-slate-700">doc {doc.numero}</span> · {doc.nome}
                  {doc.paginas ? ` · ${doc.paginas} p.` : ""}
                  {doc.leitura === "sem_texto" ? " · sem texto (digitalizado)" : !doc.pesquisavel ? (doc.arquivoRemovido ? " · PDF descartado" : " · preparando") : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[12.5px]">Nenhum PDF dos autos neste processo: a Fenix responde só com a ficha. Peça os autos ao robô no painel “Autos”.</p>
        )}
        {documentos.length && !pesquisaveis ? <p className="mt-1 text-[12px] text-amber-700">Nenhum documento tem texto pesquisável ainda.</p> : null}
        {avisoPreparo ? <p className="mt-1 text-[12px] text-amber-700">{avisoPreparo}</p> : null}
      </div>
      {!painel.iaConfigurada ? <p className="text-[12.5px] text-red-700">A chave da OpenAI não está configurada no servidor: a Fenix não responde.</p> : null}
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Sugestões</p>
        <div className="flex flex-wrap gap-1.5">
          {painel.sugestoes.map((sugestao) => (
            <button
              key={sugestao}
              type="button"
              disabled={desligado}
              onClick={() => onPerguntar(sugestao)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[12.5px] text-slate-700 shadow-sm hover:border-[#d9c48a] hover:bg-[#fbf6e6] disabled:opacity-50"
            >
              {sugestao}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Historico({
  conversas,
  atual,
  onAbrir,
  onExcluir,
}: {
  conversas: ConversaDaFenix[];
  atual: string | null;
  onAbrir: (conversa: ConversaDaFenix) => void;
  onExcluir: (conversa: ConversaDaFenix) => void;
}) {
  if (!conversas.length) return <p className="text-sm text-slate-500">Nenhuma conversa neste processo ainda.</p>;
  return (
    <ul className="space-y-1.5">
      {conversas.map((conversa) => (
        <li key={conversa.id} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2", conversa.id === atual ? "border-[#d9c48a] bg-[#fbf6e6]" : "border-slate-200 bg-white hover:bg-slate-50")}>
          <button type="button" onClick={() => onAbrir(conversa)} className="min-w-0 flex-1 text-left">
            <p className="truncate text-[13px] font-medium text-slate-800">{conversa.titulo}</p>
            <p className="text-[11px] text-slate-400">
              {formatarDataHora(conversa.atualizadoEm)}
              {!conversa.minha && conversa.usuarioNome ? ` · ${conversa.usuarioNome}` : ""}
            </p>
          </button>
          {conversa.minha ? (
            <button type="button" onClick={() => onExcluir(conversa)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Excluir a conversa ${conversa.titulo}`}>
              <Trash2 className="size-3.5" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
