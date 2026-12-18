import "server-only";

import type { CellObject, CellStyle, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import { cabecalho, dado, estiloLegenda, estiloTitulo } from "./export-excel";
import { idsTrabalhistas } from "./negociacao-server";
import { carregarParaPlanilha } from "./processos-server";
import { processoEncerrado } from "./rec-credito";
import { CORES_TRIAGEM, type CorTriagem } from "./rescisao-indireta";
import { triagensDosProcessos } from "./rescisao-indireta-server";
import { COLUNAS_DO_RELATORIO, linhasDoRelatorio, resumoDoRelatorio, type LinhaDoRelatorio, type ProcessoDoRelatorio, type ResumoDoRelatorio } from "./rescisao-relatorio";
import { db, emLotes, falhou } from "./server";
import { poloDoReclamante } from "./trabalhista";
import { itensTrabalhistasPorProcesso } from "./trabalhista-server";

const texto = (valor: unknown) => (typeof valor === "string" && valor ? valor : null);
const numero = (valor: unknown) => (typeof valor === "number" && Number.isFinite(valor) ? valor : null);

async function documentosDosProcessos(ids: string[]): Promise<Map<string, { nome: string | null; data: string | null }>> {
  const mapa = new Map<string, { nome: string | null; data: string | null }>();
  for (const lote of emLotes(ids, 200)) {
    const { data, error } = await db().from("proc_documentos").select("id, nome, criado_em").in("processo_id", lote).limit(5000);
    if (error) falhou("carregar os documentos dos autos", error);
    for (const linha of data ?? []) mapa.set(linha.id as string, { nome: texto(linha.nome), data: texto(linha.criado_em) });
  }
  return mapa;
}

/**
 * As linhas do relatório: os processos trabalhistas (os `ids` filtrados na tela, ou todos), só do `grupo` quando
 * informado, com a triagem, a ficha e a Pauta. Ordem: cor (vermelho primeiro), depois o CI.
 */
export async function carregarRelatorioDeRescisao(filtro: { ids?: string[] | null; grupo?: string | null } = {}): Promise<{ linhas: LinhaDoRelatorio[]; resumo: ResumoDoRelatorio; grupo: string | null }> {
  const todos = await idsTrabalhistas();
  const escolhidos = filtro.ids ? todos.filter((id) => filtro.ids?.includes(id)) : todos;
  const grupo = filtro.grupo?.trim() || null;
  const processos = (escolhidos.length ? await carregarParaPlanilha(escolhidos) : []).filter((item) => !grupo || texto(item.valores.grupo_cliente) === grupo);
  const ids = processos.map((item) => item.id);
  const [itens, documentos] = await Promise.all([itensTrabalhistasPorProcesso(ids), documentosDosProcessos(ids)]);
  const vazios = { afastamentos: [], pedidos: [] };
  const { regras, mapa } = await triagensDosProcessos(processos.map(({ id, valores }) => ({ id, cnj: texto(valores.cnj), itens: itens.get(id) ?? vazios })));
  const entrada: ProcessoDoRelatorio[] = processos.flatMap(({ id, valores, partes }) => {
    const triagem = mapa.get(id);
    if (!triagem) return [];
    const polo = poloDoReclamante(valores.polo_cliente);
    return [
      {
        id,
        ci: texto(valores.ci),
        cnj: texto(valores.cnj),
        grupoCliente: texto(valores.grupo_cliente),
        cliente: texto(valores.cliente),
        reclamante: partes.filter((parte) => parte.papel === "parte" && parte.polo === polo).map((parte) => parte.nome).join("; ") || null,
        acao: texto(valores.acao),
        cargo: texto(valores.cargo),
        admissao: texto(valores.data_admissao),
        termino: texto(valores.data_termino),
        encerrado: processoEncerrado({ situacao: texto(valores.situacao), dataEncerramento: texto(valores.data_encerramento) }),
        valorDaCausa: numero(valores.valor_acao),
        dataDistribuicao: texto(valores.data_distribuicao),
        faseDoCadastro: texto(valores.fase),
        pedidosDaFicha: (itens.get(id) ?? vazios).pedidos.map((pedido) => pedido.pedido),
        triagem: triagem.triagem,
        dados: triagem.dados,
        origens: triagem.origens,
        proximoAto: triagem.proximoAto,
      },
    ];
  });
  const ORDEM: Record<CorTriagem, number> = { vermelho: 0, amarelo: 1, verde: 2, sem_cor: 3 };
  const linhas = linhasDoRelatorio(entrada, documentos, regras).sort(
    (a, b) =>
      Number(b.noEscopo) - Number(a.noEscopo) ||
      (a.cor ? ORDEM[a.cor] : 4) - (b.cor ? ORDEM[b.cor] : 4) ||
      String(a.celulas.ci ?? "").localeCompare(String(b.celulas.ci ?? ""), "pt-BR", { numeric: true })
  );
  return { linhas, resumo: resumoDoRelatorio(linhas), grupo };
}

/* -------------------------------------------------------------- planilha */

const FONT = "Calibri";
const NAVY = "04202F";
const COR_FUNDO: Record<CorTriagem, string> = { vermelho: "F8D7DA", amarelo: "FFF3CD", verde: "D4EDDA", sem_cor: "E9ECEF" };
const COR_TEXTO: Record<CorTriagem, string> = { vermelho: "842029", amarelo: "7A5A00", verde: "155724", sem_cor: "495057" };
/** Cabeçalho das colunas que o cliente preenche (T–V): âmbar, para não confundir com o que foi lido. */
const cabecalhoDoCliente: CellStyle = {
  ...cabecalho(true),
  font: { name: FONT, sz: 10, bold: true, color: { rgb: NAVY } },
  fill: { patternType: "solid", fgColor: { rgb: "FFD966" } },
};
const negrito: CellStyle = { font: { name: FONT, sz: 11, bold: true, color: { rgb: NAVY } } };
const comum: CellStyle = { font: { name: FONT, sz: 10, color: { rgb: NAVY } }, alignment: { vertical: "top", wrapText: true } };

function folha(): { ws: WorkSheet; por: (r: number, c: number, item: CellObject) => void } {
  const ws: WorkSheet = {};
  return { ws, por: (r, c, item) => (ws[XLSX.utils.encode_cell({ r, c })] = item) };
}

function abaDoRelatorio(linhas: LinhaDoRelatorio[], legenda: string): WorkSheet {
  const { ws, por } = folha();
  const ultima = COLUNAS_DO_RELATORIO.length - 1;
  por(0, 0, { t: "s", v: "Relatório de rescisão indireta — triagem (não é parecer)", s: estiloTitulo });
  por(1, 0, { t: "s", v: legenda, s: estiloLegenda });
  for (let c = 1; c <= ultima; c += 1) {
    por(0, c, { t: "s", v: "", s: estiloTitulo });
    por(1, c, { t: "s", v: "", s: estiloLegenda });
  }
  COLUNAS_DO_RELATORIO.forEach((coluna, c) => por(2, c, { t: "s", v: coluna.rotulo, s: coluna.grupo === "cliente" ? cabecalhoDoCliente : cabecalho(coluna.grupo !== "identificacao") }));
  linhas.forEach((linha, i) => {
    const estilo = dado(i % 2 === 1);
    COLUNAS_DO_RELATORIO.forEach((coluna, c) => {
      const valor = linha.celulas[coluna.chave];
      let s: CellStyle = estilo;
      if (coluna.chave === "P" && linha.cor) s = { ...estilo, font: { name: FONT, sz: 10, bold: true, color: { rgb: COR_TEXTO[linha.cor] } }, fill: { patternType: "solid", fgColor: { rgb: COR_FUNDO[linha.cor] } } };
      if (coluna.grupo === "cliente") s = { ...estilo, fill: { patternType: "solid", fgColor: { rgb: "FFF8E1" } } };
      if (typeof valor === "number") {
        por(3 + i, c, { t: "n", v: valor, s: { ...s, numFmt: coluna.real ? '"R$" #,##0.00' : undefined, alignment: { ...s.alignment, horizontal: "right" } } });
      } else por(3 + i, c, { t: "s", v: (valor ?? "").slice(0, 32000), s });
    });
  });
  const ultimaLinha = 3 + Math.max(linhas.length, 1) - 1;
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: ultimaLinha, c: ultima } });
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: ultima } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: ultima } },
  ];
  ws["!cols"] = COLUNAS_DO_RELATORIO.map((coluna) => ({ wch: coluna.largura }));
  ws["!rows"] = [{ hpt: 26 }, { hpt: 18 }, { hpt: 58 }];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: ultimaLinha, c: ultima } }) };
  return ws;
}

