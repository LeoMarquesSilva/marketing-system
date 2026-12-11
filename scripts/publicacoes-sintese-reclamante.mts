/**
 * Preenche a síntese do processo e o reclamante nas publicações que já estão na tabela (vistagem_publicacoes).
 *
 *   npx tsx --env-file=.env scripts/publicacoes-sintese-reclamante.mts [--aplicar]
 *
 * Sem --aplicar só mostra quantas mudam. --aplicar grava (só o que mudou; rodar de novo não repete) e exige a SQL
 * supabase/migrations/20261211220000_vistagem_sintese_reclamante.sql.
 */
import { createClient } from "@supabase/supabase-js";
import { preencherSinteseEReclamante } from "@/lib/vistagem/sintese-reclamante-lote";

const APLICAR = process.argv.includes("--aplicar");
const cliente = (url: string | undefined, chave: string | undefined) => createClient(url ?? "", chave ?? "", { auth: { persistSession: false } });

const resumo = await preencherSinteseEReclamante(
  {
    orquestra: cliente(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY),
    sioe: cliente(process.env.SIOE_SUPABASE_URL, process.env.SIOE_SUPABASE_SERVICE_ROLE_KEY),
    sama: cliente(process.env.SAMA_SUPABASE_URL, process.env.SAMA_SUPABASE_SERVICE_ROLE_KEY),
  },
  { todas: true },
  { aplicar: APLICAR }
);

if (resumo.semColunas) {
  console.log("As colunas sintese e reclamante ainda não existem: rode a SQL 20261211220000_vistagem_sintese_reclamante.sql.");
  process.exitCode = 1;
} else {
  console.log(`Publicações: ${resumo.publicacoes}`);
  console.log(`  com síntese: ${resumo.comSintese}`);
  console.log(`  com reclamante: ${resumo.comReclamante}`);
  console.log(`  a gravar: ${resumo.mudancas.length}${APLICAR ? ` (gravadas: ${resumo.atualizadas})` : " (sem --aplicar, nada gravado)"}`);
  for (const m of resumo.mudancas.filter((m) => m.reclamante).slice(0, 5)) console.log(`  ex.: ${m.id} reclamante=${m.reclamante}`);
}
