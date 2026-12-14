"use client";

import { useEffect, useRef, useState } from "react";
import { paraPrazo, type PrazoDoDia } from "@/lib/gestao-prazos/tipos";
import { supabase } from "@/utils/supabase/client";

export type EstadoAoVivo = "conectando" | "ao-vivo" | "fora";

/**
 * Tempo real da Gestão de Prazos: cada linha gravada chega inteira e vai direto para a tela, sem pedir a lista de novo.
 * Quando a conexão cai e volta, `aoVoltar` recarrega o dia, porque o que mudou no meio do caminho não é reenviado.
 */
export function usePrazosAoVivo({ dia, aoMudar, aoVoltar }: { dia: string | null; aoMudar: (prazo: PrazoDoDia) => void; aoVoltar: () => void }): EstadoAoVivo {
  const [estado, setEstado] = useState<EstadoAoVivo>("conectando");
  const acoes = useRef({ aoMudar, aoVoltar });
  useEffect(() => {
    acoes.current = { aoMudar, aoVoltar };
  });

  useEffect(() => {
    if (!dia) return;
    let caiu = false;
    const canal = supabase
      .channel(`gestao-prazos-${dia}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "gestao_prazos", filter: `dia=eq.${dia}` }, (mudanca) => {
        if (mudanca.eventType !== "DELETE") acoes.current.aoMudar(paraPrazo(mudanca.new));
      })
      .subscribe((situacao, erro) => {
        if (situacao === "SUBSCRIBED") {
          setEstado("ao-vivo");
          if (caiu) acoes.current.aoVoltar();
          caiu = false;
        } else if (situacao === "CHANNEL_ERROR" || situacao === "TIMED_OUT") {
          caiu = true;
          setEstado("fora");
          if (erro) console.error("[gestao-prazos] tempo real:", erro.message);
        }
      });
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [dia]);

  return estado;
}
