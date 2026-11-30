import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/utils/supabase/client";
import { differenceInDays } from "date-fns";

/**
 * Retorna o momento exato do prazo (data + horário) para comparação.
 * Se houver deadline_time, usa esse horário no dia; senão, considera fim do dia (23:59:59).
 */
export function getDeadlineMoment(
  deadline: string | null,
  deadlineTime: string | null
): Date | null {
  if (!deadline || !deadline.trim()) return null;
  const parts = deadline.trim().split("-").map(Number);
  if (parts.length < 3) return null;
  const [y, m, d] = parts;
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return null;
  if (deadlineTime && deadlineTime.trim()) {
    const timeParts = deadlineTime.trim().split(":").map((s) => parseInt(s, 10) || 0);
    date.setHours(timeParts[0] ?? 0, timeParts[1] ?? 0, 0, 0);
  } else {
    date.setHours(23, 59, 59, 999);
  }
  return date;
}

import type { WorkflowStage, CompletionType } from "@/lib/constants";
import { isContentBankRequestType } from "@/lib/planner-posts";
import { requestBankCopyInBackground } from "@/lib/content-bank/client";
import { reviewArtInBackground } from "@/lib/content-bank/art-review-client";

export type UserRole = "admin" | "designer" | "solicitante";

export type MarketingRequestStatus = "pending" | "in_progress" | "completed";

export type RequestPriority = "urgente" | "alta" | "normal" | "baixa";

export interface MarketingRequest {
  id: string;
  title: string;
  description: string | null;
  requesting_area: string;
  status: MarketingRequestStatus;
  requested_at: string;
  delivered_at: string | null;
  assignee: string | null;
  assignee_id: string | null;
  solicitante: string | null;
  solicitante_id: string | null;
  request_type: string | null;
  link: string | null;
  referencias: string | null;
  nome_advogado: string | null;
  workflow_stage: WorkflowStage | null;
  completion_type: CompletionType | null;
  priority: RequestPriority;
  deadline: string | null;
  deadline_time: string | null;
  stage_changed_at: string | null;
  art_link: string | null;
  posted_at: string | null;
  ig_media_id: string | null;
  parent_request_id: string | null;
  reels_metadata: Record<string, unknown> | null;
  /** Tarefas de Capa de Reels: reel de origem e imagem final enviada pela designer. */
  reel_delivery_id?: string | null;
  art_image_path?: string | null;
  identity_briefing_enabled: boolean;
  identity_briefing_status: "pending" | "submitted" | null;
  identity_briefing_submitted_at: string | null;
  created_by_id: string | null;
  created_by: string | null;
  solicitante_user?: { name: string; department: string; avatar_url: string | null } | null;
  assignee_user?: { name: string; avatar_url: string | null } | null;
  created_by_user?: { name: string; avatar_url: string | null } | null;
}

export interface FetchMarketingRequestsOptions {
  userId?: string;
  role?: UserRole;
  supabaseClient?: SupabaseClient;
}

// Colunas necessárias para o Kanban + cards de concluídos (inclui link e referências para o modal)
const KANBAN_SELECT =
  "id, title, description, requesting_area, status, requested_at, delivered_at, " +
  "assignee, assignee_id, solicitante, solicitante_id, request_type, " +
  "link, referencias, nome_advogado, art_link, posted_at, ig_media_id, parent_request_id, reels_metadata, reel_delivery_id, art_image_path, created_by_id, created_by, " +
  "identity_briefing_enabled, identity_briefing_status, identity_briefing_submitted_at, " +
  "workflow_stage, completion_type, priority, deadline, deadline_time, stage_changed_at";

const KANBAN_SELECT_WITHOUT_ART_LINK =
  "id, title, description, requesting_area, status, requested_at, delivered_at, " +
  "assignee, assignee_id, solicitante, solicitante_id, request_type, " +
  "link, referencias, nome_advogado, posted_at, ig_media_id, parent_request_id, reels_metadata, reel_delivery_id, art_image_path, created_by_id, created_by, " +
  "identity_briefing_enabled, identity_briefing_status, identity_briefing_submitted_at, " +
  "workflow_stage, completion_type, priority, deadline, deadline_time, stage_changed_at";

