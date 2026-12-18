import { z } from "zod";
import type { Confianca } from "./autos-types";
import type { ConferidorDeTrecho } from "./rec-credito-leitura";
import {
  ALEGACOES_SAUDE,
  ALINEAS,
  FASES_RESCISAO,
  TIPOS_ESTABILIDADE,
  completarPelaInicial,
  numPjeDaPagina,
  ordenarAlineas,
  rescisaoVazia,
  type AlegacaoSaude,
  type CampoRescisao,
  type DadosRescisao,
  type FaseRescisao,
  type OrigemRescisao,
  type OrigensRescisao,
  type TipoEstabilidade,
} from "./rescisao-indireta";
import { normalizarPedido } from "./trabalhista-opcoes";

/**
 * Leitura dos autos para a triagem de rescisão indireta: parte do esquema da leitura trabalhista. A IA só registra o
 * que está escrito (pedido, alíneas, fatos, situação declarada, tutela, estabilidade, alegações, fase, atos
 * designados, resultado, proposta de acordo em ata); o enquadramento no §3º e a cor saem do código.
 */

const origem = {
  pagina: z.number().int().describe("Número da página, como na marca [[PÁGINA n]]."),
  trecho: z.string().describe("Cópia literal, de até 200 caracteres, do texto de onde o dado saiu."),
  confianca: z.enum(["alta", "media", "baixa"]),
};

const LETRAS = ALINEAS.map((item) => item.valor) as ["a", ...("b" | "c" | "d" | "e" | "f" | "g")[]];
const ESTABILIDADES = TIPOS_ESTABILIDADE.map((item) => item.valor) as [TipoEstabilidade, ...TipoEstabilidade[]];
const SAUDE = ALEGACOES_SAUDE.map((item) => item.valor) as [AlegacaoSaude, ...AlegacaoSaude[]];
const FASES = FASES_RESCISAO.map((item) => item.valor) as [FaseRescisao, ...FaseRescisao[]];

export const ESQUEMA_RESCISAO = z.object({
  peticao_inicial: z
    .object({ ...origem })
    .nullable()
    .describe("Página onde começa a petição inicial (ou emenda/aditamento), se ela está neste pedaço. Nulo se não está."),
  pedido_ri: z.object({ ...origem }).nullable().describe("O pedido de reconhecimento da rescisão indireta, se a inicial faz. Nulo se não aparece neste pedaço."),
  alineas: z
    .array(z.object({ alinea: z.enum(LETRAS), inferida: z.boolean().describe("true quando a inicial não cita a alínea e ela foi classificada pelos fatos narrados."), ...origem }))
    .describe("Alíneas do art. 483 da CLT invocadas para a rescisão indireta."),
  fatos_ri: z.object({ texto: z.string().describe("Resumo objetivo, até 300 caracteres, dos fatos alegados para a RI."), ...origem }).nullable(),
  situacao_declarada: z
    .object({
      situacao: z.enum(["continua_trabalhando", "afastou_se"]),
      data: z.string().nullable().describe("Quando se afastou: a data, AAAA-MM-DD, como a inicial diz."),
      ...origem,
    })
    .nullable()
    .describe("O que a inicial declara: que o empregado continua trabalhando ou que se afastou do serviço (e quando). Nulo se não diz."),
  tutela_ri: z
    .object({ decisao: z.enum(["deferida", "indeferida", "pendente"]).describe("pendente quando pedida e ainda não decidida neste pedaço."), ...origem })
    .nullable()
    .describe("Pedido de tutela de urgência (liminar) para reconhecer a RI ou afastar o empregado, e a decisão sobre ele."),
  estabilidade: z.array(z.object({ tipo: z.enum(ESTABILIDADES), ...origem })).describe("Estabilidade ou garantia de emprego alegada ou pedida."),
  alegacoes_saude: z.array(z.object({ tipo: z.enum(SAUDE), ...origem })).describe("Alegação de doença, acidente ou gestação, mesmo sem pedido de estabilidade."),
  alegacoes_morais: z.array(z.object({ tipo: z.enum(["assedio", "dano_moral", "discriminacao"]), ...origem })),
  fase: z.object({ fase: z.enum(FASES), ...origem }).nullable().describe("A fase em que o processo está pelo ato mais recente deste pedaço."),
  atos_designados: z.array(z.object({ data: z.string().describe("AAAA-MM-DD"), descricao: z.string().describe("Ex.: Audiência de instrução, Audiência inicial, Perícia."), ...origem })),
  resultado_ri: z
    .object({ resultado: z.enum(["procedente", "improcedente", "nao_julgada"]), decisao: z.enum(["sentenca", "acordao", "rr"]), ...origem })
    .nullable()
    .describe("O que a sentença ou o acórdão decidiu sobre a rescisão indireta."),
  propostas_acordo_ata: z
    .array(z.object({ valor: z.number().nullable().describe("Valor proposto, em reais, se a ata registra."), ...origem }))
    .describe("Tentativa ou proposta de acordo registrada em ata de audiência, aceita ou não."),
  data_ajuizamento: z.object({ data: z.string(), ...origem }).nullable(),
  afastamento_inss_atual: z
    .object({ em_curso: z.boolean(), desde: z.string().nullable(), ...origem })
    .nullable()
    .describe("Se o empregado está afastado pelo INSS segundo o documento mais recente deste pedaço (em_curso) e desde quando."),
});

