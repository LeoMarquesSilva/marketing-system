"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Dices, Eye, EyeOff, Gift, Loader2, Medal, Minus, Plus, RotateCcw, ShieldCheck, Trophy, Users, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ChoiceCards, ChoiceChips, PersonPicker, Stepper, Switch, SwitchRow } from "@/components/rh/form-controls";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { GAMI_HR_ONLY } from "@/lib/access-control";
import { commsCall as call } from "@/lib/comunicados/client";
import { GAMI_ACTIONS, GAMI_MODELS, type GamiModel } from "@/lib/rh/gamificacao/catalog";
import { prizeText } from "@/lib/rh/gamificacao/rules";
import type { ActionRule, GamiSettings } from "@/lib/rh/gamificacao/types";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { cn } from "@/lib/utils";
import { ActionTile, BODY, CARD, FOCUS, INK, MODEL_ICON, MUTED, PRIMARY } from "./gami-visuals";

function Section({ title, subtitle, children, className }: { title: string; subtitle?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn(CARD, "space-y-4 p-5", className)}>
      <div>
        <h2 className={cn("text-base font-semibold", INK)}>{title}</h2>
        {subtitle && <p className={cn("text-[13px]", MUTED)}>{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

/** Limite por ciclo: 0 = sem limite. */
function LimitStepper({ value, onChange, disabled }: { value: number | null; onChange: (value: number | null) => void; disabled?: boolean }) {
  const current = value ?? 0;
  const set = (next: number) => onChange(next <= 0 ? null : Math.min(100, next));
  return (
    <div className={cn("inline-flex h-10 items-center rounded-lg border border-[#dce9eb] bg-white", disabled && "opacity-50")} role="group" aria-label="Limite por ciclo">
      <button type="button" disabled={disabled || current <= 0} onClick={() => set(current - 1)} aria-label="Diminuir limite" className={cn("grid h-full w-9 place-items-center rounded-l-lg text-[#285f7a] hover:bg-[#f4fafb] disabled:text-[#c3d0d4]", FOCUS)}>
        <Minus className="size-4" aria-hidden />
      </button>
      <span className="min-w-[6.5rem] border-x border-[#eef3f5] px-2 text-center text-sm font-semibold tabular-nums text-[#0d2a38]" aria-live="polite">
        {current ? `até ${current}` : "sem limite"}
      </span>
      <button type="button" disabled={disabled || current >= 100} onClick={() => set(current + 1)} aria-label="Aumentar limite" className={cn("grid h-full w-9 place-items-center rounded-r-lg text-[#285f7a] hover:bg-[#f4fafb] disabled:text-[#c3d0d4]", FOCUS)}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}

export function GamiSettingsTab({ settings: saved, rules: savedRules, people }: { settings: GamiSettings; rules: ActionRule[]; people: PdiPerson[] }) {
  const router = useRouter();
  const [settings, setSettings] = useState(saved);
  const [rules, setRules] = useState(savedRules);
  const [adding, setAdding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const settingsDirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const rulesDirty = JSON.stringify(rules) !== JSON.stringify(savedRules);
  const dirty = settingsDirty || rulesDirty;

  const patch = (next: Partial<GamiSettings>) => setSettings((current) => ({ ...current, ...next }));
  const patchRule = (key: ActionRule["key"], next: Partial<ActionRule>) => setRules((current) => current.map((rule) => (rule.key === key ? { ...rule, ...next } : rule)));
  const toggleModel = (model: GamiModel, on: boolean) => patch({ models: on ? [...settings.models, model] : settings.models.filter((item) => item !== model) });

  const byId = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const excluded = settings.excluded_employee_ids.map((id) => byId.get(id)).filter(Boolean) as PdiPerson[];
  const activeRules = rules.filter((rule) => rule.is_active).length;
  const preview = prizeText(settings);

  const applyReference = () =>
    setRules(GAMI_ACTIONS.map((action) => ({ key: action.key, points: action.reference.points, cycle_limit: action.reference.limit, is_active: true })));

  const save = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (settingsDirty) await call("/api/rh/gamificacao/configuracoes", { method: "PATCH", body: settings });
      if (rulesDirty) await call("/api/rh/gamificacao/acoes", { method: "PUT", body: rules });
      setSavedAt(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 pb-24">
      <Section title="Situação" subtitle="Desligada, a tela do colaborador mostra só um aviso e nada conta pontos.">
        <SwitchRow
          icon={ShieldCheck}
          label="Gamificação ligada"
          hint={settings.enabled ? "Os pontos do ciclo já contam" : "Ligue depois de escolher os modelos abaixo"}
          checked={settings.enabled}
          onChange={(enabled) => patch({ enabled })}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>
            <span className={cn("block text-sm font-medium", INK)}>Ciclo</span>
            <span className={cn("block text-xs", MUTED)}>A cota, os limites, o ranking e o prêmio recomeçam a cada ciclo</span>
          </span>
          <ChoiceChips
            label="Ciclo"
            value={settings.cycle}
            onChange={(cycle) => patch({ cycle })}
            options={[
              { value: "mensal", label: "Mensal" },
              { value: "trimestral", label: "Trimestral" },
            ]}
          />
        </div>
        {GAMI_HR_ONLY && (
          <p className="rounded-lg bg-[#fdf3e1] px-3 py-2 text-[13px] text-[#7c510e]">
            Em teste: só Pessoas e Cultura e administradores abrem a gamificação, e ninguém recebe aviso de pontos. A liberação para a equipe é feita depois.
          </p>
        )}
      </Section>

      <Section title="Modelos de referência" subtitle="Ligue um ou mais. Cada um vem com números de referência que você ajusta abaixo.">
        <ul className="grid gap-3 md:grid-cols-2">
          {GAMI_MODELS.map((model) => {
            const Icon = MODEL_ICON[model.key];
            const on = settings.models.includes(model.key);
            return (
              <li key={model.key} className={cn("flex gap-3 rounded-xl border p-4 transition-colors", on ? "border-[#9fd3da] bg-[#f4fbfc]" : "border-[#e6eff1] bg-white")}>
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", on ? "bg-[#d7f2f2] text-[#1f7f82]" : "bg-[#eef3f5] text-[#4a6470]")}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm font-semibold", INK)}>{model.title}</span>
                  <span className={cn("block text-[12px] font-medium", MUTED)}>Referência: {model.reference}</span>
                  <span className={cn("mt-1 block text-[13px] leading-5", BODY)}>{model.description}</span>
                </span>
                <Switch label={model.title} checked={on} onChange={(value) => toggleModel(model.key, value)} />
              </li>
            );
          })}
        </ul>
      </Section>

      {settings.models.includes("colegas") && (
        <Section title="Reconhecimento entre colegas" subtitle="Cada pessoa recebe a cota no começo do ciclo. O que não for usado não acumula.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className={cn("block text-sm font-medium", INK)}>Cota por pessoa no ciclo</span>
              <Stepper label="Cota" value={settings.peer_allowance} min={10} max={2000} step={10} suffix="pontos" onChange={(peer_allowance) => patch({ peer_allowance, peer_max_per_person: Math.min(settings.peer_max_per_person, peer_allowance) })} />
            </div>
            <div className="space-y-1.5">
              <span className={cn("block text-sm font-medium", INK)}>Máximo para a mesma pessoa</span>
              <Stepper label="Máximo por pessoa" value={settings.peer_max_per_person} min={5} max={settings.peer_allowance} step={5} suffix="pontos" onChange={(peer_max_per_person) => patch({ peer_max_per_person })} />
            </div>
          </div>
          <p className={cn("text-[13px]", MUTED)}>O teto por pessoa evita que a cota inteira vá para um amigo só (referência: Bonusly).</p>
        </Section>
      )}

      {settings.models.includes("acoes") && (
        <Section title="Pontos por ação" subtitle={`${activeRules} de ${rules.length} ações valendo pontos. O limite por ciclo impede que volume vire ranking.`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={cn("text-[13px]", MUTED)}>Feedbacks de boas práticas e o que veio do Feedz não contam.</p>
            <button type="button" onClick={applyReference} className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-[#0f5f70] hover:bg-[#eef6f8]", FOCUS)}>
              <RotateCcw className="size-4" aria-hidden />
              Usar a referência em todas
            </button>
          </div>
          <ul className="divide-y divide-[#eef3f5] rounded-xl border border-[#eef3f5]">
            {GAMI_ACTIONS.map((action) => {
              const rule = rules.find((item) => item.key === action.key)!;
              return (
                <li key={action.key} className={cn("grid gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4", !rule.is_active && "bg-[#fbfcfc]")}>
                  <span className="flex min-w-0 items-center gap-3">
                    <Switch label={action.label} checked={rule.is_active} onChange={(is_active) => patchRule(action.key, { is_active })} />
                    <ActionTile action={action.key} />
                    <span className="min-w-0">
                      <span className={cn("block text-sm", rule.is_active ? INK : MUTED)}>{action.label}</span>
                      <span className={cn("block text-[12px]", MUTED)}>
                        {action.module} · referência {action.reference.points} pts{action.reference.limit ? `, até ${action.reference.limit}` : ""}
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 sm:contents">
                    <Stepper label={`Pontos de ${action.label}`} value={rule.points} min={0} max={1000} step={5} suffix="pts" onChange={(value) => patchRule(action.key, { points: value })} />
                    <LimitStepper value={rule.cycle_limit} onChange={(cycle_limit) => patchRule(action.key, { cycle_limit })} />
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <Section title="Ranking" subtitle="O que o colaborador vê. A Gestão sempre vê o ranking completo.">
        <ChoiceCards
          label="Visibilidade do ranking"
          value={settings.ranking_visibility}
          onChange={(ranking_visibility) => patch({ ranking_visibility })}
          className="md:grid-cols-3"
          options={[
            { value: "completo", title: "Completo", description: "Todos veem a lista inteira de quem concorre.", icon: Users },
            { value: "top3", title: "Três primeiros", description: "Todos veem o pódio e a própria posição. Ninguém é exposto no fim da lista.", icon: Trophy },
            { value: "so_rh", title: "Só a própria posição", description: "A lista fica com Pessoas e Cultura; cada um vê só onde está.", icon: EyeOff },
          ]}
        />
      </Section>

      <Section title="Prêmio" subtitle="Como o ciclo é premiado. Os vencedores aparecem em Prêmios para você confirmar.">
        <ChoiceCards
          label="Regra do prêmio"
          value={settings.prize_mode}
          onChange={(prize_mode) => patch({ prize_mode, prize_goal: prize_mode === "meta" && !settings.prize_goal ? 500 : settings.prize_goal })}
          className="md:grid-cols-2 xl:grid-cols-3"
          options={[
            { value: "nenhum", title: "Sem prêmio", description: "Os pontos valem pelo reconhecimento.", icon: Eye },
            { value: "meta", title: "Meta de pontos", description: "Todo mundo que passar da meta ganha. Ninguém disputa com ninguém.", icon: Gift },
            { value: "top", title: "Primeiros do ranking", description: "Os N primeiros do ciclo ganham.", icon: Trophy },
            { value: "sorteio", title: "Sorteio", description: "Sorteio entre quem foi reconhecido por vários colegas diferentes.", icon: Dices },
            { value: "destaque_civil", title: "Destaque por valor CIVIL", description: "Quem foi mais reconhecido em cada um dos cinco valores.", icon: Medal },
          ]}
        />
        {settings.prize_mode !== "nenhum" && (
          <div className="grid gap-4 border-t border-[#eef3f5] pt-4 sm:grid-cols-2">
            <label className="space-y-1.5 sm:col-span-2">
              <span className={cn("block text-sm font-medium", INK)}>O que a pessoa ganha</span>
              <Input value={settings.prize_description ?? ""} onChange={(event) => patch({ prize_description: event.target.value.slice(0, 500) || null })} placeholder="Ex.: vale-presente, folga, almoço com o sócio" />
            </label>
            <label className="space-y-1.5">
              <span className={cn("block text-sm font-medium", INK)}>Valor por pessoa (opcional)</span>
              <span className="flex h-10 items-center rounded-md border border-input bg-white pl-3 text-sm focus-within:ring-2 focus-within:ring-[#47cdd0]/60">
                <span className={MUTED}>R$</span>
                <input
                  inputMode="decimal"
                  value={settings.prize_value === null ? "" : String(settings.prize_value).replace(".", ",")}
                  onChange={(event) => {
                    const raw = event.target.value.replace(/[^\d,]/g, "").replace(",", ".");
                    patch({ prize_value: raw ? Math.min(100000, Number(raw) || 0) : null });
                  }}
                  placeholder="0,00"
                  className="h-full min-w-0 flex-1 bg-transparent px-2 outline-none"
                />
              </span>
            </label>
            {settings.prize_mode === "meta" && (
              <div className="space-y-1.5">
                <span className={cn("block text-sm font-medium", INK)}>Meta no ciclo</span>
                <Stepper label="Meta de pontos" value={settings.prize_goal ?? 500} min={50} max={100000} step={50} suffix="pontos" onChange={(prize_goal) => patch({ prize_goal })} />
              </div>
            )}
            {settings.prize_mode === "top" && (
              <div className="space-y-1.5">
                <span className={cn("block text-sm font-medium", INK)}>Quantos ganham</span>
                <Stepper label="Primeiros do ranking" value={settings.prize_top_n} min={1} max={20} suffix={settings.prize_top_n === 1 ? "pessoa" : "pessoas"} onChange={(prize_top_n) => patch({ prize_top_n })} />
              </div>
            )}
            {settings.prize_mode === "sorteio" && (
              <div className="space-y-1.5">
                <span className={cn("block text-sm font-medium", INK)}>Entra no sorteio quem recebeu pontos de</span>
                <Stepper label="Colegas diferentes" value={settings.prize_min_givers} min={1} max={20} suffix={settings.prize_min_givers === 1 ? "colega" : "colegas"} onChange={(prize_min_givers) => patch({ prize_min_givers })} />
              </div>
            )}
            {preview && <p className={cn("rounded-lg bg-[#f4f9fa] px-3 py-2 text-[13px] sm:col-span-2", BODY)}>O colaborador lê: “{preview}”</p>}
          </div>
        )}
      </Section>

      <Section title="Quem fica fora da disputa" subtitle="Continua dando e recebendo pontos, mas não entra no ranking nem no prêmio.">
        <SwitchRow label="Sócios" hint="Sócio de Área e Sócio Patrimonial, pelo cargo no cadastro" checked={settings.exclude_partners} onChange={(exclude_partners) => patch({ exclude_partners })} />
        <div className="space-y-2 border-t border-[#eef3f5] pt-4">
          <span className={cn("block text-sm font-medium", INK)}>Pessoas que postam por função</span>
          <span className={cn("block text-xs", MUTED)}>Ex.: quem publica as artes de aniversário no mural. No Feedz, essa conta liderava o ranking pelo volume.</span>
          {excluded.length > 0 && (
            <ul className="flex flex-wrap gap-2 pt-1">
              {excluded.map((person) => (
                <li key={person.id} className="flex items-center gap-2 rounded-full border border-[#e6eef1] py-1 pl-1 pr-1.5 text-sm">
                  <PersonPhoto person={person} size="xs" />
                  <span className={BODY}>{person.name}</span>
                  <button
                    type="button"
                    aria-label={`Tirar ${person.name} da lista`}
                    onClick={() => patch({ excluded_employee_ids: settings.excluded_employee_ids.filter((id) => id !== person.id) })}
                    className={cn("rounded-full p-1 text-[#7d939b] hover:bg-[#f4f8f9] hover:text-[#0d2a38]", FOCUS)}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <PersonPicker
            label="Adicionar pessoa"
            value={adding}
            people={people.filter((person) => !settings.excluded_employee_ids.includes(person.id))}
            placeholder="Adicionar pessoa"
            onChange={(id) => {
              if (id) patch({ excluded_employee_ids: [...settings.excluded_employee_ids, id] });
              setAdding(null);
            }}
            className="max-w-sm"
          />
        </div>
      </Section>

      <div className={cn("sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e1ebee] bg-white/95 px-4 py-3 shadow-[0_10px_30px_-12px_rgba(4,32,47,0.35)] backdrop-blur", !dirty && !error && !savedAt && "hidden")}>
        <p className={cn("text-sm", error ? "text-red-700" : BODY)}>{error ?? (dirty ? "Há alterações não salvas." : `Salvo às ${savedAt}.`)}</p>
        {dirty && (
          <span className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setSettings(saved);
                setRules(savedRules);
                setError(null);
              }}
              className={cn("h-10 rounded-lg px-4 text-sm font-semibold hover:bg-[#f4f8f9]", BODY, FOCUS)}
            >
              Descartar
            </button>
            <button type="button" onClick={save} disabled={busy} className={cn("inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold", PRIMARY, FOCUS)}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Salvar configurações
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