function logSupabaseError(context: string, err: unknown) {
  if (typeof console === "undefined" || !console.error) return;
  try {
    const e = err as { message?: string; code?: string; details?: string; hint?: string };
    const msg = [
      context,
      e?.message ?? String(err),
      e?.code != null ? `[${e.code}]` : "",
      e?.details ?? "",
      e?.hint ?? "",
    ]
      .filter(Boolean)
      .join(" ");
    console.error(msg);
  } catch {
    // avoid rethrowing when logging fails
  }
}

export async function fetchMarketingRequests(
  options?: FetchMarketingRequestsOptions
): Promise<MarketingRequest[]> {
  const client = options?.supabaseClient ?? supabase;

  function buildBase(selectStr: string) {
    let q = client
      .from("marketing_requests")
      .select(selectStr)
      .order("requested_at", { ascending: false });
    if (options?.userId && options?.role && options.role !== "admin") {
      if (options.role === "designer") {
        q = q.or(
          `assignee_id.eq.${options.userId},workflow_stage.in.(revisao,revisado,pronto_envio,revisao_autor)`
        );
      } else if (options.role === "solicitante") {
        q = q.eq("solicitante_id", options.userId!);
      }
    }
    return q;
  }

  async function fetchAllPages(selectStr: string) {
    const PAGE = 1000;
    const rows: unknown[] = [];
    let page = 0;
    while (true) {
      let data: unknown[] | null = null;
      let lastError: unknown = null;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const result = await buildBase(selectStr).range(
            page * PAGE,
            (page + 1) * PAGE - 1
          );
          if (result.error) {
            lastError = result.error;
            if (attempt < 2) await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          data = result.data;
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          if (attempt < 2) await new Promise((r) => setTimeout(r, 400));
        }
      }

      if (lastError) return { rows: null as unknown[] | null, error: lastError };
      if (!data || data.length === 0) break;
      rows.push(...data);
      if (data.length < PAGE) break;
      page++;
    }
    return { rows, error: null };
  }

  const initialResult = await fetchAllPages(KANBAN_SELECT);
  let rows = initialResult.rows;
  const { error } = initialResult;

  if (error) {
    logSupabaseError("Erro ao buscar solicitações", error);
    const msg = String((error as { message?: string }).message ?? "");
    if (msg.includes("art_link") && msg.toLowerCase().includes("does not exist")) {
      const fallback = await fetchAllPages(KANBAN_SELECT_WITHOUT_ART_LINK);
      if (fallback.error) {
        logSupabaseError("Erro ao buscar solicitações (fallback sem art_link)", fallback.error);
        return [];
      }
      rows = fallback.rows;
    } else {
      return [];
    }
  }

  let requests = (rows ?? []) as unknown as MarketingRequest[];
  if (requests.length > 0 && (requests[0] as unknown as Record<string, unknown>).art_link === undefined) {
    requests = requests.map((r) => ({ ...r, art_link: null })) as MarketingRequest[];
  }

  // Designer: já filtrado na query (assignee = user OU stage in revisao/revisado/pronto_envio/revisao_autor)
  const ids = [
    ...new Set(
      requests.flatMap((r) => [r.solicitante_id, r.assignee_id, r.created_by_id].filter(Boolean))
    ),
  ] as string[];

  let usersMap: Record<
    string,
    { name: string; department: string; avatar_url: string | null }
  > = {};
  if (ids.length > 0) {
    // usa o mesmo client (server-side) para respeitar o contexto de RLS
    const { data: users } = await client
      .from("users")
      .select("id, name, department, avatar_url")
      .in("id", ids);
    usersMap = (users ?? []).reduce(
      (acc, u) => {
        acc[u.id] = { name: u.name, department: u.department, avatar_url: u.avatar_url };
        return acc;
      },
      {} as Record<string, { name: string; department: string; avatar_url: string | null }>
    );
  }

  return requests.map((r) => ({
    ...r,
    solicitante_user: r.solicitante_id ? usersMap[r.solicitante_id] ?? null : null,
    assignee_user:
      r.assignee_id && usersMap[r.assignee_id]
        ? { name: usersMap[r.assignee_id].name, avatar_url: usersMap[r.assignee_id].avatar_url }
        : null,
    created_by_user:
      r.created_by_id && usersMap[r.created_by_id]
        ? { name: usersMap[r.created_by_id].name, avatar_url: usersMap[r.created_by_id].avatar_url }
        : null,
  }));
}

