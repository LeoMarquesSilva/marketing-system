"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BellRing, ChevronRight, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { atualizarDevolucoes, useDevolucoesVistagem, useRondaDasDevolucoes } from "@/hooks/use-devolucoes-vistagem";
import { papelVistagem, VISTAGEM_JURIDICO_PATH } from "@/lib/access-control";
import { inscreverEsteNavegador, suportaAvisosNoNavegador } from "@/lib/notifications/navegador";
import { enderecoDaDevolucao, PARAMETRO_PUBLICACAO, quandoDevolveu, TIPO_AVISO_DEVOLUCAO, type DevolucaoParaRefazer } from "@/lib/vistagem/devolucao-aviso";

const FECHADAS_KEY = "orqestrai:vistagem-devolvida-fechadas";
const CONVITE_KEY = "orqestrai:vistagem-devolvida-convite";
/** "Agora não" guarda o convite por 3 dias, como nos avisos de lead. */
const CONVITE_MS = 3 * 24 * 60 * 60 * 1000;
const NA_TELA = 3;

/** Cada devolução é uma: a mesma publicação devolvida de novo volta a aparecer. */
const chaveDe = (devolucao: Pick<DevolucaoParaRefazer, "id" | "em">) => `${devolucao.id}|${devolucao.em}`;

function lerFechadas(): string[] {
  try {
    const guardadas: unknown = JSON.parse(localStorage.getItem(FECHADAS_KEY) ?? "[]");
    return Array.isArray(guardadas) ? guardadas.filter((chave): chave is string => typeof chave === "string") : [];
  } catch {
    return [];
  }
}

function gravar(chave: string, valor: string): void {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    // Sem armazenamento, o aviso só volta a aparecer na próxima visita.
  }
}

function conviteRecusadoHaPouco(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(CONVITE_KEY)) < CONVITE_MS;
  } catch {
    return false;
  }
}

function legenda(devolucao: DevolucaoParaRefazer): string {
  const onde = devolucao.origem === "check" ? "no Check" : "na Conferência";
  return `Devolvida ${quandoDevolveu(devolucao.em, new Date())}${devolucao.por ? ` por ${devolucao.por}` : ""}, ${onde}`;
}

