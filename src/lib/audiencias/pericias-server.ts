import "server-only";

import { sama } from "@/lib/vistagem/sama";
import { tipoDaPericiaPeloTexto } from "./pericias";
import { db, falhou } from "./server";

/**
 * Perícia médica ou técnica pelo texto da tarefa no VIOS (cópia do SAMA: tarefa, descrição e comentários), nas
 * perícias de 30 dias atrás em diante que ainda não têm o tipo. O que a equipe escolheu na tela não muda (só preenche
 * o que está vazio). Roda na rotina das 7h e 17h.
 */
export async function acertarTiposDePericia(agora = new Date()): Promise<{ pericias: number; medicas: number; tecnicas: number; semPista: number }> {
  const { data, error } = await db()
    .from("aud_audiencias")
    .select("id, vios_tarefa_ci")
    .eq("tipo", "pericia")
    .is("pericia_tipo", null)
    .not("vios_tarefa_ci", "is", null)
    .gte("inicio", new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString())
    .limit(500);
  if (error) falhou("ler as perícias sem tipo", error);
  const pericias = (data ?? []) as { id: string; vios_tarefa_ci: string }[];
  const resumo = { pericias: pericias.length, medicas: 0, tecnicas: 0, semPista: 0 };
  if (!pericias.length) return resumo;
  const { data: tarefas, error: erroSama } = await sama()
    .from("vios_tarefas")
    .select("ci, tarefa, descricao, comentarios")
    .in("ci", [...new Set(pericias.map((p) => p.vios_tarefa_ci))]);
  if (erroSama) falhou("ler as tarefas de perícia no SAMA", erroSama);
  const textoDa = new Map(
    ((tarefas ?? []) as { ci: string | number; tarefa: string | null; descricao: string | null; comentarios: unknown }[]).map((t) => [
      String(t.ci),
      [t.tarefa, t.descricao, typeof t.comentarios === "string" ? t.comentarios : JSON.stringify(t.comentarios ?? "")].filter(Boolean).join(" "),
    ])
  );
  for (const p of pericias) {
    const tipo = tipoDaPericiaPeloTexto(textoDa.get(String(p.vios_tarefa_ci)));
    if (!tipo) {
      resumo.semPista += 1;
      continue;
    }
    const { error: erroGravar } = await db().from("aud_audiencias").update({ pericia_tipo: tipo }).eq("id", p.id).is("pericia_tipo", null);
    if (erroGravar) falhou("gravar o tipo da perícia", erroGravar);
    if (tipo === "medica") resumo.medicas += 1;
    else resumo.tecnicas += 1;
  }
  return resumo;
}