const UNLINKED_SELECT =
  "id, solicitante, request_type, title, requesting_area, description, requested_at";

export async function fetchUnlinkedRequests(): Promise<MarketingRequest[]> {
  const { data, error } = await supabase
    .from("marketing_requests")
    .select(UNLINKED_SELECT)
    .is("solicitante_id", null)
    .not("solicitante", "is", null)
    .order("requested_at", { ascending: false });

  if (error) {
    console.error("Erro ao buscar solicitações não vinculadas:", error);
    return [];
  }
  return (data ?? []) as unknown as MarketingRequest[];
}

export async function linkSolicitante(
  requestId: string,
  userId: string
): Promise<{ error: string | null }> {
  const { data: user } = await supabase
    .from("users")
    .select("name")
    .eq("id", userId)
    .single();

  if (!user) return { error: "Usuário não encontrado" };

  const { error } = await supabase
    .from("marketing_requests")
    .update({ solicitante_id: userId, solicitante: user.name })
    .eq("id", requestId);

  if (error) return { error: error.message };
  return { error: null };
}

export async function linkSolicitantesBatch(
  requestIds: string[],
  userId: string
): Promise<{ linked: number; error: string | null }> {
  if (requestIds.length === 0) return { linked: 0, error: null };

  const { data: user } = await supabase
    .from("users")
    .select("name")
    .eq("id", userId)
    .single();

  if (!user) return { linked: 0, error: "Usuário não encontrado" };

  const { error } = await supabase
    .from("marketing_requests")
    .update({ solicitante_id: userId, solicitante: user.name })
    .in("id", requestIds);

  if (error) return { linked: 0, error: error.message };
  return { linked: requestIds.length, error: null };
}

export interface UpdateRequestInput {
  title?: string;
  request_type?: string;
  description?: string | null;
  requesting_area?: string;
  status?: MarketingRequestStatus;
  assignee?: string | null;
  assignee_id?: string | null;
  solicitante?: string | null;
  solicitante_id?: string | null;
  requested_at?: string;
  delivered_at?: string | null;
  link?: string | null;
  referencias?: string | null;
  nome_advogado?: string | null;
  workflow_stage?: WorkflowStage | null;
  completion_type?: CompletionType | null;
  priority?: RequestPriority;
  deadline?: string | null;
  deadline_time?: string | null;
  art_link?: string | null;
  posted_at?: string | null;
  ig_media_id?: string | null;
  parent_request_id?: string | null;
  reels_metadata?: Record<string, unknown> | null;
  art_image_path?: string | null;
}

export async function updateMarketingRequest(
  id: string,
  input: UpdateRequestInput
): Promise<{ data: MarketingRequest | null; error: string | null }> {
  const updates: Record<string, unknown> = {};
  if (input.title !== undefined) updates.title = input.title;
  if (input.request_type !== undefined) updates.request_type = input.request_type;
  if (input.description !== undefined) updates.description = input.description;
  if (input.requesting_area !== undefined) updates.requesting_area = input.requesting_area;
  if (input.status !== undefined) updates.status = input.status;
  if (input.assignee !== undefined) updates.assignee = input.assignee;
  if (input.assignee_id !== undefined) updates.assignee_id = input.assignee_id;
  if (input.solicitante !== undefined) updates.solicitante = input.solicitante;
  if (input.solicitante_id !== undefined) updates.solicitante_id = input.solicitante_id;
  if (input.requested_at !== undefined) updates.requested_at = input.requested_at;
  if (input.delivered_at !== undefined) updates.delivered_at = input.delivered_at;
  if (input.link !== undefined) updates.link = input.link;
  if (input.referencias !== undefined) updates.referencias = input.referencias;
  if (input.nome_advogado !== undefined) updates.nome_advogado = input.nome_advogado;
  if (input.workflow_stage !== undefined) updates.workflow_stage = input.workflow_stage;
  if (input.completion_type !== undefined) updates.completion_type = input.completion_type;
  if (input.priority !== undefined) updates.priority = input.priority;
  if (input.deadline !== undefined) updates.deadline = input.deadline;
  if (input.deadline_time !== undefined) updates.deadline_time = input.deadline_time;
  if (input.art_link !== undefined) updates.art_link = input.art_link;
  if (input.posted_at !== undefined) updates.posted_at = input.posted_at;
  if (input.ig_media_id !== undefined) updates.ig_media_id = input.ig_media_id;
  if (input.parent_request_id !== undefined) updates.parent_request_id = input.parent_request_id;
  if (input.reels_metadata !== undefined) updates.reels_metadata = input.reels_metadata;
  if (input.art_image_path !== undefined) updates.art_image_path = input.art_image_path;

  const { data, error } = await supabase
    .from("marketing_requests")
    .update(updates)
    .eq("id", id)
    .select(KANBAN_SELECT)
    .single();

  if (error) return { data: null, error: error.message };
  const updated = data as unknown as MarketingRequest;
  if (typeof window !== "undefined" && isContentBankRequestType(updated.request_type)) {
    // Arte pronta para revisar (ou entrando no banco): o revisor confere a arte com o Word.
    if (input.workflow_stage === "revisao" || input.workflow_stage === "concluido") reviewArtInBackground(id);
    // Post ou reel concluído entra no banco: a IA já prepara legenda e mensagem do grupo lendo a arte.
    if (
      input.workflow_stage === "concluido" &&
      (updated.completion_type == null || updated.completion_type === "design_concluido")
    ) {
      requestBankCopyInBackground("request", id);
    }
  }
  return { data: updated, error: null };
}

