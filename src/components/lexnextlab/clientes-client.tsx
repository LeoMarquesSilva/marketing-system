"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardPen, FileText, Hourglass, LoaderCircle, Plus, RefreshCw, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CLIENT_STAGES,
  CLIENT_STAGE_LABELS,
  formatMoney,
  type ClientStage,
  type LabClientListItem,
} from "@/lib/lexnextlab/types";
import { ClientDialog } from "./client-dialog";
import {
  BriefingStatusBadge,
  ClientMark,
  ClientStageBadge,
  ProgressBar,
  ProposalStatusBadge,
  plural,
  requestJson,
} from "./shared";

function StatTile({ icon: Icon, value, label, tone }: { icon: typeof Users; value: string; label: string; tone: string }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-white/10 bg-white/[0.04] px-4 py-3">
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-md", tone)}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xl font-semibold text-white tabular-nums">{value}</p>
        <p className="text-xs text-white/65">{label}</p>
      </div>
    </div>
  );
}

function ClientCard({ client, onOpen }: { client: LabClientListItem; onOpen: () => void }) {
  const briefing = client.briefings[0] ?? null;
  const proposal = client.proposals[0] ?? null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex h-full flex-col rounded-lg border border-[#dce9eb] bg-white text-left shadow-[0_1px_3px_rgba(15,31,46,0.06)] transition-colors outline-none hover:border-[#c9b48a] focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/30"
    >
      <div className="flex items-start gap-3 px-4 pt-4 pb-3">
        <ClientMark name={client.name} segment={client.segment} logoUrl={client.logo_url} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-[#0d2a38] group-hover:text-[#285f7a]">{client.name}</p>
          <p className="truncate text-sm text-[#5a717b]">{client.segment ?? "Segmento não informado"}</p>
        </div>
        <ClientStageBadge stage={client.stage} />
      </div>
      <p className="px-4 pb-3 text-sm text-[#3b5560]">
        {client.contact_name ? (
          <>
            <span className="font-medium text-[#0d2a38]">{client.contact_name}</span>
            {client.contact_role ? ` · ${client.contact_role}` : ""}
          </>
        ) : (
          <span className="text-[#8a9ca3]">Contato não informado</span>
        )}
      </p>
      <div className="mt-auto divide-y divide-[#f0f4f5] border-t border-[#eef3f4]">
        <div className="flex items-center gap-3 px-4 py-2.5">
          <ClipboardPen className="size-4 shrink-0 text-[#a9803c]" aria-hidden />
          {briefing ? (
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <BriefingStatusBadge status={briefing.status} />
                <span className="text-xs text-[#5a717b] tabular-nums">
                  {briefing.answered_count}/{briefing.question_count}
                </span>
              </div>
              <ProgressBar value={briefing.answered_count} total={briefing.question_count} />
            </div>
          ) : (
            <span className="text-sm text-[#8a9ca3]">Sem briefing</span>
          )}
        </div>
        <div className="flex items-center gap-3 px-4 py-2.5">
          <FileText className="size-4 shrink-0 text-[#a9803c]" aria-hidden />
          {proposal ? (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
              <ProposalStatusBadge status={proposal.status} />
              <span className="truncate text-xs text-[#3b5560] tabular-nums">
                {proposal.monthly_value !== null ? `${formatMoney(proposal.monthly_value)}/mês` : ""}
              </span>
            </div>
          ) : (
            <span className="text-sm text-[#8a9ca3]">Sem proposta</span>
          )}
        </div>
      </div>
    </button>
  );
}

/** LexNext Lab › Clientes. */
export function ClientesClient() {
  const [clients, setClients] = useState<LabClientListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<ClientStage | "todos">("todos");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let alive = true;
    requestJson<{ clients: LabClientListItem[] }>("/api/lexnextlab/clientes")
      .then((data) => {
        if (!alive) return;
        setClients(data.clients);
        setError(null);
      })
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : "Não foi possível carregar."));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const stats = useMemo(() => {
    const list = clients ?? [];
    const briefings = list.flatMap((c) => c.briefings);
    const proposals = list.flatMap((c) => c.proposals);
    const open = proposals.filter((p) => p.status === "enviada" || p.status === "em_analise");
    return {
      clients: list.filter((c) => c.stage !== "perdido").length,
      waiting: briefings.filter((b) => b.status === "aberto").length,
      analysis: open.length,
      monthly: open.reduce((sum, p) => sum + (p.monthly_value ?? 0), 0),
    };
  }, [clients]);

  const counts = useMemo(() => {
    const map = new Map<ClientStage, number>();
    for (const client of clients ?? []) map.set(client.stage, (map.get(client.stage) ?? 0) + 1);
    return map;
  }, [clients]);

  const visible = (clients ?? []).filter((client) => stage === "todos" || client.stage === stage);
  const openClient = clients?.find((client) => client.id === openId) ?? null;

  return (
    <div className="space-y-6">
      <section
        className="relative overflow-hidden rounded-lg border border-[#1b3446] px-5 py-6 sm:px-7"
        style={{ background: "radial-gradient(120% 140% at 85% 0%, #1b4b5e 0%, #10273a 45%, #0a1420 100%)" }}
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/lexnextlab/logo-fundo-escuro.png" alt="LexNext Lab" className="h-14 w-auto" />
            <div className="hidden h-12 w-px bg-white/15 sm:block" aria-hidden />
            <p className="hidden max-w-sm text-sm leading-6 text-white/70 sm:block">
              Escritórios, agências e empresas para quem estamos montando sistemas: do primeiro contato ao contrato.
            </p>
          </div>
          <Button onClick={() => setCreating(true)} className="self-start border-[#d5b170] bg-[#d5b170] text-[#101f2e] hover:border-[#e1c48d] hover:bg-[#e1c48d] hover:text-[#101f2e] lg:self-auto">
            <Plus aria-hidden />
            Novo cliente
          </Button>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile icon={Users} value={String(stats.clients)} label="clientes e possíveis clientes" tone="bg-[#d5b170]/15 text-[#e1c48d]" />
          <StatTile icon={Hourglass} value={String(stats.waiting)} label="briefings aguardando resposta" tone="bg-[#47cdd0]/15 text-[#7fdee0]" />
          <StatTile icon={FileText} value={String(stats.analysis)} label="propostas com o cliente" tone="bg-amber-400/15 text-amber-200" />
          <StatTile icon={Wallet} value={formatMoney(stats.monthly)} label="em mensalidades propostas" tone="bg-emerald-400/15 text-emerald-200" />
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filtrar por etapa">
        {(["todos", ...CLIENT_STAGES] as const).map((value) => {
          const count = value === "todos" ? (clients?.length ?? 0) : (counts.get(value) ?? 0);
          if (value !== "todos" && count === 0 && stage !== value) return null;
          const active = stage === value;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStage(value)}
              className={cn(
                "inline-flex min-h-9 items-center gap-2 rounded-md border px-3 text-sm transition-colors",
                active ? "border-[#347796] bg-[#347796] font-semibold text-white" : "border-[#dce9eb] bg-white text-[#3b5560] hover:bg-[#f2fafa]"
              )}
            >
              {value === "todos" ? "Todos" : CLIENT_STAGE_LABELS[value]}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-white/20" : "bg-[#eaf2f5] text-[#285f7a]")}>{count}</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
          <Button size="sm" variant="outline" onClick={() => void load()}>
            <RefreshCw aria-hidden />
            Tentar de novo
          </Button>
        </div>
      ) : clients === null ? (
        <div className="flex items-center gap-2 py-16 text-sm text-[#5a717b]">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Carregando clientes…
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#c9b48a] bg-[#fcf9f5] px-6 py-12 text-center">
          <p className="text-base font-semibold text-[#0d2a38]">Nenhum cliente {stage === "todos" ? "cadastrado" : "nesta etapa"}.</p>
          <p className="mt-1 text-sm text-[#5a717b]">Cadastre o escritório ou a empresa para mandar briefing e proposta.</p>
          <Button className="mt-4" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Novo cliente
          </Button>
        </div>
      ) : (
        <>
          <p className="text-sm text-[#5a717b]">{plural(visible.length, "cliente", "clientes")}</p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((client) => (
              <ClientCard key={client.id} client={client} onOpen={() => setOpenId(client.id)} />
            ))}
          </div>
        </>
      )}

      <ClientDialog open={openClient !== null} onOpenChange={(open) => !open && setOpenId(null)} client={openClient} onSaved={() => void load()} />
      <ClientDialog open={creating} onOpenChange={setCreating} client={null} onSaved={() => void load()} />
    </div>
  );
}