export type LeituraRescisao = z.infer<typeof ESQUEMA_RESCISAO>;

export function leituraRescisaoVazia(): LeituraRescisao {
  return {
    peticao_inicial: null,
    pedido_ri: null,
    alineas: [],
    fatos_ri: null,
    situacao_declarada: null,
    tutela_ri: null,
    estabilidade: [],
    alegacoes_saude: [],
    alegacoes_morais: [],
    fase: null,
    atos_designados: [],
    resultado_ri: null,
    propostas_acordo_ata: [],
    data_ajuizamento: null,
    afastamento_inss_atual: null,
  };
}

const lista = (opcoes: readonly { valor: string; rotulo: string }[]) => opcoes.map((item) => `${item.valor} (${item.rotulo})`).join(" | ");

export function instrucoesDaRescisao(): string[] {
  return [
    "trabalhista.rescisao (triagem de rescisão indireta; fontes: petição inicial, emendas e aditamentos, atas de audiência, decisões de tutela, sentença e acórdão):",
    "- Não faça juízo jurídico sobre a viabilidade da dispensa nem sobre o mérito: só registre o que está escrito. Sem o dado neste pedaço, devolva nulo ou a lista vazia; nunca suponha.",
    "- peticao_inicial: a página onde a petição inicial (ou a emenda) começa, se ela está neste pedaço.",
    "- pedido_ri: quando a inicial pede o reconhecimento da rescisão indireta do contrato (art. 483 da CLT).",
    `- alineas: as alíneas do art. 483 invocadas: ${lista(ALINEAS)}. Se a inicial não cita a alínea, classifique pelos fatos narrados e marque inferida = true.`,
    "- fatos_ri: resumo objetivo, em até 300 caracteres, dos fatos alegados para a RI (ex.: atraso de salários, FGTS não depositado, rigor excessivo do gerente).",
    "- situacao_declarada: continua_trabalhando quando a inicial diz que o empregado segue trabalhando (art. 483, §3º); afastou_se quando diz que deixou de trabalhar, com a data.",
    "- tutela_ri: tutela de urgência ou liminar pedida para reconhecer a RI (ou para o empregado se afastar), com a decisão: deferida, indeferida ou pendente.",
    `- estabilidade: estabilidade ou garantia de emprego alegada ou pedida: ${lista(TIPOS_ESTABILIDADE)}.`,
    `- alegacoes_saude: alegação de ${lista(ALEGACOES_SAUDE)}, mesmo sem pedido de estabilidade.`,
    "- alegacoes_morais: assedio (assédio moral ou sexual), dano_moral (pedido ou alegação de dano moral) e discriminacao, cada um em separado.",
    `- fase: pela peça ou ato mais recente deste pedaço: ${lista(FASES_RESCISAO)}.`,
    "- atos_designados: audiências, perícias e outros atos designados com data (ex.: \"designo audiência de instrução para 10/03/2027\").",
    "- resultado_ri: o que a sentença ou o acórdão decidiu sobre a rescisão indireta (procedente, improcedente, ou nao_julgada quando a decisão não a apreciou).",
    "- propostas_acordo_ata: cada tentativa ou proposta de acordo registrada em ata, aceita ou recusada, com o valor quando a ata traz.",
    "- data_ajuizamento: a data de protocolo da inicial.",
    "- afastamento_inss_atual: se o documento mais recente deste pedaço diz que o empregado está afastado pelo INSS (em_curso = true, desde quando) ou que retornou (em_curso = false).",
  ];
}

