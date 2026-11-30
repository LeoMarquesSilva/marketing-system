import { supabase } from "@/utils/supabase/client";
import { COMMS_BUCKET, COMMS_IMAGE_MAX_BYTES, COMMS_IMAGE_TYPES } from "./types";

/** Evento do navegador quando alguém confirma a leitura fora do mural (ex.: na janela da entrada). */
export const COMMS_READ_EVENT = "comunicados:lido";

/** Chamadas do navegador para a API dos Comunicados. */
export async function commsCall<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  const response = await fetch(url, {
    method: init?.method ?? "GET",
    cache: "no-store",
    ...(init?.body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) } : {}),
  });
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error ?? "Não foi possível concluir. Tente de novo.");
  return body;
}

function imageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      resolve({ width: 0, height: 0 });
      URL.revokeObjectURL(url);
    };
    image.src = url;
  });
}

/** Sobe a arte como veio (sem recomprimir) e devolve caminho, tamanho e link para a prévia. */
export async function uploadCommsImage(file: File): Promise<{ path: string; width: number | null; height: number | null; url: string | null }> {
  if (!(COMMS_IMAGE_TYPES as readonly string[]).includes(file.type)) throw new Error("Envie a arte em PNG, JPG, WebP ou GIF.");
  if (file.size > COMMS_IMAGE_MAX_BYTES) throw new Error("A arte passa de 10 MB.");
  const [size, upload] = await Promise.all([
    imageSize(file),
    commsCall<{ path: string; token: string }>("/api/rh/comunicados/upload", { method: "POST", body: { content_type: file.type, size_bytes: file.size } }),
  ]);
  const { error } = await supabase.storage.from(COMMS_BUCKET).uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type });
  if (error) throw new Error(`Não foi possível enviar a arte: ${error.message}`);
  const { url } = await commsCall<{ url: string | null }>(`/api/rh/comunicados/arte?path=${encodeURIComponent(upload.path)}`);
  return { path: upload.path, width: size.width || null, height: size.height || null, url };
}
