"use client";

import { useMemo, useState } from "react";
import { Check, Copy, LogIn, MonitorOff, UserX } from "lucide-react";
import { ChoiceChips } from "@/components/rh/form-controls";
import { AreaTile, PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import type { AccessOverview, AccessRow } from "@/lib/rh/desligamentos/types";
import { cn } from "@/lib/utils";
import { BODY, CARD, FOCUS, INK, MUTED } from "@/components/rh/equipe/equipe-visuals";

type Filter = "fora" | "nunca" | "sem_usuario" | "todos";

function statusOf(row: AccessRow, limit: number): { label: string; tone: string } {
  if (!row.has_user) return { label: "Sem acesso ao ORQESTRAI", tone: "bg-[#eef3f5] text-[#4a6470]" };
  if (row.days === null) return { label: "Nunca entrou", tone: "bg-[#fdecea] text-[#9f1f17]" };
  if (row.days > limit) return { label: `Há ${row.days} dias sem entrar`, tone: "bg-[#fdf3e1] text-[#7c510e]" };
  return { label: row.days === 0 ? "Entrou hoje" : row.days === 1 ? "Entrou ontem" : `Entrou há ${row.days} dias`, tone: "bg-[#e5f5ee] text-[#1c5f40]" };
}

/** Quem não entra no ORQESTRAI (substitui os "Desengajados" do Feedz). */
export function AcessosClient({ data }: { data: AccessOverview }) {
  const limit = data.limit_days;
  const groups = useMemo(
    () => ({
      fora: data.rows.filter((row) => row.has_user && row.days !== null && row.days > limit),
      nunca: data.rows.filter((row) => row.has_user && row.days === null),
      sem_usuario: data.rows.filter((row) => !row.has_user),
      todos: data.rows,
    }),
    [data.rows, limit]
  );
  const [filter, setFilter] = useState<Filter>(groups.fora.length || groups.nunca.length ? "fora" : "todos");
  const [copied, setCopied] = useState(false);
  const visible = filter === "fora" ? [...groups.fora, ...groups.nunca] : groups[filter];
  const emails = visible.map((row) => row.email).filter(Boolean) as string[];

  return (
    <div className="space-y-5">
      <p className={cn("max-w-3xl text-sm", BODY)}>
        Último acesso de cada pessoa ativa. Ajuda a lembrar quem precisa atualizar o PDI, confirmar comunicados ou responder pesquisas. O Painel do gestor mostra o mesmo por pessoa.
      </p>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { icon: MonitorOff, label: `Mais de ${limit} dias sem entrar`, value: groups.fora.length, tone: "bg-[#fdf3e1] text-[#9a6412]" },
          { icon: UserX, label: "Nunca entraram", value: groups.nunca.length, tone: "bg-[#fdecea] text-[#b3261e]" },
          { icon: LogIn, label: `Entraram nos últimos ${limit} dias`, value: data.rows.length - groups.fora.length - groups.nunca.length - groups.sem_usuario.length, tone: "bg-[#e5f5ee] text-[#1d7a4f]" },
          { icon: UserX, label: "Sem acesso ao sistema", value: groups.sem_usuario.length, tone: "bg-[#eef3f5] text-[#4a6470]" },
        ].map((item) => (
          <div key={item.label} className={cn(CARD, "flex min-w-0 flex-col items-start gap-2.5 p-4 sm:flex-row sm:items-center sm:gap-3.5 sm:p-5")}>
            <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", item.tone)}>
              <item.icon className="size-6" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className={cn("block text-sm font-medium", BODY)}>{item.label}</span>
              <span className={cn("block text-2xl font-bold tabular-nums", INK)}>{item.value}</span>
            </span>
          </div>
        ))}
      </div>

      <section className={cn(CARD, "overflow-hidden")}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef3f5] px-5 py-4">
          <ChoiceChips<Filter>
            label="Filtrar"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "fora", label: `Mais de ${limit} dias ou nunca`, count: groups.fora.length + groups.nunca.length },
              { value: "sem_usuario", label: "Sem acesso", count: groups.sem_usuario.length },
              { value: "todos", label: "Todos", count: groups.todos.length },
            ]}
          />
          <button
            type="button"
            disabled={!emails.length}
            onClick={async () => {
              await navigator.clipboard.writeText(emails.join("; "));
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            }}
            className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dce9eb] bg-white px-3 text-sm font-semibold text-[#3b5560] hover:bg-[#f4fafb] disabled:opacity-50", FOCUS)}
          >
            {copied ? <Check className="size-4 text-[#1d7a4f]" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied ? "E-mails copiados" : `Copiar e-mails (${emails.length})`}
          </button>
        </header>
        {visible.length ? (
          <ul className="divide-y divide-[#eef3f5]">
            {visible.map((row) => {
              const status = statusOf(row, limit);
              return (
                <li key={row.person.id} className="grid gap-2 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <span className="flex min-w-0 items-center gap-3">
                    <PersonPhoto person={row.person} size="md" />
                    <span className="min-w-0">
                      <span className={cn("block truncate text-sm font-semibold", INK)}>{row.person.name}</span>
                      <span className={cn("flex min-w-0 items-center gap-1.5 text-[12px]", MUTED)}>
                        {row.person.department && <AreaTile area={row.person.department} className="size-4 rounded [&_svg]:size-3" />}
                        <span className="truncate">{[row.person.position, row.person.department].filter(Boolean).join(" · ") || "Cargo não informado"}</span>
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 pl-[52px] sm:justify-end sm:pl-0">
                    <span className={cn("rounded-full px-2.5 py-0.5 text-[12px] font-semibold", status.tone)}>{status.label}</span>
                    {row.last_seen_at && (
                      <span className={cn("text-[12px] tabular-nums", MUTED)}>{new Date(row.last_seen_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={cn("px-5 py-8 text-center text-sm", MUTED)}>Ninguém neste filtro. Todos entraram nos últimos {limit} dias.</p>
        )}
      </section>
    </div>
  );
}
