/**
 * Arte de uma tarefa do Planner com URL assinada pelo servidor (os buckets são
 * privados). Vale para Minhas entregas e para o banco de conteúdo da aba Posts.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { REQUEST_FILES_BUCKET } from "./domain";
import { REEL_DELIVERIES_BUCKET } from "@/lib/reel-deliveries/domain";

export const ART_SIGNED_URL_SECONDS = 60 * 60;

export interface DeliveryArtFile {
  id: string;
  name: string;
  contentType: string | null;
  url: string;
}

/**
 * Arquivos de arte por tarefa, na ordem do card. Capa de Reels guarda a imagem
 * em `art_image_path` (bucket dos Reels): entra quando a tarefa não tem arquivos.
 */
export async function signRequestArt(
  db: SupabaseClient,
  requests: { id: string; art_image_path?: string | null }[],
  seconds = ART_SIGNED_URL_SECONDS,
): Promise<Map<string, DeliveryArtFile[]>> {
  const filesByRequest = new Map<string, DeliveryArtFile[]>();
  if (requests.length === 0) return filesByRequest;

  const { data: fileData } = await db
    .from("marketing_request_files")
    .select("id, request_id, storage_path, file_name, content_type")
    .in(
      "request_id",
      requests.map((request) => request.id),
    )
    .order("sort_order")
    .order("created_at");
  const files = (fileData ?? []) as { id: string; request_id: string; storage_path: string; file_name: string; content_type: string | null }[];
  const { data: signed } = files.length
    ? await db.storage.from(REQUEST_FILES_BUCKET).createSignedUrls(files.map((file) => file.storage_path), seconds)
    : { data: [] };
  const signedByPath = new Map((signed ?? []).map((item) => [item.path, item.signedUrl]));
  for (const file of files) {
    const url = signedByPath.get(file.storage_path);
    if (!url) continue;
    filesByRequest.set(file.request_id, [
      ...(filesByRequest.get(file.request_id) ?? []),
      { id: file.id, name: file.file_name, contentType: file.content_type, url },
    ]);
  }

  const coverPaths = requests.map((request) => request.art_image_path).filter((path): path is string => Boolean(path));
  const { data: signedCovers } = coverPaths.length
    ? await db.storage.from(REEL_DELIVERIES_BUCKET).createSignedUrls(coverPaths, seconds)
    : { data: [] };
  const coverByPath = new Map((signedCovers ?? []).map((item) => [item.path, item.signedUrl]));
  for (const request of requests) {
    const url = request.art_image_path ? coverByPath.get(request.art_image_path) : undefined;
    if (!url || filesByRequest.has(request.id)) continue;
    filesByRequest.set(request.id, [
      { id: `capa-${request.id}`, name: request.art_image_path?.split("/").pop() ?? "Capa", contentType: "image/*", url },
    ]);
  }
  return filesByRequest;
}
