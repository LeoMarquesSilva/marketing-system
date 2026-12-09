import "server-only";

import * as XLSX from "xlsx-js-style";
import { montarTabela } from "./export-excel";
import {
  COLUNAS_PENDENCIAS,
  COLUNAS_PRAZOS,
  COLUNAS_RESUMO,
  COLUNAS_SANEAMENTO,
  abasDaEntrada,
  celulasDaEntrada,
  colunasDaAbaDaEntrada,
  linhasDePendencias,
  linhasDePrazos,
  linhasDoResumo,
  linhasDoSaneamento,
  type LinhaDaEntrada,
} from "./entrada-planilha";
import { nomeDeAba } from "./planilha";

/**
 * O Excel do saneamento da entrada: Saneamento (o modelo de saneamento de entrada, um processo por linha), Resumo, uma aba por área (as 19 colunas do modelo de saneamento de entrada, as da
 * conferência e as do perfil da área), Prazos em curso (com a explicação de cada um) e Pendências.
 */
export function montarPlanilhaDaEntrada(nome: string, linhas: LinhaDaEntrada[], agora: Date = new Date()): Buffer {
  const geradaEm = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(agora);
  const wb = XLSX.utils.book_new();
  const usados = new Set<string>();
  const aba = (titulo: string) => nomeDeAba(titulo, usados);
  const saneamento = linhasDoSaneamento(linhas);
  XLSX.utils.book_append_sheet(
    wb,
    montarTabela(
      `RELATÓRIO PROCESSOS — ${nome}`,
      `Gerada em ${geradaEm} · ${saneamento.length} processo${saneamento.length === 1 ? "" : "s"} · pré-cadastro da pasta · "(a conferir)": lido nos autos pela IA e ainda não aprovado pela equipe`,
      COLUNAS_SANEAMENTO,
      saneamento
    ),
    aba("Saneamento")
  );
  const resumo = linhasDoResumo(linhas);
  XLSX.utils.book_append_sheet(wb, montarTabela(`Entrada de cliente — ${nome}`, `Gerada em ${geradaEm} · resumo da conferência`, COLUNAS_RESUMO, resumo), aba("Resumo"));
  for (const area of abasDaEntrada(linhas)) {
    const colunas = colunasDaAbaDaEntrada(area.perfil);
    const n = area.linhas.length;
    XLSX.utils.book_append_sheet(
      wb,
      montarTabela(
        `${nome} · ${area.titulo}`,
        `Gerada em ${geradaEm} · ${n} processo${n === 1 ? "" : "s"} · pré-cadastro: inclui o que a IA leu e ainda não foi aprovado · cabeçalho escuro: já no VIOS · verde-água: informação nova da entrada`,
        colunas,
        area.linhas.map((linha) => celulasDaEntrada(colunas, linha))
      ),
      aba(area.titulo)
    );
  }
  const prazos = linhasDePrazos(linhas);
  XLSX.utils.book_append_sheet(
    wb,
    montarTabela(`${nome} · Prazos em curso`, `Gerada em ${geradaEm} · ${prazos.length} prazo${prazos.length === 1 ? "" : "s"} sugerido${prazos.length === 1 ? "" : "s"} ou aceito${prazos.length === 1 ? "" : "s"}, pela data fatal · calculados pelo motor da vistagem`, COLUNAS_PRAZOS, prazos),
    aba("Prazos em curso")
  );
  const pendencias = linhasDePendencias(linhas);
  XLSX.utils.book_append_sheet(wb, montarTabela(`${nome} · Pendências`, `Gerada em ${geradaEm} · ${pendencias.length} linha${pendencias.length === 1 ? "" : "s"}`, COLUNAS_PENDENCIAS, pendencias), aba("Pendências"));
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