export async function deleteMarketingRequest(
  id: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.from("marketing_requests").delete().eq("id", id);
  if (error) return { error: error.message };
  return { error: null };
}

export async function updateWorkflowStage(
  id: string,
  workflow_stage: WorkflowStage
): Promise<{ data: MarketingRequest | null; error: string | null }> {
  return updateMarketingRequest(id, { workflow_stage });
}

export function isRequestDone(r: MarketingRequest): boolean {
  return r.workflow_stage === "concluido";
}

export function computeDashboardMetrics(requests: MarketingRequest[]) {
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const total = requests.length;

  const thisMonth = requests.filter((r) => {
    const d = new Date(r.requested_at);
    return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
  });

  const isDone = isRequestDone;

  const completedWithDelivery = requests.filter(
    (r) => isDone(r) && r.delivered_at
  );

  const avgDays =
    completedWithDelivery.length > 0
      ? completedWithDelivery.reduce((acc, r) => {
          return (
            acc +
            differenceInDays(
              new Date(r.delivered_at!),
              new Date(r.requested_at)
            )
          );
        }, 0) / completedWithDelivery.length
      : null;

  const completedCount = requests.filter(isDone).length;
  const pendingCount = requests.filter((r) => !isDone(r) && r.status === "pending").length;
  const inProgressCount = requests.filter((r) => !isDone(r) && r.status === "in_progress").length;

  const overdueCount = requests.filter((r) => {
    if (isDone(r)) return false;
    const moment = getDeadlineMoment(r.deadline, r.deadline_time);
    return moment !== null && now > moment;
  }).length;
  const unassignedCount = requests.filter(
    (r) => !isDone(r) && !r.assignee_id
  ).length;

  const areaCounts = requests.reduce(
    (acc, r) => {
      const area = r.requesting_area || "Outros";
      acc[area] = (acc[area] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  const dataByArea = Object.entries(areaCounts)
    .map(([area, total]) => ({ area, total }))
    .sort((a, b) => b.total - a.total);

  const typeCounts = requests.reduce(
    (acc, r) => {
      const type = r.request_type || r.title || "Outros";
      acc[type] = (acc[type] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  const dataByType = Object.entries(typeCounts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const statusCounts = requests.reduce(
    (acc, r) => {
      const label = isDone(r)
        ? "Concluído"
        : r.status === "pending"
          ? "Pendente"
          : "Em andamento";
      acc[label] = (acc[label] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  const dataByStatus = Object.entries(statusCounts).map(([name, value]) => ({
    name,
    value,
  }));

  return {
    total,
    totalThisMonth: thisMonth.length,
    avgDeliveryDays: avgDays,
    completedCount,
    pendingCount,
    inProgressCount,
    overdueCount,
    unassignedCount,
    dataByArea,
    dataByType,
    dataByStatus,
  };
}
