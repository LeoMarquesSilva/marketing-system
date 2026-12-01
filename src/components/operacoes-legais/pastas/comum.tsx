"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { Ban, Bot, BriefcaseBusiness, CircleCheck, ClipboardCheck, FolderPlus, FolderSymlink, LoaderCircle, RotateCcw, UserRound } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { canSeePastasPath } from "@/lib/access-control";
import { authFetch } from "@/lib/auth-fetch";
import { ROTULO_STATUS, ROTULO_TIPO, type Solicitacao, type TipoSolicitacao } from "@/lib/pastas/tipos";
import { Selo, type TomSelo } from "../vistagem/ui";

/* ------------------------------------------------------------------ API */

const BASE = "/api/operacoes-legais/pastas";

/** Erro da API, com o erro de cada campo do formulário quando houver. */
export class ErroDaApi extends Error {
  constructor(
    message: string,
    readonly erros: Record<string, string> = {}
  ) {
    super(message);
  }
}

async function ler<T>(resposta: Response): Promise<T> {
  const corpo = (await resposta.json().catch(() => null)) as (T & { error?: string; erros?: Record<string, string> }) | null;
  if (!resposta.ok) throw new ErroDaApi(corpo?.error ?? "Não foi possível concluir a operação.", corpo?.erros ?? {});
  return corpo as T;
}

function comCorpo(metodo: string, corpo?: unknown): RequestInit {
  return { method: metodo, headers: corpo === undefined ? undefined : { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) };
}

export const pastasApi = {
  get: async <T,>(caminho = "") => ler<T>(await authFetch(`${BASE}${caminho}`)),
  post: async <T,>(caminho: string, corpo?: unknown) => ler<T>(await authFetch(`${BASE}${caminho}`, comCorpo("POST", corpo))),
  patch: async <T,>(caminho: string, corpo: unknown) => ler<T>(await authFetch(`${BASE}${caminho}`, comCorpo("PATCH", corpo))),
};

export function mensagemDeErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : "Não foi possível concluir a operação.";
}

/* ------------------------------------------------------------------ acesso */

/** A tela abre para quem pode: Solicitações para quem pede; a fila e a conferência, para o cadastro. */
export function AcessoPastas({ children }: { children: ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const caminho = usePathname();
  const permitido = Boolean(user) && canSeePastasPath(profile, caminho);
  useEffect(() => {
    if (!loading && !permitido) router.replace("/");
  }, [loading, permitido, router]);
  if (loading || !permitido) {
    return (
      <div className="flex min-h-[48vh] items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-label="Carregando" />
      </div>
    );
  }
  return <>{children}</>;
}

/* ------------------------------------------------------------------ datas */

const FUSO_MS = 3 * 60 * 60 * 1000;

function emBrasilia(iso: string): string {
  return new Date(new Date(iso).getTime() - FUSO_MS).toISOString();
}

/** "30/11/2026" de um dia (AAAA-MM-DD) ou de um instante. */
export function dataCurta(valor: string | null | undefined): string {
  if (!valor) return "—";
  const dia = valor.length === 10 ? valor : emBrasilia(valor).slice(0, 10);
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
}

/** "30/11 às 14:32" (Brasília). */
export function quando(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = emBrasilia(iso);
  return `${t.slice(8, 10)}/${t.slice(5, 7)} às ${t.slice(11, 16)}`;
}

/** Há quanto tempo o pedido espera: "hoje", "ontem", "há 3 dias". */
export function idade(iso: string, agora = Date.now()): string {
  const hoje = emBrasilia(new Date(agora).toISOString()).slice(0, 10);
  const dia = emBrasilia(iso).slice(0, 10);
  const dias = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`)) / 86_400_000);
  if (dias <= 0) return "hoje";
  if (dias === 1) return "ontem";
  return `há ${dias} dias`;
}

export function diasDesde(iso: string, agora = Date.now()): number {
  return Math.max(0, Math.floor((agora - Date.parse(iso)) / 86_400_000));
}

/* ------------------------------------------------------------------ selos */

const ICONE_TIPO: Record<TipoSolicitacao, LucideIcon> = { abertura_agendamentos: FolderSymlink, abertura: FolderPlus, servico: BriefcaseBusiness };
const TOM_TIPO: Record<TipoSolicitacao, TomSelo> = { abertura_agendamentos: "escuro", abertura: "marca", servico: "ia" };

export function SeloTipo({ tipo }: { tipo: TipoSolicitacao }) {
  return (
    <Selo tom={TOM_TIPO[tipo]} icone={ICONE_TIPO[tipo]}>
      {ROTULO_TIPO[tipo]}
    </Selo>
  );
}

/** Corrigido pelo jurídico depois da última devolução (volta à fila com destaque). */
export function foiCorrigido(s: Pick<Solicitacao, "status" | "corrigidoEm" | "devolvidoEm">): boolean {
  return s.status === "pendente" && Boolean(s.corrigidoEm) && (!s.devolvidoEm || s.corrigidoEm! >= s.devolvidoEm);
}

export function SeloStatus({ s }: { s: Pick<Solicitacao, "status" | "assumidoPor" | "corrigidoEm" | "devolvidoEm"> }) {
  switch (s.status) {
    case "pendente":
      if (foiCorrigido(s)) return <Selo tom="alerta" icone={RotateCcw}>Corrigido pelo jurídico</Selo>;
      return s.assumidoPor ? (
        <Selo tom="marca" icone={UserRound} titulo={`Assumido por ${s.assumidoPor}`}>
          Com {primeiroNome(s.assumidoPor)}
        </Selo>
      ) : (
        <Selo tom="alerta">Na fila, sem dono</Selo>
      );
    case "robo":
      return <Selo tom="marca" icone={Bot}>{ROTULO_STATUS.robo}</Selo>;
    case "corrigir":
      return <Selo tom="perigo" icone={RotateCcw}>{ROTULO_STATUS.corrigir}</Selo>;
    case "conferir":
      return <Selo tom="ia" icone={ClipboardCheck}>{ROTULO_STATUS.conferir}</Selo>;
    case "cumprido":
      return <Selo tom="sucesso" icone={CircleCheck}>{ROTULO_STATUS.cumprido}</Selo>;
    case "cancelado":
      return <Selo tom="neutro" icone={Ban}>{ROTULO_STATUS.cancelado}</Selo>;
  }
}

/** "Natalia Borges Breve" → "Natalia Borges": o bastante para reconhecer na lista. */
export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/).slice(0, 2).join(" ");
}

export function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
