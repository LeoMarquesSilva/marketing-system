"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Bell } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ContentScheduleNotificationsList } from "@/components/conteudo/content-schedule-notifications-list";
import { FollowupAlertCard, requestOpenPost, useFollowupAlerts } from "@/components/conteudo/followup-alerts";
import { AppNotificationsList, useAppNotifications } from "@/components/notifications/notifications-bell";
import { ListaDeDevolucoes } from "@/components/operacoes-legais/vistagem/devolucoes-avisos";
import { OpsNotificationsList, useOpsNotifications } from "@/components/ops-planner/ops-notifications-list";
import { useUnseenDeliveries } from "@/components/planner/delivery-notices-bell";
import { FichaColaboradorDialog } from "@/components/rh/ficha-colaborador-dialog";
import { HrNotificationsList } from "@/components/rh/hr-notifications-list";
import { useContentScheduleNotifications } from "@/hooks/use-content-schedule-notifications";
import { useDevolucoesVistagem } from "@/hooks/use-devolucoes-vistagem";
import { useHrPendingNotifications } from "@/hooks/use-hr-pending-notifications";
import { MY_DELIVERIES_PATH } from "@/lib/request-files/domain";
import { cn } from "@/lib/utils";
import { enderecoDaDevolucao } from "@/lib/vistagem/devolucao-aviso";

