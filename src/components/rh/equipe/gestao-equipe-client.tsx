"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BellRing, CalendarHeart, ChevronRight, Mail, MessageCircleHeart, Sprout, UserRoundX, UsersRound } from "lucide-react";
import { ChoiceChips, SwitchRow } from "@/components/rh/form-controls";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall as call } from "@/lib/comunicados/client";
import type { LeaderCoverageRow, TeamHrOverview } from "@/lib/rh/equipe/types";
import { cn } from "@/lib/utils";
import { BODY, CARD, CoverageBar, CoverageRing, FOCUS, INK, MUTED, daysLabel, formatDay } from "./equipe-visuals";

type Sort = "pendencias" | "cobertura" | "nome";

function coverage(row: Pick<LeaderCoverageRow, "one_on_one_ok" | "feedback_ok" | "pdi_ok" | "direct">): number {
  return row.direct ? (row.one_on_one_ok + row.feedback_ok + row.pdi_ok) / (3 * row.direct) : 0;
}

function TotalCard({ icon: Icon, label, value, total }: { icon: typeof CalendarHeart; label: string; value: number; total: number }) {
  return (
    <div className={cn(CARD, "flex min-w-0 flex-col items-start gap-2.5 p-4 sm:flex-row sm:items-center sm:gap-3.5 sm:p-5")}>
      <CoverageRing value={value} total={total} />
      <span className="min-w-0">
        <span className={cn("flex items-center gap-1.5 text-sm font-medium", BODY)}>
          <Icon className="size-4 text-[#347796]" aria-hidden />
          {label}
        </span>
        <span className={cn("block text-2xl font-bold leading-tight tabular-nums", INK)}>
          {value} <span className={cn("text-base font-semibold", MUTED)}>de {total}</span>
        </span>
      </span>
    </div>
  );
}

