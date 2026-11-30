"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KanbanBoard, TitleTagFilter, summarizeTitleTags } from "@/components/planner/kanban-board";
import { getTitleTag } from "@/lib/planner-title-tag";
import { ConcluidosTab } from "@/components/planner/concluidos-tab";
import { KanbanCardDetail } from "@/components/planner/kanban-card-detail";
import { NewRequestDialog } from "@/components/planner/new-request-dialog";
import { OnboardingRequestDialog } from "@/components/planner/onboarding-request-dialog";
import type { MarketingRequest } from "@/lib/marketing-requests";
import { updateMarketingRequest } from "@/lib/marketing-requests";
import type { User } from "@/lib/users";
import type { AppSettings } from "@/lib/app-settings";
import { Button } from "@/components/ui/button";
import { LayoutGrid, CheckCircle2, PlusCircle, Share2, Wifi, WifiOff, UserPlus } from "lucide-react";
import { PostsTab } from "@/components/planner/posts-tab";
import { PostAvailableDetailDialog } from "@/components/planner/post-available-detail-dialog";
import { ReelDeliveryPublishDialog } from "@/components/planner/reel-delivery-publish-dialog";
import type { CalendarItem } from "@/lib/planner-calendar";
import type { BankDetailContext } from "@/lib/content-bank/types";
import { isContentBankRequestType } from "@/lib/planner-posts";
import { ArtReviewsProvider } from "@/components/planner/art-review-context";
import { ArtReviewBell } from "@/components/planner/art-review-bell";
import type { PlannerReel } from "@/lib/reel-deliveries/types";
import { useAuth } from "@/contexts/auth-context";
import {
  filterRequestsByKanbanVisibility,
  filterRequestsByStageVisibility,
  filterWorkflowStagesForUser,
} from "@/lib/planner-visibility";
import { fetchTimeTotalsByRequest } from "@/lib/time-entries";
import { fetchCommentStats } from "@/lib/request-comments";
import { fetchChecklistStats } from "@/lib/request-checklist";
import { supabase } from "@/utils/supabase/client";

const TAB_ICONS = {
  kanban: LayoutGrid,
  concluidos: CheckCircle2,
  posts: Share2,
} as const;

interface PlannerClientProps {
  initialRequests: MarketingRequest[];
  /** Reels da Aprovação de Reels (só para o Marketing). */
  reels: PlannerReel[];
  /** Áreas do cronograma editorial, usadas no rodízio de posts. */
  rotationAreas: string[];
  designers: User[];
  users: User[];
  appSettings: AppSettings;
}

type RealtimeStatus = "connecting" | "connected" | "unavailable";

