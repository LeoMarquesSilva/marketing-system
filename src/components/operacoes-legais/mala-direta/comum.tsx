"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, LoaderCircle } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { canSeeMalaDiretaPath } from "@/lib/access-control";
import { authFetch } from "@/lib/auth-fetch";
import { ROTULO_PROTOCOLO, ROTULO_STATUS_LOTE, type StatusLote, type StatusProtocolo } from "@/lib/mala-direta/tipos";
import { supabase } from "@/utils/supabase/client";
import { Selo, type TomSelo } from "../vistagem/ui";

/* ------------------------------------------------------------------ API */

export const BASE_MALA = "/api/operacoes-legais/mala-direta";
export const ROTA_MALA = "/operacoes-legais/mala-direta";

async function ler<T>(resposta: Response): Promise<T> {
  const corpo = (await resposta.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!resposta.ok) throw new Error(corpo?.error ?? "Não foi possível concluir a operação.");
  return corpo as T;
}

function comCorpo(metodo: string, corpo?: unknown): RequestInit {
  return { method: metodo, headers: corpo === undefined ? undefined : { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) };
}

export const malaApi = {
  get: async <T,>(caminho = "") => ler<T>(await authFetch(`${BASE_MALA}${caminho}`)),
  post: async <T,>(caminho: string, corpo?: unknown) => ler<T>(await authFetch(`${BASE_MALA}${caminho}`, comCorpo("POST", corpo ?? {}))),
  patch: async <T,>(caminho: string, corpo: unknown) => ler<T>(await authFetch(`${BASE_MALA}${caminho}`, comCorpo("PATCH", corpo))),
  /** Um arquivo (PDF ou .docx) gerado pelo servidor. */
  arquivo: async (caminho: string, corpo?: unknown): Promise<{ bytes: Uint8Array; tipo: string }> => {
    const resposta = await authFetch(`${BASE_MALA}${caminho}`, corpo === undefined ? undefined : comCorpo("POST", corpo));
    if (!resposta.ok) {
      const erro = (await resposta.json().catch(() => null)) as { error?: string } | null;
      throw Object.assign(new Error(erro?.error ?? "Não foi possível gerar o arquivo."), { status: resposta.status });
    }
    return { bytes: new Uint8Array(await resposta.arrayBuffer()), tipo: resposta.headers.get("Content-Type") ?? "" };
  },
};

export function mensagemDeErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : "Não foi possível concluir a operação.";
}

/** Sobe um arquivo direto ao armazenamento (o corpo da Vercel não aguenta anexos grandes) e devolve o caminho. */
export async function enviarArquivo(tipo: "anexo" | "comprovante" | "modelo", arquivo: File): Promise<string> {
  const envio = await malaApi.post<{ bucket: string; path: string; token: string }>("/arquivos", { tipo, nome: arquivo.name, tamanho: arquivo.size });
  const contentType = tipo === "modelo" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf";
  const { error } = await supabase.storage.from(envio.bucket).uploadToSignedUrl(envio.path, envio.token, arquivo, { contentType });
  if (error) throw new Error(`Não foi possível enviar ${arquivo.name}: ${error.message}`);
  return envio.path;
}