function abaDoResumo(resumo: ResumoDoRelatorio, legenda: string): WorkSheet {
  const { ws, por } = folha();
  let r = 0;
  por(r, 0, { t: "s", v: "Resumo da triagem de rescisão indireta", s: estiloTitulo });
  por(r, 1, { t: "s", v: "", s: estiloTitulo });
  r += 1;
  por(r, 0, { t: "s", v: legenda, s: estiloLegenda });
  por(r, 1, { t: "s", v: "", s: estiloLegenda });
  r += 2;
  const linha = (rotulo: string, valor: number, s: CellStyle = comum) => {
    por(r, 0, { t: "s", v: rotulo, s });
    por(r, 1, { t: "n", v: valor, s: { ...s, alignment: { horizontal: "right" } } });
    r += 1;
  };
  linha("Processos no relatório", resumo.total);
  linha("No escopo", resumo.noEscopo, negrito);
  linha("No escopo, com pedido de rescisão indireta", resumo.comRi, negrito);
  linha("No escopo, com revisão humana necessária", resumo.revisao);
  r += 1;
  por(r, 0, { t: "s", v: "Distribuição por alínea do art. 483 (processos no escopo com pedido de RI)", s: negrito });
  r += 1;
  for (const item of resumo.porAlinea) linha(item.rotulo, item.quantidade);
  r += 1;
  por(r, 0, { t: "s", v: "Total por cor de triagem (processos no escopo)", s: negrito });
  r += 1;
  for (const item of resumo.porCor) {
    const cor = CORES_TRIAGEM.find((opcao) => opcao.rotulo === item.cor)?.valor;
    linha(item.cor, item.quantidade, cor ? { ...comum, fill: { patternType: "solid", fgColor: { rgb: COR_FUNDO[cor] } }, font: { name: FONT, sz: 10, bold: true, color: { rgb: COR_TEXTO[cor] } } } : comum);
  }
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: r, c: 1 } });
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 1 } },
  ];
  ws["!cols"] = [{ wch: 70 }, { wch: 12 }];
  return ws;
}

