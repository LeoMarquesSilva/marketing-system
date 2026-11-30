"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CheckCircle2, Clock3, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { useAuth } from "@/contexts/auth-context";
import { canSeeComms } from "@/lib/access-control";
import { COMMS_READ_EVENT, commsCall } from "@/lib/comunicados/client";
import { isPendingAck } from "@/lib/comunicados/rules";
import type { FeedItem } from "@/lib/comunicados/types";
import { cn } from "@/lib/utils";
import { ArtImage, BodyText, CtaButton, INK, MUTED, PRIMARY, TagChip, formatDayTime } from "./comms-visuals";

const CHECKED_KEY = "comunicados:obrigatorio-conferido";
const DISMISSED_KEY = "comunicados:obrigatorio-adiado";

function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function readStorage(storage: "local" | "session", key: string): string | null {
  try {
    return (storage === "local" ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage: "local" | "session", key: string, value: string) {
  try {
    (storage === "local" ? window.localStorage : window.sessionStorage).setItem(key, value);
  } catch {
    // Navegador sem armazenamento: a janela só volta a aparecer.
  }
}

/**
 * Janela da entrada para a leitura obrigatória: o comunicado aparece inteiro, com "Li e estou
 * ciente" e "Ver depois" (volta no dia seguinte). Confere uma vez por sessão do navegador
 * (cada chamada conta CPU na Vercel) e espera outro aviso aberto fechar.
 */
export function ComunicadoObrigatorioInvite() {
  const pathname = usePathname();
  const { profile } = useAuth();
  const [items, setItems] = useState<FeedItem[]>([]);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Confirmação acabou de dar certo: mostra o "pronto" antes de fechar ou passar para o próximo. */
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!profile || !canSeeComms(profile)) return;
    // Na página e na Gestão de comunicados a pessoa já está no assunto: a janela não abre por cima.
    if (pathname.startsWith("/comunicados") || pathname.startsWith("/rh/comunicados")) return;
    if (readStorage("local", DISMISSED_KEY) === today()) return;
    const sessionKey = `${CHECKED_KEY}:${profile.id}`;
    if (readStorage("session", sessionKey)) return;
    let cancelled = false;
    let timer: number | undefined;
    const showWhenFree = () => {
      if (cancelled) return;
      if (document.querySelector('[role="dialog"]')) {
        timer = window.setTimeout(showWhenFree, 1500);
        return;
      }
      setOpen(true);
    };
    commsCall<{ items: FeedItem[] }>("/api/comunicados/pendentes")
      .then((data) => {
        if (cancelled) return;
        writeStorage("session", sessionKey, "1");
        if (data.items.length) {
          setItems(data.items);
          timer = window.setTimeout(showWhenFree, 900);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Só na entrada: trocar de página não dispara de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const item = items[index];
  if (!item) return null;

  const postpone = () => {
    writeStorage("local", DISMISSED_KEY, today());
    setOpen(false);
  };

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const { acknowledged_at } = await commsCall<{ acknowledged_at: string }>(`/api/comunicados/${item.id}/ciente`, { method: "POST" });
      // O mural da tela inicial está aberto por trás: avisa para ele tirar o "Confirme a leitura".
      window.dispatchEvent(new CustomEvent(COMMS_READ_EVENT, { detail: { id: item.id, acknowledged_at } }));
      setDone(true);
      window.setTimeout(() => {
        setDone(false);
        if (index + 1 < items.length) setIndex(index + 1);
        else setOpen(false);
      }, 1400);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : postpone())}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl" showCloseButton={false}>
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-6 py-3 text-sm font-semibold text-amber-900">
          <ShieldCheck className="size-4" aria-hidden />
          Leitura obrigatória
          {items.length > 1 && <span className="ml-auto font-medium text-amber-800">{index + 1} de {items.length}</span>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="space-y-3 px-6 pb-5 pt-5">
            <TagChip tag={item.tag} />
            <DialogTitle className={cn("text-xl font-semibold leading-snug", INK)}>{item.subject}</DialogTitle>
            <DialogDescription asChild>
              <p className={cn("flex flex-wrap items-center gap-2 text-sm", MUTED)}>
                {item.author && <PersonPhoto person={item.author} size="xs" />}
                {item.author ? `${item.author.name} · ` : ""}
                {formatDayTime(item.published_at)}
                {item.content_updated_at ? ` · atualizado em ${formatDayTime(item.content_updated_at)}` : ""}
              </p>
            </DialogDescription>
            {item.reconfirm_requested_at && isPendingAck(item) && (
              <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <RefreshCw className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
                <span>
                  Este comunicado mudou em {formatDayTime(item.reconfirm_requested_at)}. Leia a nova versão e confirme de novo.
                </span>
              </p>
            )}
            <BodyText text={item.body} />
            {item.cta_label && item.cta_url && <CtaButton announcementId={item.id} label={item.cta_label} url={item.cta_url} onNavigate={() => setOpen(false)} secondary />}
            {item.image_url && (
              <ArtImage url={item.image_url} width={item.image_width} height={item.image_height} alt={item.subject} mode="full" className="rounded-xl ring-1 ring-[#e1ebee]" />
            )}
            {error && (
              <p className="text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#e6eef0] px-6 py-4">
          {done ? (
            <p className="flex h-11 items-center gap-2 text-sm font-semibold text-emerald-700" role="status">
              <CheckCircle2 className="size-5" aria-hidden />
              Leitura confirmada. Obrigado!
            </p>
          ) : (
            <>
              <Button variant="ghost" onClick={postpone} disabled={busy} className="h-11" title="A janela volta amanhã; o comunicado fica na página de Comunicados.">
                <Clock3 className="size-4" aria-hidden />
                Lembrar amanhã
              </Button>
              <Button onClick={confirm} disabled={busy} className={cn("h-11 rounded-xl px-5", PRIMARY)}>
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
                Li e estou ciente
              </Button>
            </>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
