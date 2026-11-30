"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarHeart, Cake, Handshake, Heart, Loader2, Mail, MessageCircle, PartyPopper, Trophy, UserRoundSearch, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SwitchRow } from "@/components/rh/form-controls";
import { EmployeeAvatar } from "@/components/ferias/employee-avatar";
import { celebCall } from "@/lib/celebracoes/client";
import type { CelebSettings, ManageData } from "@/lib/celebracoes/types";
import { cn } from "@/lib/utils";
import { CARD, FOCUS, INK, MUTED, PRIMARY } from "./celeb-visuals";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Cores das séries do gráfico por mês (mesma ordem da legenda). */
const SERIES = [
  { key: "datas", label: "Datas", color: "#c9973f" },
  { key: "conquista", label: "Conquistas", color: "#48466e" },
  { key: "reconhecimento", label: "Reconhecimentos", color: "#2f8a5a" },
  { key: "outro", label: "Celebrações", color: "#c25b7a" },
  { key: "aviso", label: "Avisos", color: "#8aa3ad" },
] as const;

function Stat({ label, value, hint, icon: Icon }: { label: string; value: string | number; hint?: string; icon: typeof Heart }) {
  return (
    <div className={cn(CARD, "flex min-w-0 items-start gap-3 p-4 sm:gap-4 sm:p-5")}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#fbefd6] text-[#9b6b1e] sm:size-12">
        <Icon className="size-5 sm:size-6" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium leading-tight text-[#3b5560]">{label}</span>
        <span className={cn("text-[1.75rem] font-bold leading-tight tabular-nums sm:text-3xl", INK)}>{value}</span>
        {hint && <span className={cn("hidden text-xs leading-snug sm:block", MUTED)}>{hint}</span>}
      </span>
    </div>
  );
}

const DAY = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });

export function GestaoCelebracoesClient({ initial }: { initial: ManageData }) {
  const [data, setData] = useState(initial);
  const [settings, setSettings] = useState<CelebSettings>(initial.settings);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(settings) !== JSON.stringify(data.settings);
  const set = <K extends keyof CelebSettings>(key: K, value: CelebSettings[K]) => setSettings((current) => ({ ...current, [key]: value }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await celebCall<CelebSettings>("/api/rh/celebracoes", { method: "PUT", body: settings });
      setSettings(saved);
      setData((current) => ({ ...current, settings: saved }));
      setNotice("Configurações salvas.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  const max = Math.max(1, ...data.months.map((month) => SERIES.reduce((sum, series) => sum + month[series.key], 0)));
  const active = data.uncelebrated.length + data.totals.people90;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,#fdf4e3,#f6e3bd)] text-[#9b6b1e] ring-1 ring-[#efd9a9] sm:size-14">
          <PartyPopper className="size-6 sm:size-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className={cn("text-2xl font-bold leading-tight sm:text-[1.75rem]", INK)}>Celebrações</h2>
          <p className={cn("mt-0.5 text-sm sm:text-[0.95rem]", MUTED)}>Quem foi celebrado, quem ficou de fora e como o mural se comporta.</p>
        </div>
        <Link href="/celebracoes" className={cn("inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-6 text-base font-semibold sm:w-auto", PRIMARY, FOCUS)}>
          <PartyPopper className="size-5" aria-hidden />
          Abrir o mural
        </Link>
      </div>

      {data.locked && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          O mural está em teste: só o RH e os administradores enxergam. Enquanto isso, as datas não avisam ninguém e o resumo semanal não sai.
        </p>
      )}

      <section aria-label="Últimos 90 dias" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Celebrações" value={data.totals.posts90} hint="Publicadas nos últimos 90 dias" icon={PartyPopper} />
        <Stat label="Pessoas celebradas" value={`${data.totals.people90} de ${active}`} hint="Ativas com ao menos uma celebração em 90 dias" icon={Users} />
        <Stat label="Curtidas" value={data.totals.likes90} hint="Nas celebrações dos últimos 90 dias" icon={Heart} />
        <Stat label="Mensagens" value={data.totals.comments90} hint="Nas celebrações dos últimos 90 dias" icon={MessageCircle} />
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="por-mes" className={cn(CARD, "p-5")}>
          <h3 id="por-mes" className={cn("text-base font-semibold", INK)}>
            Celebrações por mês
          </h3>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1" aria-label="Legenda">
            {SERIES.map((series) => (
              <li key={series.key} className={cn("inline-flex items-center gap-1.5 text-xs", MUTED)}>
                <span className="size-2.5 rounded-sm" style={{ backgroundColor: series.color }} aria-hidden />
                {series.label}
              </li>
            ))}
          </ul>
          <div className="mt-4 grid h-48 grid-cols-12 items-end gap-1.5 sm:gap-2">
            {data.months.map((month) => {
              const total = SERIES.reduce((sum, series) => sum + month[series.key], 0);
              const name = MONTHS[Number(month.month.slice(5, 7)) - 1];
              return (
                <div key={month.month} className="flex h-full min-w-0 flex-col items-center justify-end gap-1">
                  <span className={cn("text-xs tabular-nums", total ? INK : "text-transparent")}>{total || "0"}</span>
                  <div
                    className="flex w-full max-w-9 flex-col-reverse overflow-hidden rounded-md bg-[#f1f5f6]"
                    style={{ height: `${Math.max(4, (total / max) * 100)}%` }}
                    role="img"
                    aria-label={`${name}: ${SERIES.map((series) => `${month[series.key]} ${series.label.toLowerCase()}`).join(", ")}`}
                  >
                    {SERIES.map((series) =>
                      month[series.key] ? <span key={series.key} style={{ height: `${(month[series.key] / Math.max(total, 1)) * 100}%`, backgroundColor: series.color }} /> : null,
                    )}
                  </div>
                  <span className={cn("text-xs", MUTED)}>{name}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="sem-celebracao" className={cn(CARD, "p-5")}>
          <h3 id="sem-celebracao" className={cn("flex items-center gap-2 text-base font-semibold", INK)}>
            <UserRoundSearch className="size-5 text-[#3e84a8]" aria-hidden />
            Sem celebração em 90 dias
          </h3>
          <p className={cn("mt-1 text-sm", MUTED)}>Ninguém vê esta lista além do RH. Uma conquista ou um reconhecimento resolve.</p>
          {data.uncelebrated.length ? (
            <ul className="mt-3 max-h-[26rem] space-y-1 overflow-y-auto pr-1">
              {data.uncelebrated.map((person) => (
                <li key={person.id} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
                  <EmployeeAvatar name={person.name} avatarUrl={person.avatarUrl} className="h-9 w-9" />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-sm font-medium", INK)}>{person.name}</span>
                    <span className={cn("block truncate text-xs", MUTED)}>
                      {person.department ?? "Sem área"} · {person.lastCelebrated ? `última em ${DAY.format(new Date(person.lastCelebrated)).replace(".", "")}` : "nenhuma ainda"}
                    </span>
                  </span>
                  <Link href={`/celebracoes?celebrar=${person.id}`} className={cn("inline-flex h-10 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-[#0f5f70] hover:bg-[#eef6f8]", FOCUS)}>
                    Celebrar
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={cn("mt-3 rounded-xl bg-[#eaf4ee] px-4 py-3 text-sm text-[#2f6b47]")}>Todo mundo foi celebrado nos últimos 90 dias.</p>
          )}
        </section>
      </div>

      <section aria-labelledby="config" className={cn(CARD, "p-5")}>
        <h3 id="config" className={cn("flex items-center gap-2 text-base font-semibold", INK)}>
          <CalendarHeart className="size-5 text-[#b8863b]" aria-hidden />
          Datas automáticas e resumo
        </h3>
        <p className={cn("mt-1 text-sm", MUTED)}>Saem às 8h; no fim de semana, na sexta ou na segunda. A arte é a que o Marketing sobe no botão Artes da tela inicial.</p>
        <div className="mt-4 grid gap-5 lg:grid-cols-3">
          {(
            [
              { flag: "birthday_enabled", message: "birthday_message", label: "Aniversário", icon: Cake },
              { flag: "tenure_enabled", message: "tenure_message", label: "Tempo de casa", icon: Trophy },
              { flag: "welcome_enabled", message: "welcome_message", label: "Boas-vindas", icon: Handshake },
            ] as const
          ).map((entry) => (
            <div key={entry.flag} className="space-y-2 rounded-xl border border-[#e6eef0] p-4">
              <SwitchRow checked={settings[entry.flag]} onChange={(value) => set(entry.flag, value)} label={entry.label} icon={entry.icon} />
              <textarea
                value={settings[entry.message]}
                onChange={(event) => set(entry.message, event.target.value.slice(0, 500))}
                rows={3}
                disabled={!settings[entry.flag]}
                aria-label={`Mensagem de ${entry.label.toLowerCase()}`}
                className="w-full resize-y rounded-lg border border-[#cfdde2] bg-white px-3 py-2 text-sm leading-6 text-[#22404d] focus:border-[#47cdd0] focus:outline-none focus:ring-2 focus:ring-[#47cdd0]/30 disabled:bg-[#f4f7f8] disabled:text-[#7b929c]"
              />
            </div>
          ))}
        </div>
        <SwitchRow
          className="mt-5 rounded-xl border border-[#e6eef0] p-4"
          checked={settings.digest_enabled}
          onChange={(value) => set("digest_enabled", value)}
          label="Resumo semanal ao gestor"
          hint="Toda segunda, às 8h, um e-mail para cada gestor direto com as datas do time na semana."
          icon={Mail}
        />
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          {notice && !dirty && <span role="status" className="mr-auto text-sm text-emerald-700">{notice}</span>}
          {error && <span role="alert" className="mr-auto text-sm text-red-700">{error}</span>}
          <Button variant="ghost" className="h-11" onClick={() => setSettings(data.settings)} disabled={!dirty || saving}>
            Desfazer
          </Button>
          <Button className={cn("h-11 rounded-xl px-5", PRIMARY)} onClick={save} disabled={!dirty || saving}>
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Salvar configurações
          </Button>
        </div>
      </section>
    </div>
  );
}
