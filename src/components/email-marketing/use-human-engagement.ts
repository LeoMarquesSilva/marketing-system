"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/utils/supabase/client";
import {
  classificarAcessos,
  engajamentoPorDestinatario,
  type AcessoRastreado,
  type EngajamentoDestinatario,
} from "@/lib/email-marketing-bots";

export interface EngajamentoCampanha {
  /** Destinatários que abriram ou clicaram de verdade (sem os acessos automáticos). */
  abriram: number;
  clicaram: number;
  aberturasAutomaticas: number;
  cliquesAutomaticos: number;
  /** Destinatários que só tiveram acesso automático (o filtro abriu, a pessoa ainda não). */
  soAutomatico: number;
  porDestinatario: Map<string, EngajamentoDestinatario>;
}

const PAGE = 1000;

/**
 * Aberturas e cliques de pessoas por campanha: lê cada acesso (email_events) e tira os dos filtros de
 * segurança dos servidores dos clientes. Ver src/lib/email-marketing-bots.ts.
 */
export function useHumanEngagement(campaignIds: string[]) {
  const [dados, setDados] = useState<Map<string, EngajamentoCampanha> | null>(null);
  const chave = campaignIds.slice().sort().join(",");

  useEffect(() => {
    let cancelado = false;
    const ids = chave ? chave.split(",") : [];
    const carregar = async () => {
      type Linha = {
        id: string;
        campaign_id: string;
        sent_at: string | null;
        email_events: { id: string; event_type: string; occurred_at: string; event_data: { user_agent?: string | null } | null }[];
      };
      const linhas: Linha[] = [];
      if (ids.length) {
        for (let de = 0; ; de += PAGE) {
          const { data, error } = await supabase
            .from("email_campaign_recipients")
            .select("id, campaign_id, sent_at, email_events(id, event_type, occurred_at, event_data)")
            .in("campaign_id", ids)
            .order("id")
            .range(de, de + PAGE - 1);
          if (error) throw error;
          linhas.push(...((data ?? []) as Linha[]));
          if (!data || data.length < PAGE) break;
        }
      }

      const acessos: AcessoRastreado[] = [];
      const entregas = new Map<string, Date | null>();
      const campanhaDe = new Map<string, string>();
      for (const linha of linhas) {
        entregas.set(linha.id, linha.sent_at ? new Date(linha.sent_at) : null);
        campanhaDe.set(linha.id, linha.campaign_id);
        for (const e of linha.email_events ?? []) {
          if (e.event_type !== "email.opened" && e.event_type !== "email.clicked") continue;
          acessos.push({
            id: e.id,
            destinatarioId: linha.id,
            tipo: e.event_type === "email.clicked" ? "clique" : "abertura",
            em: new Date(e.occurred_at),
            navegador: e.event_data?.user_agent ?? null,
          });
        }
      }

      const porDestinatario = engajamentoPorDestinatario(acessos, classificarAcessos(acessos, entregas));
      const mapa = new Map<string, EngajamentoCampanha>(
        ids.map((id) => [
          id,
          { abriram: 0, clicaram: 0, aberturasAutomaticas: 0, cliquesAutomaticos: 0, soAutomatico: 0, porDestinatario: new Map() },
        ])
      );
      for (const [destinatarioId, eng] of porDestinatario) {
        const campanha = mapa.get(campanhaDe.get(destinatarioId) ?? "");
        if (!campanha) continue;
        campanha.porDestinatario.set(destinatarioId, eng);
        if (eng.abriu) campanha.abriram++;
        if (eng.clicou) campanha.clicaram++;
        campanha.aberturasAutomaticas += eng.aberturasAutomaticas;
        campanha.cliquesAutomaticos += eng.cliquesAutomaticos;
        if (!eng.abriu && (eng.aberturasAutomaticas || eng.cliquesAutomaticos)) campanha.soAutomatico++;
      }
      if (!cancelado) setDados(mapa);
    };
    carregar().catch(() => !cancelado && setDados(new Map()));
    return () => {
      cancelado = true;
    };
  }, [chave]);

  return dados;
}
