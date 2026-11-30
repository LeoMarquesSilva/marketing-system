"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { CircleCheck, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Audiencia } from "@/lib/audiencias/tipos";
import { pautaApi, type DadosDaPauta } from "./comum";

/** Quanto tempo o "Desfazer" fica na tela depois de conferir. */
const DESFAZER_MS = 10_000;

export interface Desfazer {
  itens: { id: string; em: string | null; por: string | null }[];
  texto: string;
}

type Conferencia = { em: string | null; por: string | null };

/**
 * "Conferido no VIOS" com Desfazer, o mesmo no Check e na Distribuição: marca, atualiza a tela na hora (com o nome de
 * quem conferiu e a hora do servidor) e guarda como cada audiência estava, para o Desfazer voltar exatamente para lá.
 * Com `setAberta`, a audiência aberta no modal acompanha (senão ele continuaria pedindo conferência).
 */
export function useConferencia<D extends DadosDaPauta>({
  porId,
  setDados,
  setAberta,
  nome,
  aoErro,
}: {
  porId: Map<string, Audiencia>;
  setDados: Dispatch<SetStateAction<D | null>>;
  setAberta?: Dispatch<SetStateAction<Audiencia | null>>;
  nome: string;
  aoErro: (mensagem: string | null) => void;
}) {
  const [conferindo, setConferindo] = useState(false);
  const [desfazer, setDesfazer] = useState<Desfazer | null>(null);

  // O "Desfazer" some sozinho depois de alguns segundos.
  useEffect(() => {
    if (!desfazer) return;
    const t = window.setTimeout(() => setDesfazer(null), DESFAZER_MS);
    return () => window.clearTimeout(t);
  }, [desfazer]);

  /** Aplica a conferência de cada id na lista e na audiência aberta. */
  function aplicar(porItem: Map<string, Conferencia>) {
    const mudar = (a: Audiencia): Audiencia => {
      const c = porItem.get(a.id);
      return c ? { ...a, mudancaConferidaEm: c.em, mudancaConferidaPor: c.por } : a;
    };
    setDados((d) => (d ? { ...d, audiencias: d.audiencias.map(mudar) } : d));
    setAberta?.((a) => (a ? mudar(a) : a));
  }

  async function conferir(ids: string[]) {
    if (!ids.length || conferindo) return;
    const antes = ids.map((id) => ({ id, em: porId.get(id)?.mudancaConferidaEm ?? null, por: porId.get(id)?.mudancaConferidaPor ?? null }));
    setConferindo(true);
    aoErro(null);
    try {
      const r = await pautaApi.post<{ em?: string }>("/conferir", { ids });
      const conferencia = { em: r.em ?? new Date().toISOString(), por: nome };
      aplicar(new Map(ids.map((id) => [id, conferencia])));
      setDesfazer({ itens: antes, texto: ids.length === 1 ? "Audiência conferida no VIOS." : `${ids.length} audiências conferidas no VIOS.` });
    } catch (e) {
      aoErro(e instanceof Error ? e.message : "Não foi possível marcar como conferida.");
      throw e;
    } finally {
      setConferindo(false);
    }
  }

  async function desfazerConferencia() {
    if (!desfazer) return;
    const { itens } = desfazer;
    setDesfazer(null);
    try {
      await pautaApi.post("/conferir", { desfazer: itens });
      aplicar(new Map(itens.map((i) => [i.id, { em: i.em, por: i.por }])));
    } catch (e) {
      aoErro(e instanceof Error ? e.message : "Não foi possível desfazer.");
    }
  }

  return { conferindo, desfazer, fecharDesfazer: () => setDesfazer(null), conferir, desfazerConferencia };
}

/** A barra escura do "Desfazer" (o lugar dela na tela fica com quem usa). */
export function BarraDesfazer({ desfazer, aoDesfazer, aoFechar }: { desfazer: Desfazer; aoDesfazer: () => void; aoFechar: () => void }) {
  return (
    <div role="status" className="pointer-events-auto flex max-w-full items-center gap-3 rounded-lg bg-[#10293a] py-2 pl-4 pr-2 text-sm text-white shadow-lg">
      <CircleCheck className="size-4 shrink-0 text-[#47cdd0]" aria-hidden />
      <span>{desfazer.texto}</span>
      <Button size="sm" variant="ghost" className="text-[#9be7e9] hover:bg-white/10 hover:text-white" onClick={aoDesfazer}>
        <Undo2 />
        Desfazer
      </Button>
      <Button size="icon-sm" variant="ghost" className="text-white/70 hover:bg-white/10 hover:text-white" onClick={aoFechar} aria-label="Fechar aviso">
        <X />
      </Button>
    </div>
  );
}