function Section({ title, count, action, children }: { title: string; count: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-slate-200 px-3 py-3 last:border-b-0">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
          {count > 0 && <span className="ml-1.5 rounded-full bg-red-500 px-1.5 py-0.5 text-[11px] font-semibold text-white">{count}</span>}
        </p>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * Sino único da sidebar: junta os avisos gerais do ORQESTRAI (tabela
 * notifications: feedback, boas práticas e o que vier), os do Planner Ops, as
 * atualizações de colaboradores do RH, os ajustes do calendário editorial no
 * VIOS, as novidades nos assuntos já postados (desdobramento do conteúdo), as
 * entregas novas do Marketing para quem pediu e as vistagens devolvidas para quem
 * vistou (ficam até vistar de novo). Cada seção só aparece para quem recebe aquele
 * tipo de aviso; as de novidades, de entregas e de devolvidas, só quando há alguma.
 */
export function NotificationsBell({ className }: { className?: string }) {
  const router = useRouter();
  const general = useAppNotifications();
  const ops = useOpsNotifications();
  const hr = useHrPendingNotifications();
  const content = useContentScheduleNotifications();
  const followup = useFollowupAlerts();
  const deliveries = useUnseenDeliveries();
  const devolvidas = useDevolucoesVistagem();
  const [open, setOpen] = useState(false);
  const [editEmployeeId, setEditEmployeeId] = useState<string | null>(null);

  const hasFollowups = followup.enabled && followup.alerts.length > 0;
  const hasDeliveries = deliveries > 0;
  if (!general.enabled && !ops.canReceive && !hr.canReceive && !content.canReceive && !hasFollowups && !hasDeliveries && !devolvidas.length) {
    return null;
  }

  const total =
    (general.enabled ? general.unread : 0) +
    (ops.canReceive ? ops.unread : 0) +
    (hr.canReceive ? hr.pendingCount : 0) +
    (content.canReceive ? content.notifications.length : 0) +
    (hasFollowups ? followup.alerts.length : 0) +
    deliveries +
    devolvidas.length;
  const close = () => setOpen(false);

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) return;
          if (general.enabled) void general.loadList();
          if (ops.canReceive) void ops.load();
          if (hr.canReceive) void hr.refetch();
          if (content.canReceive) void content.load();
          if (followup.enabled) void followup.reload();
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={total > 0 ? `Avisos (${total} pendente${total > 1 ? "s" : ""})` : "Avisos"}
            className={cn(
              "group relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/60",
              className
            )}
          >
            <Bell className="h-4.5 w-4.5 text-white/70 transition-colors group-hover:text-white" />
            {total > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-[#03070c] bg-red-500 px-0.5 text-[9px] font-semibold leading-none text-white">
                {total > 9 ? "9+" : total}
              </span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          side="right"
          collisionPadding={12}
          className="flex max-h-[min(80dvh,40rem)] w-96 max-w-[calc(100vw-2rem)] flex-col overflow-hidden p-0"
        >
          <div className="min-h-0 overflow-y-auto">
            {devolvidas.length > 0 && (
              <Section title="Vistagens devolvidas para você" count={devolvidas.length}>
                <div className="-mx-3">
                  <ListaDeDevolucoes
                    devolucoes={devolvidas}
                    onAbrir={(devolucao) => {
                      close();
                      router.push(enderecoDaDevolucao(devolucao.id));
                    }}
                  />
                </div>
                <p className="px-1 pt-2 text-xs text-slate-600">Cada uma sai daqui quando for vistada de novo.</p>
              </Section>
            )}
            {general.enabled && (
              <Section
                title="Avisos gerais"
                count={general.unread}
                action={
                  general.unread > 0 && (
                    <button type="button" className="text-xs text-[#285f7a] hover:underline" onClick={() => void general.markRead(null)}>
                      Marcar como lidos
                    </button>
                  )
                }
              >
                <div className="-mx-3">
                  <AppNotificationsList
                    items={general.items}
                    loading={general.loading}
                    onOpen={(item) => {
                      if (!item.read_at) void general.markRead([item.id]);
                      close();
                      if (item.link) router.push(item.link);
                    }}
                  />
                </div>
              </Section>
            )}
            {hasDeliveries && (
              <Section title="Entregas do Marketing" count={deliveries}>
                <div className="flex items-center justify-between gap-3 px-1">
                  <p className="text-sm text-slate-700">
                    {deliveries === 1
                      ? "O Marketing concluiu algo que você pediu."
                      : `O Marketing concluiu ${deliveries} pedidos seus.`}
                  </p>
                  <Link
                    href={MY_DELIVERIES_PATH}
                    onClick={close}
                    className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-[#285f7a] hover:bg-slate-100 hover:underline"
                  >
                    Ver entregas
                  </Link>
                </div>
              </Section>
            )}
            {ops.canReceive && (
              <Section
                title="Planner Ops"
                count={ops.unread}
                action={
                  ops.unread > 0 && (
                    <button type="button" className="text-xs text-[#285f7a] hover:underline" onClick={() => void ops.markRead({ all: true })}>
                      Marcar como lidos
                    </button>
                  )
                }
              >
                <OpsNotificationsList items={ops.items} onMarkRead={(body) => void ops.markRead(body)} onNavigate={close} />
              </Section>
            )}
            {hr.canReceive && (
              <Section title="Atualizações de colaboradores" count={hr.pendingCount}>
                <HrNotificationsList
                  notifications={hr.notifications}
                  orgChartAdjustments={hr.orgChartAdjustments}
                  orgChartPeople={hr.orgChartPeople}
                  onAction={(employeeId) => {
                    close();
                    setEditEmployeeId(employeeId);
                  }}
                  onNavigate={close}
                  onChanged={() => void hr.refetch()}
                />
              </Section>
            )}
            {content.canReceive && (
              <Section title="Calendário editorial → VIOS" count={content.notifications.length}>
                <ContentScheduleNotificationsList
                  notifications={content.notifications}
                  loading={content.loading}
                  resolvingId={content.resolvingId}
                  error={content.error}
                  onResolve={(notification) => void content.resolve(notification)}
                  onNavigate={close}
                />
              </Section>
            )}
            {hasFollowups && (
              <Section title="Novidades nos seus assuntos" count={followup.alerts.length}>
                <p className="mb-2 px-1 text-xs text-slate-600">Um assunto que você postou teve fato novo. Que tal a continuação?</p>
                <div className="divide-y divide-slate-200">
                  {followup.alerts.map((alert) => (
                    <div key={alert.id} className="px-1 py-3 first:pt-1 last:pb-0">
                      <FollowupAlertCard
                        alert={alert}
                        onDismiss={() => void followup.dismiss(alert.id)}
                        onOpen={() => {
                          close();
                          requestOpenPost(alert.roteiroId);
                        }}
                      />
                    </div>
                  ))}
                </div>
              </Section>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {hr.canReceive && (
        <FichaColaboradorDialog
          employeeId={editEmployeeId}
          onOpenChange={(nextOpen) => !nextOpen && setEditEmployeeId(null)}
          onSaved={() => {
            setEditEmployeeId(null);
            void hr.refetch();
          }}
        />
      )}
    </>
  );
}