/* ---------------------------------------------------------------- juntar */

const PESO: Record<Confianca, number> = { alta: 3, media: 2, baixa: 1 };
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const NIVEL = { sentenca: 1, acordao: 2, rr: 3 } as const;

function data(texto: string | null | undefined): string | null {
  const limpo = (texto ?? "").trim();
  const br = /^(\d{2})[/.-](\d{2})[/.-](\d{4})$/.exec(limpo);
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : limpo.slice(0, 10);
  if (!DATA.test(iso)) return null;
  const dia = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== iso ? null : iso;
}

type Lido = { pagina: number; trecho: string; confianca: Confianca };

/**
 * Os pedaços lidos de um documento → os dados da triagem e a origem de cada um (documento, "Num." do PJe do rodapé da
 * página, página, trecho conferido e confiança). Trecho que não confere com a página cai para confiança baixa.
 * `pedidosDaInicial`: os pedidos que a leitura trabalhista achou na inicial (nomes livres), para G quando a ficha não tem.
 */
export function rescisaoDaLeitura(
  lidos: readonly LeituraRescisao[],
  pedidosDaInicial: readonly string[],
  paginas: readonly string[],
  documentoId: string,
  conferidor: ConferidorDeTrecho
): { dados: DadosRescisao; origens: OrigensRescisao; temAlgo: boolean } {
  const dados = rescisaoVazia();
  const origens: OrigensRescisao = {};
  const de = (item: Lido): OrigemRescisao => {
    const conferido = conferidor.trecho(item.pagina, item.trecho);
    const pagina = conferido.pagina ?? item.pagina;
    return {
      documentoId,
      numPje: numPjeDaPagina(paginas[pagina - 1]),
      pagina,
      trecho: item.trecho.replace(/\s+/g, " ").trim().slice(0, 200) || null,
      confianca: conferido.conferido ? item.confianca : "baixa",
    };
  };
  /** Fica a origem mais confiável do campo. */
  const marcar = (campo: CampoRescisao, item: Lido): boolean => {
    const nova = de(item);
    const atual = origens[campo];
    if (atual && PESO[atual.confianca] >= PESO[nova.confianca]) return false;
    origens[campo] = nova;
    return true;
  };

  let inicial: OrigemRescisao | null = null;
  const alineas = new Map<string, boolean>();
  for (const lido of lidos) {
    if (lido.peticao_inicial && !inicial) inicial = de(lido.peticao_inicial);
    if (lido.pedido_ri) {
      dados.pedidoRi = true;
      marcar("pedidoRi", lido.pedido_ri);
    }
    for (const item of lido.alineas) {
      // Citada em algum pedaço vale mais que inferida em outro.
      alineas.set(item.alinea, (alineas.get(item.alinea) ?? true) && item.inferida);
      marcar("alineas", item);
    }
    if (lido.fatos_ri?.texto.trim() && marcar("fatosRi", lido.fatos_ri)) dados.fatosRi = lido.fatos_ri.texto.replace(/\s+/g, " ").trim().slice(0, 300);
    if (lido.situacao_declarada && marcar("situacaoDeclarada", lido.situacao_declarada)) {
      dados.situacaoDeclarada = lido.situacao_declarada.situacao;
      dados.dataAfastamento = lido.situacao_declarada.situacao === "afastou_se" ? data(lido.situacao_declarada.data) : null;
    }
    if (lido.tutela_ri) {
      dados.tutelaPedida = true;
      marcar("tutelaPedida", lido.tutela_ri);
      // Decidida prevalece sobre pendente.
      if (!dados.tutelaDecisao || dados.tutelaDecisao === "pendente") {
        dados.tutelaDecisao = lido.tutela_ri.decisao;
        origens.tutelaDecisao = de(lido.tutela_ri);
      }
    }
    for (const item of lido.estabilidade) {
      dados.estabilidadeAlegada = true;
      if (!dados.estabilidadeTipos.includes(item.tipo)) dados.estabilidadeTipos.push(item.tipo);
      marcar("estabilidadeAlegada", item);
      marcar("estabilidadeTipos", item);
    }
    for (const item of lido.alegacoes_saude) {
      if (!dados.alegacoesSaude.includes(item.tipo)) dados.alegacoesSaude.push(item.tipo);
      marcar("alegacoesSaude", item);
    }
    for (const item of lido.alegacoes_morais) {
      const campo = item.tipo === "assedio" ? "assedio" : item.tipo === "dano_moral" ? "danoMoral" : "discriminacao";
      dados[campo] = true;
      marcar(campo, item);
    }
    if (lido.fase) {
      const ordem = FASES_RESCISAO.findIndex((item) => item.valor === lido.fase?.fase);
      const atual = dados.fase ? FASES_RESCISAO.findIndex((item) => item.valor === dados.fase) : -1;
      if (ordem >= atual) {
        dados.fase = lido.fase.fase;
        origens.fase = de(lido.fase);
      }
    }
    for (const item of lido.atos_designados) {
      const dia = data(item.data);
      if (dia && (!dados.proximoAtoData || dia > dados.proximoAtoData)) {
        dados.proximoAtoData = dia;
        dados.proximoAtoDescricao = item.descricao.replace(/\s+/g, " ").trim().slice(0, 120) || null;
        origens.proximoAtoData = de(item);
      }
    }
    if (lido.resultado_ri) {
      const r = lido.resultado_ri;
      const julgado = r.resultado !== "nao_julgada";
      const nivelAtual = dados.resultadoRiDecisao ? NIVEL[dados.resultadoRiDecisao] : 0;
      if (!dados.resultadoRi || (julgado && (dados.resultadoRi === "nao_julgada" || NIVEL[r.decisao] >= nivelAtual))) {
        dados.resultadoRi = r.resultado;
        dados.resultadoRiDecisao = r.decisao;
        origens.resultadoRi = de(r);
      }
    }
    for (const item of lido.propostas_acordo_ata) {
      dados.propostaAcordoAta = true;
      marcar("propostaAcordoAta", item);
      if (item.valor !== null && item.valor > 0) {
        dados.propostaAcordoValor = Math.round(item.valor * 100) / 100;
        origens.propostaAcordoValor = de(item);
      }
    }
    if (lido.data_ajuizamento) {
      const dia = data(lido.data_ajuizamento.data);
      if (dia && marcar("dataAjuizamento", lido.data_ajuizamento)) dados.dataAjuizamento = dia;
    }
    if (lido.afastamento_inss_atual) {
      // O pedaço mais adiante nos autos é o mais recente.
      const atual = origens.afastamentoInssEmCurso;
      if (!atual || (atual.pagina ?? 0) <= lido.afastamento_inss_atual.pagina) {
        dados.afastamentoInssEmCurso = lido.afastamento_inss_atual.em_curso;
        dados.afastamentoInssDesde = lido.afastamento_inss_atual.em_curso ? data(lido.afastamento_inss_atual.desde) : null;
        origens.afastamentoInssEmCurso = de(lido.afastamento_inss_atual);
      }
    }
  }
  dados.alineas = ordenarAlineas(alineas.keys());
  dados.alineasInferidas = dados.alineas.length > 0 && [...alineas.values()].some(Boolean);
  if (inicial) {
    dados.pedidosLidos = [...new Set(pedidosDaInicial.map((nome) => normalizarPedido(nome)).filter((nome): nome is string => Boolean(nome)))];
    if (dados.pedidosLidos.length) origens.pedidosLidos = { ...inicial, trecho: null };
  }
  const completo = completarPelaInicial(dados, inicial);
  const temAlgo = Boolean(inicial) || Object.keys(origens).length > 0;
  return { dados: completo.dados, origens: { ...completo.origens, ...origens }, temAlgo };
}