export function GestaoEquipeClient({ data }: { data: TeamHrOverview }) {
  const [sort, setSort] = useState<Sort>("pendencias");
  const [settings, setSettings] = useState(data.settings);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rows = useMemo(() => {
    const list = [...data.rows];
    if (sort === "nome") return list.sort((a, b) => a.leader.name.localeCompare(b.leader.name, "pt-BR"));
    if (sort === "cobertura") return list.sort((a, b) => coverage(a) - coverage(b) || a.leader.name.localeCompare(b.leader.name, "pt-BR"));
    return list.sort((a, b) => b.with_alerts - a.with_alerts || coverage(a) - coverage(b) || a.leader.name.localeCompare(b.leader.name, "pt-BR"));
  }, [data.rows, sort]);

  const save = async (key: "digest_bell_enabled" | "digest_email_enabled", value: boolean) => {
    const previous = settings[key];
    setSettings((current) => ({ ...current, [key]: value }));
    setSaving(key);
    setError(null);
    try {
      await call("/api/rh/equipe/configuracoes", { method: "PATCH", body: { [key]: value } });
    } catch (caught) {
      setSettings((current) => ({ ...current, [key]: previous }));
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar.");
    } finally {
      setSaving(null);
    }
  };

  const { totals } = data;

  return (
    <div className="space-y-5">
      <p className={cn("max-w-3xl text-sm", BODY)}>
        Cobertura de cada gestor com a equipe direta. As regras são as dos módulos: 1:1 nos últimos {settings.one_on_one_days} dias, feedback do gestor nos últimos{" "}
        {settings.feedback_days} dias e PDI ativo, sem ação vencida e atualizado.
      </p>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <TotalCard icon={CalendarHeart} label="1:1 em dia" value={totals.one_on_one_ok} total={totals.direct} />
        <TotalCard icon={MessageCircleHeart} label="Feedback em dia" value={totals.feedback_ok} total={totals.direct} />
        <TotalCard icon={Sprout} label="PDI em dia" value={totals.pdi_ok} total={totals.direct} />
        <div className={cn(CARD, "flex min-w-0 flex-col items-start gap-2.5 p-4 sm:flex-row sm:items-center sm:gap-3.5 sm:p-5")}>
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#e6f0f5] text-[#285f7a]">
            <UsersRound className="size-6" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className={cn("block text-sm font-medium", BODY)}>Gestores com equipe</span>
            <span className={cn("block text-2xl font-bold leading-tight tabular-nums", INK)}>
              {data.rows.length} <span className={cn("text-base font-semibold", MUTED)}>· {totals.direct} pessoas</span>
            </span>
          </span>
        </div>
      </div>

      <section className={cn(CARD, "overflow-hidden")}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef3f5] px-5 py-4">
          <div>
            <h2 className={cn("text-base font-semibold", INK)}>Por gestor</h2>
            <p className={cn("text-[12px]", MUTED)}>Clique para abrir o painel do gestor, com a ficha de cada pessoa</p>
          </div>
          <ChoiceChips
            label="Ordenar gestores"
            value={sort}
            onChange={setSort}
            options={[
              { value: "pendencias", label: "Mais pendências" },
              { value: "cobertura", label: "Menor cobertura" },
              { value: "nome", label: "Nome" },
            ]}
          />
        </header>
        <ul className="divide-y divide-[#eef3f5]">
          {rows.map((row) => (
            <li key={row.leader.id}>
              <Link
                href={`/equipe?gestor=${row.leader.id}`}
                className={cn("group grid gap-4 px-5 py-4 hover:bg-[#f8fbfc] md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto] md:items-center", FOCUS)}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <PersonPhoto person={row.leader} size="md" />
                  <span className="min-w-0">
                    <span className={cn("block truncate text-sm font-semibold", INK)}>{row.leader.name}</span>
                    <span className={cn("block truncate text-[12px]", MUTED)}>
                      {row.direct} {row.direct === 1 ? "pessoa direta" : "pessoas diretas"}
                    </span>
                    <span className={cn("block truncate text-[12px]", MUTED)}>Última 1:1 {daysLabel(row.last_one_on_one_days)}</span>
                  </span>
                </span>
                <span className="grid grid-cols-3 gap-4">
                  <CoverageBar label="1:1" value={row.one_on_one_ok} total={row.direct} />
                  <CoverageBar label="Feedback" value={row.feedback_ok} total={row.direct} />
                  <CoverageBar label="PDI" value={row.pdi_ok} total={row.direct} />
                </span>
                <span className="flex items-center justify-between gap-3 md:justify-end">
                  {row.with_alerts > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fdecea] px-2.5 py-1 text-[12px] font-semibold text-[#9f1f17]">
                      <AlertTriangle className="size-3.5" aria-hidden />
                      {row.with_alerts} com pendência
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#e5f5ee] px-2.5 py-1 text-[12px] font-semibold text-[#1c5f40]">Tudo em dia</span>
                  )}
                  <ChevronRight className="size-4 text-[#9fb1b8] transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={cn(CARD, "p-5")}>
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#eef3f5] text-[#4a6470]">
              <UserRoundX className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 className={cn("text-base font-semibold", INK)}>Sem gestor direto</h2>
              <p className={cn("text-[12px]", MUTED)}>Não entram em nenhum painel. Defina em PDI › Gestão › Gestores diretos.</p>
            </div>
          </div>
          {data.without_manager.length ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {data.without_manager.map((person) => (
                <li key={person.id} className="flex items-center gap-2 rounded-full border border-[#e6eef1] py-1 pl-1 pr-3 text-sm">
                  <PersonPhoto person={person} size="xs" />
                  <span className={BODY}>{person.name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={cn("mt-4 text-sm", MUTED)}>Todos têm gestor direto.</p>
          )}
        </section>

        <section className={cn(CARD, "space-y-4 p-5")}>
          <div>
            <h2 className={cn("text-base font-semibold", INK)}>Resumo semanal ao gestor</h2>
            <p className={cn("text-[12px]", MUTED)}>
              Toda segunda, às 8h10: o que pede ação na equipe e as datas da semana. Enquanto o painel está em teste, não sai para ninguém.
            </p>
          </div>
          <SwitchRow
            icon={BellRing}
            label="No sino do ORQESTRAI"
            hint="Um aviso com o número de pendências e o link para o painel"
            checked={settings.digest_bell_enabled}
            onChange={(value) => save("digest_bell_enabled", value)}
          />
          <SwitchRow
            icon={Mail}
            label="Por e-mail"
            hint="Pelo Microsoft 365, com a lista do que está pendente"
            checked={settings.digest_email_enabled}
            onChange={(value) => save("digest_email_enabled", value)}
          />
          <p className={cn("text-[12px]", MUTED)}>
            {saving ? "Salvando…" : data.digest_last_sent_at ? `Último envio: ${formatDay(data.digest_last_sent_at)}` : "Nenhum resumo enviado ainda."}
          </p>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </section>
      </div>
    </div>
  );
}