export function PlannerClient({ initialRequests, reels, rotationAreas, designers, users, appSettings }: PlannerClientProps) {
  const router = useRouter();
  const { profile } = useAuth();
  const enabledTabs = appSettings.plannerTabs;
  const firstTab = enabledTabs[0] ?? "kanban";
  const [selectedTab, setActiveTab] = useState<"kanban" | "concluidos" | "posts">(firstTab);
  const activeTab = enabledTabs.includes(selectedTab) ? selectedTab : firstTab;

  const isAdmin = (profile?.role ?? "").toLowerCase() === "admin";

  const visibleWorkflowStages = useMemo(
    () => filterWorkflowStagesForUser(appSettings.workflowStages, profile?.id, isAdmin),
    [appSettings.workflowStages, profile?.id, isAdmin]
  );

  const workflowColumns = useMemo(() => {
    return visibleWorkflowStages
      .filter((s) => s.showInKanban)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        id: s.value,
        title: s.label,
      }));
  }, [visibleWorkflowStages]);

  // `?tarefa=<id>` abre direto o card (ex.: link da capa na Aprovação de Reels).
  const searchParams = useSearchParams();
  const linkedRequestId = searchParams.get("tarefa");
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(linkedRequestId);
  const [detailOpen, setDetailOpen] = useState(Boolean(linkedRequestId));
  const [postAvailableRequestId, setPostAvailableRequestId] = useState<string | null>(null);
  const [postAvailableOpen, setPostAvailableOpen] = useState(false);
  const [selectedReelId, setSelectedReelId] = useState<string | null>(null);
  /** Prioridade do item do banco aberto na aba Posts (posição, motivos, validade). */
  const [bankDetail, setBankDetail] = useState<BankDetailContext | null>(null);
  const [newRequestOpen, setNewRequestOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [timeTotals, setTimeTotals] = useState<Record<string, string>>({});
  const [commentsCounts, setCommentsCounts] = useState<Record<string, number>>({});
  const [pendingAlterationsCounts, setPendingAlterationsCounts] = useState<Record<string, number>>({});
  const [checklistTotals, setChecklistTotals] = useState<Record<string, number>>({});
  const [checklistCompleted, setChecklistCompleted] = useState<Record<string, number>>({});
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>("connecting");
  const [lastRealtimeSyncAt, setLastRealtimeSyncAt] = useState<Date | null>(null);
  const requestsRef = useRef<MarketingRequest[]>([]);

  const requests = useMemo(() => {
    const visibleByStage = filterRequestsByStageVisibility(
      initialRequests,
      appSettings.workflowStages,
      profile?.id,
      isAdmin
    );
    return filterRequestsByKanbanVisibility(visibleByStage, {
      kanbanVisibility: appSettings.kanbanVisibility,
      userId: profile?.id,
      role: profile?.role,
      department: profile?.department,
    });
  }, [initialRequests, profile, appSettings.kanbanVisibility, appSettings.workflowStages, isAdmin]);

  useEffect(() => {
    requestsRef.current = requests;
  }, [requests]);

  // Filtro rápido por tag do título ("[OAB]", "[DC]"...) no Kanban e nos Concluídos.
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const titleTags = useMemo(() => summarizeTitleTags(requests), [requests]);
  const activeTag = titleTags.some((t) => t.tag === selectedTag) ? selectedTag : null;
  const tagFilteredRequests = useMemo(
    () => (activeTag ? requests.filter((r) => getTitleTag(r.title)?.tag === activeTag) : requests),
    [requests, activeTag]
  );

  const loadPlannerMetadata = useCallback(
    async (targetRequests: MarketingRequest[]) => {
      if (targetRequests.length === 0) {
        return {
          commentsCounts: {},
          pendingAlterationsCounts: {},
          timeTotals: {},
          checklistTotals: {},
          checklistCompleted: {},
        };
      }

      const ids = targetRequests.map((r) => r.id);
      const assigneeRequestIds = profile?.id
        ? targetRequests.filter((r) => r.assignee_id === profile.id).map((r) => r.id)
        : [];

      const [commentStats, timeTotalsResult, checklistStats] = await Promise.all([
        fetchCommentStats(ids),
        profile?.id && assigneeRequestIds.length > 0
          ? fetchTimeTotalsByRequest(assigneeRequestIds, profile.id)
          : Promise.resolve({}),
        fetchChecklistStats(ids),
      ]);

      return {
        commentsCounts: commentStats.commentsCounts,
        pendingAlterationsCounts: commentStats.pendingAlterationsCounts,
        timeTotals: timeTotalsResult,
        checklistTotals: checklistStats.checklistTotals,
        checklistCompleted: checklistStats.checklistCompleted,
      };
    },
    [profile]
  );

  const applyPlannerMetadata = useCallback(
    (metadata: Awaited<ReturnType<typeof loadPlannerMetadata>>) => {
      setCommentsCounts(metadata.commentsCounts);
      setPendingAlterationsCounts(metadata.pendingAlterationsCounts);
      setTimeTotals(metadata.timeTotals);
      setChecklistTotals(metadata.checklistTotals);
      setChecklistCompleted(metadata.checklistCompleted);
    },
    []
  );

  useEffect(() => {
    let active = true;

    loadPlannerMetadata(requests)
      .then((metadata) => {
        if (active) applyPlannerMetadata(metadata);
      })
      .catch((error) => {
        console.error("Erro ao carregar metadados do Planner:", error);
      });

    return () => {
      active = false;
    };
  }, [requests, loadPlannerMetadata, applyPlannerMetadata]);

  const selectedRequest =
    selectedRequestId != null
      ? requests.find((r) => r.id === selectedRequestId) ?? null
      : null;

  const handleRefresh = useCallback(() => {
    router.refresh();
    loadPlannerMetadata(requestsRef.current)
      .then(applyPlannerMetadata)
      .catch((error) => {
        console.error("Erro ao recarregar Planner:", error);
      });
  }, [router, loadPlannerMetadata, applyPlannerMetadata]);

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel("planner-marketing-requests")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "marketing_requests" },
        () => {
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            handleRefresh();
            setLastRealtimeSyncAt(new Date());
          }, 500);
        }
      )
      .subscribe((status, error) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setRealtimeStatus("unavailable");
          if (error) console.error("Erro no Realtime do Planner:", error);
        }
      });

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      supabase.removeChannel(channel);
    };
  }, [handleRefresh]);

  // Revisor de arte: posts e reels (selo no card, aviso no topo e painel no detalhe).
  const contentRequestIds = useMemo(
    () => requests.filter((request) => isContentBankRequestType(request.request_type)).map((request) => request.id),
    [requests]
  );

  const handleCardClick = (request: MarketingRequest) => {
    setSelectedRequestId(request.id);
    setDetailOpen(true);
  };

  const handlePostsItemClick = (item: CalendarItem, bank?: BankDetailContext) => {
    setBankDetail(bank ?? null);
    if (item.kind === "reel") {
      setSelectedReelId(item.id);
      return;
    }
    setPostAvailableRequestId(item.id);
    setPostAvailableOpen(true);
  };

  const handleMarkComplete = async (requestId: string, completionType: string) => {
    const { error } = await updateMarketingRequest(requestId, {
      workflow_stage: "concluido",
      completion_type: completionType as "design_concluido" | "postagem_feita" | "conteudo_entregue",
    });
    if (!error) handleRefresh();
  };

  const tabLabels = { kanban: "Kanban", concluidos: "Concluídos", posts: "Posts" } as const;

  return (
    <ArtReviewsProvider requestIds={contentRequestIds}>
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex gap-2 border-b flex-1">
          {enabledTabs.map((tab) => {
            const Icon = TAB_ICONS[tab];
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  activeTab === tab
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tabLabels[tab]}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ArtReviewBell requests={requests} onOpen={handleCardClick} />
          <div
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
              realtimeStatus === "connected"
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                : "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
            }`}
            title={lastRealtimeSyncAt ? `Última atualização em tempo real: ${lastRealtimeSyncAt.toLocaleTimeString("pt-BR")}` : undefined}
          >
            {realtimeStatus === "connected" ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden />
            )}
            {realtimeStatus === "connected" ? "Tempo real ativo" : "Tempo real indisponível"}
          </div>
          <Button variant="outline" onClick={() => setOnboardingOpen(true)}>
            <UserPlus className="h-4 w-4 mr-2" />
            Novo colaborador
          </Button>
          <Button onClick={() => setNewRequestOpen(true)}>
            <PlusCircle className="h-4 w-4 mr-2" />
            Nova Solicitação
          </Button>
        </div>
      </div>

      {(activeTab === "kanban" || activeTab === "concluidos") && (
        <TitleTagFilter tags={titleTags} activeTag={activeTag} onChange={setSelectedTag} />
      )}

      {activeTab === "kanban" && (
        <KanbanBoard
          requests={tagFilteredRequests}
          onRefresh={handleRefresh}
          onCardClick={handleCardClick}
          onMarkComplete={handleMarkComplete}
          timeTotals={timeTotals}
          commentsCounts={commentsCounts}
          pendingAlterationsCounts={pendingAlterationsCounts}
          checklistTotals={checklistTotals}
          checklistCompleted={checklistCompleted}
          workflowColumns={workflowColumns}
          completionTypes={appSettings.completionTypes}
          stageMoveRules={appSettings.stageMoveRules}
          stageSlaDays={appSettings.stageSlaDays}
          kanbanDisplayOptions={appSettings.kanbanDisplayOptions}
          showColumnRefresh={realtimeStatus === "unavailable"}
          onColumnRefresh={handleRefresh}
        />
      )}
      {activeTab === "concluidos" && (
        <ConcluidosTab
          requests={tagFilteredRequests}
          onCardClick={handleCardClick}
          completionTypes={appSettings.completionTypes}
        />
      )}
      {activeTab === "posts" && (
        <PostsTab
          requests={requests}
          reels={reels}
          rotationAreas={rotationAreas}
          onItemClick={handlePostsItemClick}
          onRefresh={handleRefresh}
        />
      )}

      <KanbanCardDetail
        request={selectedRequest}
        open={detailOpen}
        onOpenChange={(open) => {
          setDetailOpen(open);
          if (!open) setSelectedRequestId(null);
          // Fecha o link direto para o card não reabrir ao atualizar a página.
          if (!open && linkedRequestId) router.replace("/planner", { scroll: false });
        }}
        onRefresh={handleRefresh}
        designers={designers}
        completionTypes={appSettings.completionTypes}
      />

      <PostAvailableDetailDialog
        request={postAvailableRequestId != null ? requests.find((r) => r.id === postAvailableRequestId) ?? null : null}
        open={postAvailableOpen}
        bank={bankDetail?.kind === "request" && bankDetail.id === postAvailableRequestId ? bankDetail : null}
        onOpenChange={(open) => {
          setPostAvailableOpen(open);
          if (!open) setPostAvailableRequestId(null);
        }}
        onSuccess={handleRefresh}
      />

      <ReelDeliveryPublishDialog
        reel={selectedReelId != null ? reels.find((r) => r.id === selectedReelId) ?? null : null}
        open={selectedReelId != null}
        bank={bankDetail?.kind === "reel" && bankDetail.id === selectedReelId ? bankDetail : null}
        onOpenChange={(open) => {
          if (!open) setSelectedReelId(null);
        }}
        onSuccess={handleRefresh}
      />

      <NewRequestDialog
        open={newRequestOpen}
        onOpenChange={setNewRequestOpen}
        onSuccess={handleRefresh}
        users={users}
        designers={designers}
      />

      <OnboardingRequestDialog
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        onSuccess={() => handleRefresh()}
        designers={designers}
      />
    </div>
    </ArtReviewsProvider>
  );
}
