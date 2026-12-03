"use client";

import { useMemo, useState } from "react";
import {
  Bot,
  ClipboardCheck,
  Download,
  FileDown,
  Flame,
  Mail,
  MailOpen,
  MessageCircle,
  MousePointerClick,
  Search,
  Send,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { TEMPERATURA_ROTULO, type Temperatura } from "@/lib/leads/qualificacao";
import type { MaterialProduto } from "@/lib/leads/produtos";
import { ORIGEM_ROTULO, PERFIL_ROTULO, formatarTelefone } from "@/lib/leads/materiais";
import { ClientLogo } from "./email-marketing-visuals";
import type { Pessoa } from "./materiais-dados";

const TEMP_STYLE: Record<Temperatura, string> = {
  quente: "bg-rose-50 text-rose-800 ring-rose-200",
  morno: "bg-amber-50 text-amber-900 ring-amber-200",
  frio: "bg-sky-50 text-sky-800 ring-sky-200",
};

function quando(iso: string | null | undefined, comHora = true): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "short",
    ...(comHora ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function whatsappLink(phone: string | null): string | null {
  const d = phone?.replace(/\D/g, "");
  if (!d || d.length < 10) return null;
  return `https://wa.me/${d.length > 11 ? d : `55${d}`}`;
}

interface Passo {
  id: string;
  rotulo: string;
  icone: LucideIcon;
  feito: boolean;
  em: string | null;
}

/** As etapas de cada pessoa: quem veio do e-mail passa por recebeu → abriu → clicou → respondeu → baixou. */
function passosDe(p: Pessoa): Passo[] {
  const lead = p.lead;
  const baixou = (lead?.download_count ?? 0) > 0;
  if (p.origem === "email" && p.recebeuEm) {
    return [
      { id: "recebeu", rotulo: "Recebeu", icone: Send, feito: true, em: p.recebeuEm },
      { id: "abriu", rotulo: "Abriu", icone: MailOpen, feito: Boolean(p.abriuEm), em: p.abriuEm },
      { id: "clicou", rotulo: "Clicou no link", icone: MousePointerClick, feito: Boolean(p.clicouEm), em: p.clicouEm },
      { id: "respondeu", rotulo: "Respondeu o formulário", icone: ClipboardCheck, feito: Boolean(lead), em: lead?.created_at ?? null },
      { id: "baixou", rotulo: "Baixou o e-book", icone: FileDown, feito: baixou, em: lead?.first_download_at ?? null },
    ];
  }
  return [
    { id: "cadastrou", rotulo: "Cadastrou", icone: UserPlus, feito: true, em: lead?.created_at ?? null },
    { id: "baixou", rotulo: "Baixou o e-book", icone: FileDown, feito: baixou, em: lead?.first_download_at ?? null },
    { id: "respondeu", rotulo: "Respondeu as 5 perguntas", icone: ClipboardCheck, feito: Boolean(lead?.qualified_at), em: lead?.qualified_at ?? null },
  ];
}

/** Os passos lado a lado, ligados por um traço: cheio onde a pessoa já chegou. */
function Trilha({ pessoa }: { pessoa: Pessoa }) {
  const passos = passosDe(pessoa);
  return (
    <ol className="flex items-center" aria-label="Até onde chegou">
      {passos.map((passo, i) => {
        const Icone = passo.icone;
        return (
          <li key={passo.id} className="flex items-center">
            {i > 0 && <span className={cn("h-0.5 w-3 sm:w-4", passo.feito ? "bg-[#347796]" : "bg-[#dce9eb]")} aria-hidden />}
            <span
              title={`${passo.rotulo}${passo.feito && passo.em ? ` · ${quando(passo.em)}` : passo.feito ? "" : " · ainda não"}`}
              className={cn(
                "flex size-7 items-center justify-center rounded-full",
                passo.feito ? "bg-[#347796] text-white" : "bg-white text-[#9fb3bb] ring-1 ring-inset ring-[#dce9eb]"
              )}
            >
              <Icone className="size-3.5" />
              <span className="sr-only">
                {passo.rotulo}: {passo.feito ? "sim" : "ainda não"}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function TempPill({ pessoa }: { pessoa: Pessoa }) {
  const t = pessoa.lead?.temperature;
  if (!t) return null;
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium ring-1 ring-inset", TEMP_STYLE[t])}>
      {t === "quente" && <Flame className="size-3" />}
      {TEMPERATURA_ROTULO[t]}
    </span>
  );
}

function clienteDe(p: Pessoa): string | null {
  return p.grupo ?? p.empresa ?? null;
}

type Filtro = "interagiram" | "todos" | "responderam" | "contato" | "quentes" | "sorobo" | "naoabriram" | "whatsapp" | "instagram" | "outros";

const FILTROS: { id: Filtro; rotulo: string; teste: (p: Pessoa) => boolean }[] = [
  { id: "interagiram", rotulo: "Interagiram", teste: (p) => p.etapa >= 1 },
  { id: "responderam", rotulo: "Responderam", teste: (p) => Boolean(p.lead) },
  { id: "contato", rotulo: "Pediram contato", teste: (p) => p.lead?.answers?.contato === "sim" },
  { id: "quentes", rotulo: "Quentes", teste: (p) => p.lead?.temperature === "quente" },
  { id: "naoabriram", rotulo: "Ainda não abriram", teste: (p) => p.origem === "email" && p.etapa === 0 },
  { id: "sorobo", rotulo: "Só o robô abriu", teste: (p) => p.soRobo },
  { id: "whatsapp", rotulo: "WhatsApp do Dr. Daniel", teste: (p) => p.origem === "whatsapp" },
  { id: "instagram", rotulo: "Instagram", teste: (p) => p.origem === "instagram" },
  { id: "outros", rotulo: "Outros caminhos", teste: (p) => p.origem !== "email" && p.origem !== "whatsapp" && p.origem !== "instagram" },
  { id: "todos", rotulo: "Todos", teste: () => true },
];

function exportarCsv(pessoas: Pessoa[], material: MaterialProduto) {
  const linhas = [
    ["Nome", "E-mail", "WhatsApp", "Cliente", "Cargo", "Origem", "Abriu", "Clicou", "Respondeu", "Baixou", "Temperatura", "Pediu contato"],
    ...pessoas.map((p) => [
      p.nome ?? "",
      p.email,
      p.telefone ? formatarTelefone(p.telefone) : "",
      clienteDe(p) ?? "",
      p.cargo ?? "",
      ORIGEM_ROTULO[p.origem] ?? p.origem,
      p.abriuEm ? quando(p.abriuEm) : p.soRobo ? "só robô" : "",
      p.clicouEm ? quando(p.clicouEm) : "",
      p.lead ? quando(p.lead.created_at) : "",
      p.lead?.download_count ? `${p.lead.download_count}×` : "",
      p.lead?.temperature ? TEMPERATURA_ROTULO[p.lead.temperature] : "",
      p.lead?.answers?.contato === "sim" ? "Sim" : "",
    ]),
  ];
  const csv = linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ebook-${material.slug}-pessoas-${new Date().toLocaleDateString("sv-SE")}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Ficha da pessoa: linha do tempo do e-mail ao download, respostas e contato. */
function FichaPessoa({ pessoa, material, onClose }: { pessoa: Pessoa | null; material: MaterialProduto; onClose: () => void }) {
  if (!pessoa) return null;
  const passos = passosDe(pessoa);
  const lead = pessoa.lead;
  const wa = whatsappLink(pessoa.telefone);
  const cliente = clienteDe(pessoa);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="shrink-0 border-b border-[#eaf2f5] px-6 py-5 pr-12 text-left">
          <div className="flex items-start gap-4">
            <ClientLogo group={pessoa.grupo} company={pessoa.empresa} size="xl" />
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-lg leading-snug text-[#0d2a38]">{pessoa.nome ?? pessoa.email}</DialogTitle>
              <DialogDescription className="mt-0.5">
                {[pessoa.cargo, cliente].filter(Boolean).join(" · ") || pessoa.email}
              </DialogDescription>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex h-6 items-center rounded-full bg-[#eaf2f5] px-2 text-xs text-[#285f7a]">
                  {pessoa.origem === "email" ? "E-mail da campanha" : `Veio por ${ORIGEM_ROTULO[pessoa.origem] ?? pessoa.origem}`}
                </span>
                <TempPill pessoa={pessoa} />
                {lead?.answers?.contato === "sim" && (
                  <span className="inline-flex h-6 items-center rounded-full bg-[#347796] px-2 text-xs font-medium text-white">Pediu contato</span>
                )}
                {lead?.profile && (
                  <span className="inline-flex h-6 items-center rounded-full bg-[#f1f5f7] px-2 text-xs text-[#3b5560]">{PERFIL_ROTULO[lead.profile]}</span>
                )}
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <section className="px-6 py-5">
            <h3 className="mb-3 text-sm font-semibold text-[#0d2a38]">Caminho</h3>
            <ol className="space-y-0">
              {passos.map((passo, i) => {
                const Icone = passo.icone;
                return (
                  <li key={passo.id} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3">
                    <div className="flex flex-col items-center">
                      <span
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full",
                          passo.feito ? "bg-[#347796] text-white" : "bg-white text-[#9fb3bb] ring-1 ring-inset ring-[#dce9eb]"
                        )}
                      >
                        <Icone className="size-3.5" />
                      </span>
                      {i < passos.length - 1 && <span className={cn("w-0.5 flex-1", passos[i + 1].feito ? "bg-[#347796]" : "bg-[#dce9eb]")} />}
                    </div>
                    <div className="pb-4">
                      <p className={cn("text-sm", passo.feito ? "font-medium text-[#0d2a38]" : "text-[#5a717b]")}>{passo.rotulo}</p>
                      <p className="text-xs text-[#5a717b]">
                        {passo.feito ? (passo.em ? quando(passo.em) : "sim") : "ainda não"}
                        {passo.id === "recebeu" && pessoa.campanha ? ` · de ${pessoa.campanha.fromName}` : ""}
                        {passo.id === "baixou" && lead && lead.download_count > 1 ? ` · ${lead.download_count} vezes` : ""}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
            {pessoa.soRobo && (
              <p className="mt-1 flex items-start gap-2 rounded-md bg-[#f7fafb] px-3 py-2 text-xs text-[#3b5560]">
                <Bot className="mt-0.5 size-3.5 shrink-0 text-[#3e84a8]" />
                O filtro de segurança do servidor da empresa abriu o e-mail e os links assim que ele chegou; a pessoa ainda não abriu.
              </p>
            )}
          </section>

          {lead?.qualified_at && (
            <section className="space-y-2 border-t border-[#eaf2f5] px-6 py-5">
              <h3 className="text-sm font-semibold text-[#0d2a38]">Respostas</h3>
              <ul className="divide-y divide-[#eaf2f5]">
                {material.perguntas.map((p) => (
                  <li key={p.id} className="py-2 text-sm">
                    <p className="text-xs text-[#5a717b]">{p.titulo}</p>
                    <p className="text-[#0d2a38]">{p.opcoes.find((o) => o.valor === lead.answers?.[p.id])?.rotulo ?? "—"}</p>
                  </li>
                ))}
              </ul>
              {lead.reason && lead.temperature && (
                <p className="text-xs text-[#5a717b]">
                  Por que {TEMPERATURA_ROTULO[lead.temperature].toLowerCase()}: {lead.reason}
                </p>
              )}
            </section>
          )}

          <section className="border-t border-[#eaf2f5] px-6 py-5">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs text-[#5a717b]">E-mail</dt>
                <dd className="break-words text-[#0d2a38]">{pessoa.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5a717b]">WhatsApp / telefone</dt>
                <dd className="text-[#0d2a38]">{pessoa.telefone ? formatarTelefone(pessoa.telefone) : "Não informado"}</dd>
              </div>
            </dl>
          </section>
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[#eaf2f5] px-6 py-3 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
          <Button variant="secondary" className="gap-1.5" asChild>
            <a href={`mailto:${pessoa.email}`}>
              <Mail className="size-4" />
              E-mail
            </a>
          </Button>
          {wa && (
            <Button className="gap-1.5" asChild>
              <a href={wa} target="_blank" rel="noreferrer">
                <MessageCircle className="size-4" />
                WhatsApp
              </a>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const PAGINA = 40;

/** Quem recebeu, abriu, clicou, respondeu e baixou — cliente por cliente. */
export function PessoasDoMaterial({ pessoas, material }: { pessoas: Pessoa[]; material: MaterialProduto }) {
  const contagem = useMemo(() => Object.fromEntries(FILTROS.map((f) => [f.id, pessoas.filter(f.teste).length])) as Record<Filtro, number>, [pessoas]);
  const [filtro, setFiltro] = useState<Filtro | null>(null);
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(PAGINA);
  const [aberta, setAberta] = useState<Pessoa | null>(null);
  // Começa em "Interagiram" quando já há gente nessa etapa; senão, todos.
  const ativo: Filtro = filtro ?? (contagem.interagiram > 0 ? "interagiram" : "todos");

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const teste = FILTROS.find((f) => f.id === ativo)!.teste;
    return pessoas.filter(
      (p) =>
        teste(p) &&
        (!q ||
          (p.nome ?? "").toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (clienteDe(p) ?? "").toLowerCase().includes(q))
    );
  }, [pessoas, ativo, busca]);
  const visiveis = lista.slice(0, limite);

  return (
    <section className="overflow-hidden rounded-lg border border-[#dce9eb] bg-white shadow-sm">
      <header className="flex flex-col gap-3 border-b border-[#eaf2f5] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-[#eaf2f5] text-[#285f7a]">
            <Users className="size-4" />
          </span>
          <div>
            <h3 className="font-semibold text-[#0d2a38]">Quem leu, clicou e respondeu</h3>
            <p className="text-xs text-[#5a717b]">Cliente por cliente. Abertura e clique contam só pessoas, sem os robôs de segurança.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <div className="relative w-full lg:w-64">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setLimite(PAGINA);
              }}
              placeholder="Buscar pessoa ou cliente"
              className="pl-8"
              aria-label="Buscar pessoa ou cliente"
            />
          </div>
          <Button variant="outline" className="shrink-0 gap-1.5" disabled={!lista.length} onClick={() => exportarCsv(lista, material)}>
            <Download className="size-4" />
            <span className="hidden sm:inline">Exportar</span>
          </Button>
        </div>
      </header>

      <div className="-mx-1 flex gap-1.5 overflow-x-auto border-b border-[#eaf2f5] px-5 py-2.5 [scrollbar-width:none]" role="group" aria-label="Filtrar pessoas">
        {FILTROS.filter((f) => f.id === "todos" || f.id === "interagiram" || contagem[f.id] > 0).map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={ativo === f.id}
            onClick={() => {
              setFiltro(f.id);
              setLimite(PAGINA);
            }}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors",
              ativo === f.id ? "border-[#347796] bg-[#347796] font-medium text-white" : "border-[#dce9eb] bg-white text-[#3b5560] hover:bg-[#eaf2f5]"
            )}
          >
            {f.id === "sorobo" && <Bot className="size-3.5" />}
            {f.rotulo}
            <span className={cn("tabular-nums", ativo === f.id ? "text-white/80" : "text-muted-foreground")}>{contagem[f.id]}</span>
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-[#eaf2f5] text-[#285f7a]">
            <Users className="size-5" />
          </span>
          <p className="font-medium text-[#0d2a38]">{pessoas.length ? "Ninguém neste filtro" : "Ainda não há ninguém"}</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {pessoas.length
              ? "Troque o filtro para ver as outras pessoas."
              : "Quando o e-mail sair ou alguém se cadastrar pelo link, as pessoas aparecem aqui com cada passo."}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#eaf2f5]">
          {visiveis.map((p) => {
            const cliente = clienteDe(p);
            const wa = whatsappLink(p.telefone);
            return (
              <li key={p.key} className="grid gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-[#f5f9fa] lg:grid-cols-[minmax(0,1.4fr)_212px_minmax(0,0.9fr)_128px] lg:items-center">
                <button type="button" onClick={() => setAberta(p)} className="flex min-w-0 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]">
                  <ClientLogo group={p.grupo} company={p.empresa} size="md" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-[#0d2a38]">{p.nome ?? p.email}</span>
                    <span className="block truncate text-xs text-[#5a717b]">
                      {[cliente, p.cargo].filter(Boolean).join(" · ") || p.email}
                    </span>
                  </span>
                </button>
                <div className="flex items-center gap-2 pl-12 lg:pl-0">
                  <Trilha pessoa={p} />
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 pl-12 lg:pl-0">
                  {p.origem !== "email" && (
                    <span className="inline-flex h-6 items-center rounded-full bg-[#eaf2f5] px-2 text-xs text-[#285f7a]">{ORIGEM_ROTULO[p.origem] ?? p.origem}</span>
                  )}
                  <TempPill pessoa={p} />
                  {p.lead?.answers?.contato === "sim" && (
                    <span className="inline-flex h-6 items-center rounded-full bg-[#347796] px-2 text-xs font-medium text-white">Pediu contato</span>
                  )}
                  {p.soRobo && (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-[#f1f5f7] px-2 text-xs text-[#5a717b]" title="Só o filtro de segurança do servidor abriu">
                      <Bot className="size-3" />
                      só robô
                    </span>
                  )}
                  {p.ultimaAtividade && <span className="text-xs tabular-nums text-[#5a717b]">{quando(p.ultimaAtividade)}</span>}
                  {wa && (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`WhatsApp de ${p.nome ?? p.email}`}
                      className="ml-auto inline-flex size-8 items-center justify-center rounded-md text-[#285f7a] hover:bg-[#eaf2f5] lg:hidden"
                    >
                      <MessageCircle className="size-4" />
                    </a>
                  )}
                </div>
                <div className="hidden justify-end gap-1 lg:flex">
                  {wa && (
                    <Button variant="ghost" size="icon-sm" asChild aria-label={`WhatsApp de ${p.nome ?? p.email}`}>
                      <a href={wa} target="_blank" rel="noreferrer">
                        <MessageCircle className="size-4 text-[#285f7a]" />
                      </a>
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setAberta(p)}>
                    Ver ficha
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {lista.length > visiveis.length && (
        <div className="flex items-center justify-between gap-2 border-t border-[#eaf2f5] px-4 py-3">
          <span className="text-xs tabular-nums text-muted-foreground">
            Mostrando {visiveis.length} de {lista.length}
          </span>
          <Button variant="secondary" size="sm" onClick={() => setLimite((n) => n + PAGINA * 2)}>
            Mostrar mais
          </Button>
        </div>
      )}

      <FichaPessoa pessoa={aberta} material={material} onClose={() => setAberta(null)} />
    </section>
  );
}
