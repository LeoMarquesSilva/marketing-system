"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/utils/supabase/client";

export type EstadoAoVivo = "conectando" | "ao-vivo" | "fora";

/**
 * Tempo real da Gestão de Prazos: cada linha gravada chega inteira e vai direto para a tela, sem pedir a lista de novo.
 * Quando a conexão cai e volta, `aoVoltar` recarrega o dia, porque o que mudou no meio do caminho não é reenviado.
 */
export function useAoVivo({
  tabelas,
  dia,
  aoMudar,
  aoVoltar,
}: {
  /** Constante fora do componente: mudar a lista refaz a conexão. */
  tabelas: readonly string[];
  dia: string | null;
  aoMudar: (tabela: string, linha: Record<string, unknown>) => void;
  aoVoltar: () => void;
}): EstadoAoVivo {
  const [estado, setEstado] = useState<EstadoAoVivo>("conectando");
  const acoes = useRef({ aoMudar, aoVoltar });
  useEffect(() => {
    acoes.current = { aoMudar, aoVoltar };
  });

  useEffect(() => {
    if (!dia) return;
    let caiu = false;
    const canal = supabase.channel(`${tabelas[0]}-${dia}`);
    for (const tabela of tabelas) {
      canal.on("postgres_changes", { event: "*", schema: "public", table: tabela, filter: `dia=eq.${dia}` }, (mudanca) => {
        if (mudanca.eventType !== "DELETE") acoes.current.aoMudar(tabela, mudanca.new);
      });
    }
    canal.subscribe((situacao, erro) => {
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
  }, [tabelas, dia]);

  return estado;
}
