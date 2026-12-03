"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Download, ExternalLink, FileDown, Instagram, Linkedin, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DeliveryArtFile } from "@/lib/request-files/art-server";

/** Nome de arquivo seguro a partir do título do post (sem caracteres que o Windows recusa). */
export function artFileBaseName(title: string): string {
  const clean = title
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= 60) return clean || "Post";
  const cut = clean.slice(0, 60);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 30 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;-]+$/, "");
}

function extensionOf(file: DeliveryArtFile): string {
  const fromName = file.name.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase();
  if (fromName) return fromName === "jpeg" ? "jpg" : fromName;
  if (file.contentType === "image/jpeg") return "jpg";
  if (file.contentType === "application/pdf") return "pdf";
  return file.contentType?.split("/")[1] ?? "png";
}

async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Não foi possível baixar o arquivo. Feche e abra o post de novo.");
  return res.blob();
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Imagem que o pdf-lib não lê direto (webp etc.) vira PNG pelo navegador. */
async function toPngBytes(blob: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!png) throw new Error("Não foi possível converter a imagem.");
  return new Uint8Array(await png.arrayBuffer());
}

/** PDF com um slide por página, no tamanho da arte (formato de carrossel do LinkedIn). */
async function imagesToPdf(images: { blob: Blob; type: string | null }[], title: string): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  for (const { blob, type } of images) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const image =
      type === "image/png"
        ? await doc.embedPng(bytes)
        : type === "image/jpeg"
          ? await doc.embedJpg(bytes)
          : await doc.embedPng(await toPngBytes(blob));
    const page = doc.addPage([image.width, image.height]);
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  }
  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

type Busy = "zip" | "pdf" | "share" | `img-${number}` | null;

/**
 * Baixar a arte para publicar: as imagens na ordem do carrossel (Instagram) e o
 * PDF do carrossel (LinkedIn). Sem PDF na tarefa, monta um com as imagens.
 */
export function ArtDownloadPanel({
  files,
  title,
  folderUrl,
}: {
  files: DeliveryArtFile[];
  title: string;
  /** Pasta da arte (SharePoint), quando a designer informou. */
  folderUrl?: string | null;
}) {
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);

  const images = files.filter((file) => file.contentType?.startsWith("image/"));
  const pdf = files.find((file) => file.contentType === "application/pdf" || /\.pdf$/i.test(file.name)) ?? null;
  const base = artFileBaseName(title);
  const pad = (n: number) => String(n).padStart(2, "0");
  const imageName = (file: DeliveryArtFile, i: number) => `${base} - ${pad(i + 1)}.${extensionOf(file)}`;

  useEffect(() => {
    // Celular: "Salvar no celular" abre o compartilhar do aparelho (Salvar imagens / Instagram).
    try {
      const probe = new File([""], "teste.png", { type: "image/png" });
      const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
      // Depende do aparelho; só dá para saber no navegador.
      setCanShare(coarse && typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] }));
    } catch {
      setCanShare(false);
    }
  }, []);

  if (images.length === 0 && !pdf) return null;

  const run = async (key: Busy, task: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await task();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Não foi possível baixar.");
    } finally {
      setBusy(null);
    }
  };

  const downloadImage = (i: number) =>
    run(`img-${i}`, async () => {
      saveBlob(await fetchBlob(images[i].url), imageName(images[i], i));
    });

  const downloadAllImages = () =>
    run("zip", async () => {
      if (images.length === 1) {
        saveBlob(await fetchBlob(images[0].url), imageName(images[0], 0));
        return;
      }
      const blobs = await Promise.all(images.map((file) => fetchBlob(file.url)));
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      blobs.forEach((blob, i) => zip.file(imageName(images[i], i), blob));
      saveBlob(await zip.generateAsync({ type: "blob", compression: "STORE" }), `${base} - Instagram.zip`);
    });

  const shareImages = () =>
    run("share", async () => {
      const blobs = await Promise.all(images.map((file) => fetchBlob(file.url)));
      const shared = blobs.map((blob, i) => new File([blob], imageName(images[i], i), { type: blob.type || images[i].contentType || "image/png" }));
      await navigator.share({ files: shared, title: base });
    });

  const downloadPdf = () =>
    run("pdf", async () => {
      if (pdf) {
        saveBlob(await fetchBlob(pdf.url), `${base} - LinkedIn.pdf`);
        return;
      }
      const blobs = await Promise.all(images.map((file) => fetchBlob(file.url)));
      const made = await imagesToPdf(
        blobs.map((blob, i) => ({ blob, type: blob.type || images[i].contentType })),
        base,
      );
      saveBlob(made, `${base} - LinkedIn.pdf`);
    });

  return (
    <section className="space-y-3" aria-labelledby="art-download-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="art-download-title" className="text-sm font-semibold text-foreground">
          Baixar para publicar
        </h3>
        {folderUrl ? (
          <a
            href={folderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            Pasta da arte
          </a>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-3 rounded-lg border bg-card p-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#fdf0f5] text-[#c13584]">
              <Instagram className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">Instagram</p>
              <p className="text-xs text-muted-foreground">
                {images.length === 0
                  ? "Nenhuma imagem na tarefa"
                  : images.length === 1
                    ? "1 imagem"
                    : `${images.length} imagens, na ordem do carrossel`}
              </p>
            </div>
          </div>

          {images.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-1.5" role="list" aria-label="Baixar uma imagem">
                {images.map((file, i) => (
                  <button
                    key={file.id}
                    type="button"
                    role="listitem"
                    onClick={() => void downloadImage(i)}
                    disabled={busy !== null}
                    title={`Baixar a imagem ${i + 1}`}
                    aria-label={`Baixar a imagem ${i + 1}`}
                    className="group relative h-[55px] w-11 overflow-hidden rounded-md border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada do Storage, já carregada no carrossel. */}
                    <img src={file.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                    <span className="absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                      {busy === `img-${i}` ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
                    </span>
                    <span className="absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-xs font-medium leading-4 text-white">
                      {i + 1}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => void downloadAllImages()} disabled={busy !== null}>
                  {busy === "zip" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
                  {images.length === 1 ? "Baixar imagem" : `Baixar as ${images.length} imagens`}
                </Button>
                {canShare ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => void shareImages()} disabled={busy !== null}>
                    {busy === "share" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Share2 className="h-4 w-4" aria-hidden />}
                    Salvar no celular
                  </Button>
                ) : null}
              </div>
              {images.length > 1 ? (
                <p className="text-xs text-muted-foreground">Vem num .zip com as imagens numeradas. Clique numa miniatura para baixar só ela.</p>
              ) : null}
            </>
          ) : null}
        </div>

        <div className="space-y-3 rounded-lg border bg-card p-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#eaf3fb] text-[#0a66c2]">
              <Linkedin className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">LinkedIn</p>
              <p className="truncate text-xs text-muted-foreground" title={pdf?.name}>
                {pdf ? "PDF do carrossel enviado pela designer" : "Sem PDF na tarefa: monto um com as imagens"}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant={pdf ? "default" : "outline"}
            onClick={() => void downloadPdf()}
            disabled={busy !== null || (!pdf && images.length === 0)}
          >
            {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileDown className="h-4 w-4" aria-hidden />}
            {pdf ? "Baixar PDF" : "Gerar PDF das imagens"}
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
    </section>
  );
}
