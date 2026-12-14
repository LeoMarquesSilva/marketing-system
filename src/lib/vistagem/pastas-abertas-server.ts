import "server-only";

import { VistagemError } from "./errors";
import {
  COLUNAS_PASTAS_ABERTAS,
  DIAS_PASTAS_ABERTAS,
  cadastroDaPasta,
  pastaAberta,
  type LinhaPastaAberta,
  type PastaAberta,
  type PublicacaoDaPastaAberta,
} from "./pastas-abertas";
import { sama } from "./sama";
import { admin, falhou } from "./server";
import type { PublicacaoStatus } from "./types";

/**
 * Aba "Abertura de pasta" da Conferência: as pastas que o robô abriu de verdade pela Triagem Manual nos últimos DIAS_PASTAS_ABERTAS dias, a mais nova primeiro:
 * a fila do SAMA (abrir_pasta concluída, com a publicação; os pedidos da Central de Solicitações têm `pedido_id`), a
 * publicação no Orquestra e a situação da ATUALIZAÇÃO DE CADASTRO na cópia das tarefas do VIOS.
 */
export async function listarPastasAbertas(): Promise<PastaAberta[]> {
  const desde = new Date(Date.now() - DIAS_PASTAS_ABERTAS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await sama()
    .from("vios_agendamentos")
    .select(COLUNAS_PASTAS_ABERTAS)
    .eq("operacao", "abrir_pasta")
    .eq("status", "concluido")
    .eq("simular", false)
    .not("abertura->>publicacao_id", "is", null)
    .not("resultado->>ci_pasta", "is", null)
    .gte("atualizado_em", desde)
    .order("atualizado_em", { ascending: false })
    .limit(500);
  if (error) throw new VistagemError(`Falha ao ler as pastas abertas na fila do robô: ${error.message}`, 502);
  const linhas = (data ?? []) as unknown as LinhaPastaAberta[];
  if (!linhas.length) return [];

  const idsPublicacoes = [...new Set(linhas.map((linha) => linha.publicacao).filter((id): id is string => Boolean(id)))];
  const cisCadastro = [...new Set(linhas.map((linha) => cadastroDaPasta(linha.tarefas)?.ci).filter((ci): ci is string => Boolean(ci)))];
  const [publicacoes, tarefas] = await Promise.all([
    admin().from("vistagem_publicacoes").select("id, status, pasta_ci, escritorio_responsavel, tribunal, data_publicacao").in("id", idsPublicacoes),
    cisCadastro.length ? sama().from("vios_tarefas").select("ci, vios_status").in("ci", cisCadastro) : Promise.resolve({ data: [], error: null }),
  ]);
  if (publicacoes.error) falhou("carregar as publicações das pastas abertas", publicacoes.error);
  // Sem a cópia do VIOS, a aba sai sem a situação da ATUALIZAÇÃO DE CADASTRO.
  if (tarefas.error) console.error("[vistagem] situação das ATUALIZAÇÕES DE CADASTRO:", tarefas.error.message);

  const porId = new Map<string, PublicacaoDaPastaAberta>(
    (publicacoes.data ?? []).map((p) => [
      String(p.id),
      {
        id: String(p.id),
        status: p.status as PublicacaoStatus,
        pastaCi: (p.pasta_ci as string | null) ?? null,
        escritorio: (p.escritorio_responsavel as string | null) ?? null,
        tribunal: (p.tribunal as string | null) ?? null,
        dataPublicacao: (p.data_publicacao as string | null) ?? null,
      },
    ])
  );
  const situacoes = new Map(
    ((tarefas.data ?? []) as { ci: string | number; vios_status: string | null }[])
      .filter((tarefa) => tarefa.vios_status)
      .map((tarefa) => [String(tarefa.ci), String(tarefa.vios_status)])
  );
  return linhas
    .map((linha) => pastaAberta(linha, linha.publicacao ? (porId.get(linha.publicacao) ?? null) : null, situacoes))
    .filter((pasta): pasta is PastaAberta => Boolean(pasta));
}
