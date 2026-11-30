import { supabase } from "@/utils/supabase/client";
import type { CelebrationDetail, CelebrationPraiseKey } from "@/lib/inicio/celebrations";
import { CELEB_BUCKET, CELEB_IMAGE_MAX_BYTES, CELEB_IMAGE_TYPES, type PostDetail } from "./types";

/** Chamadas do navegador para a API do mural de celebrações. */
export async function celebCall<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  const response = await fetch(url, {
    method: init?.method ?? "GET",
    cache: "no-store",
    ...(init?.body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) } : {}),
  });
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error ?? "Não foi possível concluir. Tente de novo.");
  return body;
}

export const fetchPost = (id: string) => celebCall<PostDetail>(`/api/celebracoes/${id}`);
export const likePost = (id: string) => celebCall<{ likes: number; liked: boolean }>(`/api/celebracoes/${id}/curtir`, { method: "POST" });
export const praisePost = (id: string, praise: CelebrationPraiseKey) => celebCall<{ mine: boolean }>(`/api/celebracoes/${id}/elogio`, { method: "POST", body: { praise } });
export const commentPost = (id: string, body: string, mentions: string[]) =>
  celebCall<{ id: string }>(`/api/celebracoes/${id}/comentarios`, { method: "POST", body: { body, mentions } });
export const likeComment = (id: string) => celebCall<{ liked: boolean }>(`/api/celebracoes/comentarios/${id}`, { method: "PUT" });
export const removeComment = (id: string) => celebCall<{ ok: boolean }>(`/api/celebracoes/comentarios/${id}`, { method: "DELETE" });

export type { CelebrationDetail };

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

/** Sobe a foto como veio e devolve caminho, tamanho e link para a prévia. */
export async function uploadCelebImage(file: File): Promise<{ path: string; width: number | null; height: number | null; url: string | null }> {
  if (!(CELEB_IMAGE_TYPES as readonly string[]).includes(file.type)) throw new Error("Envie a foto em PNG, JPG, WebP ou GIF.");
  if (file.size > CELEB_IMAGE_MAX_BYTES) throw new Error("A foto passa de 10 MB.");
  const [size, upload] = await Promise.all([
    imageSize(file),
    celebCall<{ path: string; token: string }>("/api/celebracoes/upload", { method: "POST", body: { content_type: file.type, size_bytes: file.size } }),
  ]);
  const { error } = await supabase.storage.from(CELEB_BUCKET).uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type });
  if (error) throw new Error(`Não foi possível enviar a foto: ${error.message}`);
  const { url } = await celebCall<{ url: string | null }>(`/api/celebracoes/upload?path=${encodeURIComponent(upload.path)}`);
  return { path: upload.path, width: size.width || null, height: size.height || null, url };
}