export function baixar(bytes: Uint8Array, tipo: string, nome: string): void {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function abrirPdf(bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: "application/pdf" }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/* ------------------------------------------------------------------ acesso */

export function AcessoMalaDireta({ children }: { children: ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const caminho = usePathname();
  const permitido = Boolean(user) && canSeeMalaDiretaPath(profile, caminho);
  useEffect(() => {
    if (!loading && !permitido) router.replace("/");
  }, [loading, permitido, router]);
  if (loading || !permitido) {
    return (
      <div className="flex min-h-[48vh] items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-label="Carregando" />
      </div>
    );
  }
  return <>{children}</>;
}

/* ------------------------------------------------------------------ datas e selos */

const FUSO_MS = 3 * 60 * 60 * 1000;

export function quando(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(Date.parse(iso) - FUSO_MS).toISOString();
  return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)} às ${t.slice(11, 16)}`;
}

export function dataCurta(valor: string | null | undefined): string {
  if (!valor) return "—";
  const dia = valor.length === 10 ? valor : new Date(Date.parse(valor) - FUSO_MS).toISOString().slice(0, 10);
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
}

const TOM_STATUS: Record<StatusLote, TomSelo> = { conferencia: "alerta", validacao: "marca", validado: "escuro", concluido: "sucesso", cancelado: "neutro" };

export function SeloStatusLote({ status }: { status: StatusLote }) {
  return <Selo tom={TOM_STATUS[status]}>{ROTULO_STATUS_LOTE[status]}</Selo>;
}

const TOM_PROTOCOLO: Record<StatusProtocolo, TomSelo> = {
  aguardando: "neutro",
  fila: "marca",
  protocolando: "marca",
  rascunho: "alerta",
  protocolada: "sucesso",
  juntada: "sucesso",
  recusada: "perigo",
  erro: "perigo",
  manual: "sucesso",
};

export function SeloProtocolo({ status }: { status: StatusProtocolo }) {
  return <Selo tom={TOM_PROTOCOLO[status]}>{ROTULO_PROTOCOLO[status]}</Selo>;
}

/** Barra fina de andamento (respondidos, peças, protocolos). */
export function Andamento({ feito, total, tom = "marca", rotulo }: { feito: number; total: number; tom?: "marca" | "sucesso"; rotulo?: string }) {
  const pct = total > 0 ? Math.round((feito / total) * 100) : 0;
  return (
    <div className="min-w-0" title={rotulo ?? `${feito} de ${total}`}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e6eef0]">
        <div className={tom === "sucesso" ? "h-full bg-emerald-500" : "h-full bg-[#347796]"} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs tabular-nums text-muted-foreground">
        {feito} de {total}
        {rotulo ? ` ${rotulo}` : ""}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ prévia de PDF (todas as páginas) */

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;

function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    return pdfjs;
  });
  return pdfjsPromise;
}

/** As páginas do PDF (até 6) uma embaixo da outra, no lugar do leitor do navegador (que não abre igual em todos). */
export function PdfPaginas({ bytes, rotulo, onErro }: { bytes: Uint8Array | null; rotulo: string; onErro?: (erro: unknown) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(0);
  const [imagens, setImagens] = useState<string[]>([]);
  const onErroRef = useRef(onErro);
  useEffect(() => {
    onErroRef.current = onErro;
  });

  useEffect(() => {
    const elemento = containerRef.current;
    if (!elemento) return;
    const observador = new ResizeObserver(([entrada]) => setLargura(Math.round(entrada.contentRect.width)));
    observador.observe(elemento);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    if (!bytes || largura === 0) return;
    let cancelado = false;
    let destruir: (() => void) | null = null;
    (async () => {
      const pdfjs = await loadPdfJs();
      const tarefa = pdfjs.getDocument({ data: bytes.slice() });
      destruir = () => void tarefa.destroy();
      const doc = await tarefa.promise;
      const saida: string[] = [];
      for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
        const pagina = await doc.getPage(n);
        if (cancelado) return;
        const escala = (largura / pagina.getViewport({ scale: 1 }).width) * (window.devicePixelRatio || 1);
        const viewport = pagina.getViewport({ scale: escala });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await pagina.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
        saida.push(canvas.toDataURL("image/png"));
      }
      if (!cancelado) setImagens(saida);
    })().catch((erro: unknown) => {
      if (!cancelado) onErroRef.current?.(erro);
    });
    return () => {
      cancelado = true;
      destruir?.();
    };
  }, [bytes, largura]);

  return (
    <div ref={containerRef} className="w-full space-y-3">
      {bytes
        ? imagens.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt={`${rotulo} · página ${i + 1}`} className="block w-full rounded-sm bg-white shadow-[0_1px_4px_rgba(3,32,47,0.12)]" />
          ))
        : null}
    </div>
  );
}

/** O que sairia errado em toda peça do modelo (nome de parte, DOC1 ou processo escritos à mão no texto). */
export function AvisosDoModelo({ avisos, className }: { avisos: string[]; className?: string }) {
  if (!avisos.length) return null;
  return (
    <div role="status" className={`rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 ${className ?? ""}`}>
      <p className="flex items-center gap-1.5 font-medium">
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
        Confira o texto do modelo: sai igual em todas as peças
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {avisos.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </div>
  );
}
