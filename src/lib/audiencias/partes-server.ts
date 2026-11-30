import "server-only";

import { sama } from "@/lib/vistagem/sama";
import { parteContraria } from "./partes";
import { carregarAudiencias, db, falhou } from "./server";

/** Quantos processos são consultados ao mesmo tempo no SAMA. */
const SIMULTANEOS = 8;

/**
 * A parte contrária vem só do VIOS (30/11/2026: "Precisa ser do VIOS"), pelas partes do processo na cópia do SAMA
 * (qualquer tarefa do processo traz os dois polos; vale a mais recente). Nada do tribunal: sem o processo no VIOS, fica
 * sem parte contrária.
 *
 * Vale para as audiências dos últimos 30 dias em diante (sem limite à frente): a pauta da semana e o Excel mandado ao
 * cliente mostram também as que já passaram (até 30/11 começava "agora", e a perícia das 8h ficou sem o nome).
 *
 * - `todas: false` (depois da leitura do robô): só os processos que ainda não têm.
 * - `todas: true` (rotina das 7h e 17h): confere todos e acompanha o VIOS quando o cadastro muda.
 */
export async function acertarPartesContrarias(
  agora = new Date(),
  opcoes: { todas?: boolean } = {}
): Promise<{ processos: number; preenchidas: number; atualizadas: number; semPartes: number }> {
  const DIA = 24 * 60 * 60 * 1000;
  const auds = await carregarAudiencias(new Date(agora.getTime() - 30 * DIA).toISOString(), new Date(agora.getTime() + 2 * 365 * DIA).toISOString());
  const processos = new Map<string, { cliente: string | null; nomes: Set<string | null> }>();
  for (const a of auds) {
    if (!opcoes.todas && a.parteContraria) continue;
    const processo = processos.get(a.cnj) ?? { cliente: a.cliente, nomes: new Set<string | null>() };
    processo.cliente ??= a.cliente;
    processo.nomes.add(a.parteContraria);
    processos.set(a.cnj, processo);
  }
  const resumo = { processos: processos.size, preenchidas: 0, atualizadas: 0, semPartes: 0 };
  const cnjs = [...processos.keys()];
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
        const processo = processos.get(cnj)!;
        const tarefa = (data ?? [])[0] as { cliente: string | null; partes_ativas: string[] | string | null; partes_passivas: string[] | string | null } | undefined;
        const nome = tarefa ? parteContraria(tarefa.partes_ativas, tarefa.partes_passivas, tarefa.cliente ?? processo.cliente) : null;
        if (!nome) {
          resumo.semPartes += 1;
          return;
        }
        if (processo.nomes.size === 1 && processo.nomes.has(nome)) return;
        const { error: erroAoGravar } = await db().from("aud_audiencias").update({ parte_contraria: nome }).eq("cnj", cnj);
        if (erroAoGravar) falhou("gravar a parte contrária", erroAoGravar);
        if ([...processo.nomes].some(Boolean)) resumo.atualizadas += 1;
        else resumo.preenchidas += 1;
      })
    );
  }
  return resumo;
}