function abaComoLer(): WorkSheet {
  const { ws, por } = folha();
  const linhas: [string, string][] = [
    ["AVISO", "Este relatório é uma TRIAGEM automática, feita pela leitura dos autos pela IA e por regras fixas. NÃO é parecer jurídico e não avalia a viabilidade da dispensa. Confira os casos marcados na coluna S antes de qualquer decisão."],
    ["Não localizado", "A informação não foi encontrada nos autos lidos. Nada é suposto: \"Não\" só aparece quando a petição inicial foi lida e não traz o pedido ou a alegação."],
    ["Fontes", "Petição inicial, emendas e aditamentos, atas de audiência, decisões de tutela, sentença e acórdão, como baixados do PJe/Jus.br. Pedidos (G e H) vêm da ficha do processo; sem eles na ficha, dos pedidos lidos na inicial."],
    ["Escopo (etapa 1)", "No escopo quando, ao mesmo tempo: processo ativo; ação trabalhista; sem data de demissão; cargo fora da lista de exclusão; data de admissão preenchida. Nenhuma linha é apagada: a coluna \"Motivo\" diz por que ficou fora."],
    ["D. Enquadramento no §3º", "Calculado pelas alíneas de B: \"Somente d/g\" quando todas são d ou g (o empregado pode continuar trabalhando, art. 483, §3º); \"Contém alínea diversa de d/g\"; \"Não identificado\" sem alínea."],
    ["B. (inferida)", "A inicial não indica a alínea; ela foi classificada pelos fatos narrados. Sempre pede revisão humana."],
    ["M. Próxima audiência", "Da Pauta de audiências do escritório (marcada \"(Pauta)\"); sem ela, o ato designado lido nos autos."],
    ...CORES_TRIAGEM.map((cor): [string, string] => [`P. ${cor.rotulo}`, cor.descricao]),
    ["Q. Referência", "\"Num.\" do documento no PJe (rodapé do PDF) e a página; sem o Num., o arquivo dos autos, a data em que foi baixado e a página do PDF. A letra indica a coluna."],
    ["R. Confiança", "Alta: dado explícito no texto. Média: exigiu interpretação, ou é um \"Não\" afirmado pela inicial lida. Baixa: trecho ilegível, ambíguo ou que não conferiu com a página. Vale a menor confiança entre os dados que decidiram a cor (sem cor: entre todos os dados lidos)."],
    ["S. Revisão humana", "Sim quando: sem cor; alínea inferida; confiança baixa; situação declarada não localizada; ou o resultado da RI na ficha diverge da leitura."],
    ["T, U e V", "Colunas em amarelo, em branco, para a empresa preencher: situação atual do empregado; estabilidade vigente conhecida pelo RH; interesse da empresa (Desligar, Manter ou Acordo)."],
  ];
  por(0, 0, { t: "s", v: "Como ler o relatório", s: estiloTitulo });
  por(0, 1, { t: "s", v: "", s: estiloTitulo });
  linhas.forEach(([rotulo, explicacao], i) => {
    const cor = CORES_TRIAGEM.find((item) => `P. ${item.rotulo}` === rotulo)?.valor;
    por(2 + i, 0, { t: "s", v: rotulo, s: cor ? { ...negrito, fill: { patternType: "solid", fgColor: { rgb: COR_FUNDO[cor] } } } : rotulo === "AVISO" ? { ...negrito, font: { name: FONT, sz: 11, bold: true, color: { rgb: "842029" } } } : negrito });
    por(2 + i, 1, { t: "s", v: explicacao, s: comum });
  });
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 1 + linhas.length, c: 1 } });
  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];
  ws["!cols"] = [{ wch: 26 }, { wch: 120 }];
  return ws;
}

export function montarPlanilhaDoRelatorioDeRescisao(dados: { linhas: LinhaDoRelatorio[]; resumo: ResumoDoRelatorio; grupo: string | null }, agora: Date = new Date()): Buffer {
  const geradaEm = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(agora);
  const legenda = `${dados.grupo ? `${dados.grupo} · ` : ""}Gerado em ${geradaEm} · ${dados.linhas.length} processo${dados.linhas.length === 1 ? "" : "s"} · Triagem automática, não é parecer · Colunas T–V para a empresa preencher`;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, abaDoRelatorio(dados.linhas, legenda), "Relatório");
  XLSX.utils.book_append_sheet(wb, abaDoResumo(dados.resumo, legenda), "Resumo");
  XLSX.utils.book_append_sheet(wb, abaComoLer(), "Como ler");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
