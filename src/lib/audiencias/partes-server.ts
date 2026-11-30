import "server-only";

import { sama } from "@/lib/vistagem/sama";
import { parteContraria } from "./partes";
import { carregarAudiencias, db, falhou } from "./server";

/** Quantos processos são consultados ao mesmo tempo no SAMA. */
const SIMULTANEOS = 8;

/**
 * Preenche a parte contrária das audiências de hoje até 60 dias que ainda não têm, pelas partes do processo no VIOS
 * (qualquer tarefa do processo na cópia do SAMA traz os dois polos). Uma consulta por processo, só dos que faltam.
 */
export async function acertarPartesContrarias(agora = new Date()): Promise<{ processos: number; preenchidas: number; semPartes: number }> {
  const auds = await carregarAudiencias(agora.toISOString(), new Date(agora.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString());
  const faltam = new Map<string, string | null>();
  for (const a of auds) if (!a.parteContraria && !faltam.has(a.cnj)) faltam.set(a.cnj, a.cliente);
  const resumo = { processos: faltam.size, preenchidas: 0, semPartes: 0 };
  const cnjs = [...faltam.keys()];
  for (let i = 0; i < cnjs.length; i += SIMULTANEOS) {
    await Promise.all(
      cnjs.slice(i, i + SIMULTANEOS).map(async (cnj) => {
        const { data, error } = await sama()
          .from("vios_tarefas")
          .select("cliente, partes_ativas, partes_passivas")
          .eq("nro_cnj", cnj)
          .not("partes_ativas", "is", null)
          .order("updated_at", { ascending: false })
          .limit(1);
        if (error) falhou("ler as partes do processo no SAMA", error);
        const tarefa = (data ?? [])[0] as { cliente: string | null; partes_ativas: string[] | string | null; partes_passivas: string[] | string | null } | undefined;
        const nome = tarefa ? parteContraria(tarefa.partes_ativas, tarefa.partes_passivas, tarefa.cliente ?? faltam.get(cnj)) : null;
        if (!nome) {
          resumo.semPartes += 1;
          return;
        }
        const { error: erroAoGravar } = await db().from("aud_audiencias").update({ parte_contraria: nome }).eq("cnj", cnj).is("parte_contraria", null);
        if (erroAoGravar) falhou("gravar a parte contrária", erroAoGravar);
        resumo.preenchidas += 1;
      })
    );
  }
  return resumo;
}
