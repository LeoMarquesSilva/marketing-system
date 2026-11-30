import { EquipeAcessoNegado } from "@/components/rh/equipe/equipe-access-denied";
import { EquipeClient } from "@/components/rh/equipe/equipe-client";
import { getTeamPanel } from "@/lib/rh/equipe/server";
import type { TeamPanel } from "@/lib/rh/equipe/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { blocked: string } | { blocked: null; panel: TeamPanel };

async function loadPageData(gestor: string | undefined): Promise<PageData> {
  try {
    return { blocked: null, panel: await getTeamPanel(gestor ?? null) };
  } catch (error) {
    if (error instanceof RhHttpError && [400, 403, 404].includes(error.status)) return { blocked: error.message };
    throw error;
  }
}

export default async function MinhaEquipePage({ searchParams }: { searchParams: Promise<{ gestor?: string }> }) {
  const { gestor } = await searchParams;
  const data = await loadPageData(gestor);
  if (data.blocked !== null) return <EquipeAcessoNegado message={data.blocked} />;
  return <EquipeClient key={data.panel.leader?.id ?? "eu"} panel={data.panel} />;
}