/** Lista das devolvidas: a mesma no cartão de aviso e no sino. */
export function ListaDeDevolucoes({ devolucoes, onAbrir }: { devolucoes: DevolucaoParaRefazer[]; onAbrir: (devolucao: DevolucaoParaRefazer) => void }) {
  return (
    <ul className="divide-y divide-[#eef3f5]">
      {devolucoes.map((devolucao) => (
        <li key={chaveDe(devolucao)}>
          <button
            type="button"
            onClick={() => onAbrir(devolucao)}
            className="group flex w-full items-center gap-2 px-4 py-2.5 text-left outline-none hover:bg-amber-50/70 focus-visible:bg-amber-50/70"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold tabular-nums text-[#0d2a38]">{devolucao.processo}</span>
              <span className="mt-0.5 line-clamp-2 block text-xs text-[#3b5560]">{devolucao.motivo}</span>
              <span className="mt-0.5 block text-xs text-[#7b929c]">{legenda(devolucao)}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-amber-700/60 group-hover:text-amber-800" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Vistagem devolvida para quem vistou (pedido de 17/12/2026): o cartão no canto da tela do ORQESTRAI, o convite para
 * ativar a notificação do computador e a resposta ao clique nela. Fica no layout: vale em qualquer tela do sistema.
 * A notificação com o ORQESTRAI em segundo plano é do service worker (public/sw.js).
 */
export function DevolucoesDaVistagemAvisos() {
  const { profile } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const userId = profile && papelVistagem(profile) ? profile.id : null;
  const devolucoes = useDevolucoesVistagem();
  const [fechadas, setFechadas] = useState<string[]>([]);
  const [convidar, setConvidar] = useState(false);
  const [ativando, setAtivando] = useState(false);
  const [erro, setErro] = useState("");
  useRondaDasDevolucoes(userId);

  useEffect(() => {
    const ler = () => setFechadas(lerFechadas());
    ler();
    // Fechou em uma aba, fecha nas outras.
    const mudou = (evento: StorageEvent) => {
      if (evento.key === FECHADAS_KEY) ler();
    };
    window.addEventListener("storage", mudou);
    return () => window.removeEventListener("storage", mudou);
  }, []);

  const fechar = useCallback((chaves: string[]) => {
    const proximas = [...new Set([...lerFechadas(), ...chaves])].slice(-100);
    gravar(FECHADAS_KEY, JSON.stringify(proximas));
    setFechadas(proximas);
  }, []);

  const reabrir = useCallback((id: string) => {
    const proximas = lerFechadas().filter((chave) => !chave.startsWith(`${id}|`));
    gravar(FECHADAS_KEY, JSON.stringify(proximas));
    setFechadas(proximas);
  }, []);

  useEffect(() => {
    if (!userId || !suportaAvisosNoNavegador()) return;
    if (Notification.permission === "granted") {
      inscreverEsteNavegador(userId).catch((falha: unknown) => console.warn("[avisos] inscrição do navegador", falha));
      return;
    }
    setConvidar(Notification.permission === "default" && !conviteRecusadoHaPouco());
  }, [userId]);

  useEffect(() => {
    if (!userId || !("serviceWorker" in navigator)) return;
    const aoReceber = (evento: MessageEvent<{ type?: string; url?: string } | null>) => {
      const dados = evento.data;
      if (!dados?.url) return;
      const publicacao = new URL(dados.url, window.location.origin).searchParams.get(PARAMETRO_PUBLICACAO);
      if (dados.type === TIPO_AVISO_DEVOLUCAO) {
        // Aba em foco: o cartão aparece aqui dentro e o service worker não precisa da notificação do computador.
        evento.ports[0]?.postMessage({ played: document.hasFocus() });
        if (publicacao) reabrir(publicacao);
        void atualizarDevolucoes();
      } else if (dados.type === "abrir-aviso") {
        evento.ports[0]?.postMessage({ played: true });
        router.push(dados.url);
      }
    };
    navigator.serviceWorker.addEventListener("message", aoReceber);
    return () => navigator.serviceWorker.removeEventListener("message", aoReceber);
  }, [userId, reabrir, router]);

  const ativar = async () => {
    if (!userId) return;
    setAtivando(true);
    setErro("");
    try {
      const permissao = await Notification.requestPermission();
      if (permissao === "denied") {
        setErro("O navegador bloqueou os avisos deste site. Libere no cadeado ao lado do endereço.");
        return;
      }
      if (permissao !== "granted") return;
      await inscreverEsteNavegador(userId);
      setConvidar(false);
    } catch (falha) {
      console.warn("[avisos] ativar", falha);
      setErro("Não foi possível ativar os avisos neste navegador.");
    } finally {
      setAtivando(false);
    }
  };

  if (!userId) return null;
  const naTela = devolucoes.filter((devolucao) => !fechadas.includes(chaveDe(devolucao)));
  // O convite só aparece na aba Vistagem, onde está quem vista.
  const mostrarConvite = convidar && pathname.startsWith(VISTAGEM_JURIDICO_PATH);
  if (!naTela.length && !mostrarConvite) return null;

  return (
    <div className="fixed right-5 top-[4.5rem] z-50 flex w-[min(23rem,calc(100vw-2.5rem))] flex-col gap-2">
      {naTela.length ? (
        <section role="status" aria-live="polite" aria-label="Vistagem devolvida" className="overflow-hidden rounded-2xl border border-amber-300 bg-background shadow-lg">
          <header className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-900">
            <Undo2 className="size-4 shrink-0" aria-hidden />
            <p className="flex-1 text-sm font-semibold">
              {naTela.length === 1 ? "Vistagem devolvida para você" : `${naTela.length} vistagens devolvidas para você`}
            </p>
            <button
              type="button"
              aria-label="Fechar o aviso (continua no sino)"
              title="Fechar o aviso (continua no sino)"
              className="rounded-md p-1 hover:bg-amber-100"
              onClick={() => fechar(naTela.map(chaveDe))}
            >
              <X className="size-4" aria-hidden />
            </button>
          </header>
          <ListaDeDevolucoes
            devolucoes={naTela.slice(0, NA_TELA)}
            onAbrir={(devolucao) => {
              fechar([chaveDe(devolucao)]);
              router.push(enderecoDaDevolucao(devolucao.id));
            }}
          />
          {naTela.length > NA_TELA ? <p className="border-t border-[#eef3f5] px-4 py-2 text-xs text-[#5a717b]">E mais {naTela.length - NA_TELA} no sino.</p> : null}
        </section>
      ) : null}

      {mostrarConvite ? (
        <section role="dialog" aria-labelledby="convite-vistagem-devolvida" className="rounded-2xl border bg-background p-4 shadow-lg">
          <div className="flex gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/10 text-amber-700">
              <BellRing className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <p id="convite-vistagem-devolvida" className="text-sm font-semibold">
                Saiba na hora quando uma vistagem voltar
              </p>
              <p className="text-xs text-muted-foreground">Uma notificação no canto da tela, mesmo com o ORQESTRAI em outra aba ou minimizado.</p>
              {erro ? <p className="text-xs text-destructive">{erro}</p> : null}
              <div className="flex gap-2 pt-2">
                <Button size="sm" onClick={() => void ativar()} disabled={ativando}>
                  {ativando ? "Ativando…" : "Ativar"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={ativando}
                  onClick={() => {
                    gravar(CONVITE_KEY, String(Date.now()));
                    setConvidar(false);
                  }}
                >
                  Agora não
                </Button>
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
