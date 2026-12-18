/** Opções dos campos trabalhistas (sem dependências: o catálogo de campos também usa). Espelham a migration. */

export const TIPOS_TERMINO = [
  { valor: "sem_justa_causa", rotulo: "Dispensa sem justa causa" },
  { valor: "pedido_demissao", rotulo: "Pedido de demissão" },
  { valor: "justa_causa", rotulo: "Dispensa por justa causa" },
  { valor: "rescisao_indireta", rotulo: "Rescisão indireta" },
  { valor: "acordo_484a", rotulo: "Acordo (art. 484-A da CLT)" },
  { valor: "termino_contrato", rotulo: "Término do contrato a prazo" },
  { valor: "em_vigor", rotulo: "Contrato em vigor" },
  { valor: "outro", rotulo: "Outro" },
];

export const AGENTES_LAUDO = [
  { valor: "insalubridade", rotulo: "Insalubridade" },
  { valor: "periculosidade", rotulo: "Periculosidade" },
  { valor: "ambos", rotulo: "Insalubridade e periculosidade" },
  { valor: "nenhum", rotulo: "Nenhum (laudo negativo)" },
];

export const GRAUS = [
  { valor: "minimo", rotulo: "Mínimo (10%)" },
  { valor: "medio", rotulo: "Médio (20%)" },
  { valor: "maximo", rotulo: "Máximo (40%)" },
];

export const DECISOES = [
  { valor: "sentenca", rotulo: "Sentença" },
  { valor: "acordao", rotulo: "Acórdão (TRT)" },
  { valor: "rr", rotulo: "Recurso de revista (TST)" },
];

export const BASES_ADICIONAL = [
  { valor: "salario_minimo", rotulo: "Salário-mínimo" },
  { valor: "salario_contratual", rotulo: "Salário contratual" },
];

export type ResultadoPedido = "deferido" | "em_parte" | "indeferido" | "nao_julgado";
export const RESULTADOS_PEDIDO: { valor: ResultadoPedido; rotulo: string }[] = [
  { valor: "deferido", rotulo: "Deferido" },
  { valor: "em_parte", rotulo: "Deferido em parte" },
  { valor: "indeferido", rotulo: "Indeferido" },
  { valor: "nao_julgado", rotulo: "Não julgado" },
];

export type EspecieAfastamento = "auxilio_doenca" | "acidentario" | "outro";
export const ESPECIES_AFASTAMENTO: { valor: EspecieAfastamento; rotulo: string }[] = [
  { valor: "auxilio_doenca", rotulo: "Auxílio-doença (B31)" },
  { valor: "acidentario", rotulo: "Auxílio-doença acidentário (B91)" },
  { valor: "outro", rotulo: "Outro" },
];


/** Prescrição (do processo e de cada pedido): se foi arguida e o que a decisão fez com ela. */
export type SituacaoPrescricao = "nao_alegada" | "alegada" | "acolhida" | "acolhida_em_parte" | "rejeitada";
export const SITUACOES_PRESCRICAO: { valor: SituacaoPrescricao; rotulo: string }[] = [
  { valor: "nao_alegada", rotulo: "Não alegada" },
  { valor: "alegada", rotulo: "Alegada, sem decisão" },
  { valor: "acolhida", rotulo: "Acolhida" },
  { valor: "acolhida_em_parte", rotulo: "Acolhida em parte" },
  { valor: "rejeitada", rotulo: "Rejeitada" },
];

/* ------------------------------------------------------------- pedidos */

/**
 * A lista fechada dos pedidos trabalhistas (o que a reclamação pede). A ficha grava o rótulo; um processo não tem o
 * mesmo pedido duas vezes. `termos` leva os nomes que a inicial, a sentença e a leitura dos autos costumam usar para o
 * mesmo pedido (sem acento e em minúsculas); vale o termo que aparece primeiro no nome.
 */
export interface PedidoDaLista {
  rotulo: string;
  termos: RegExp[];
}

export const PEDIDO_OUTRO = "Outro";

export const PEDIDOS_TRABALHISTAS: PedidoDaLista[] = [
  { rotulo: "Adicional de insalubridade", termos: [/insalubr/] },
  { rotulo: "Adicional de periculosidade", termos: [/periculos/] },
  { rotulo: "Adicional noturno", termos: [/noturn/] },
  { rotulo: "Intervalo intrajornada", termos: [/intrajornada/] },
  { rotulo: "Intervalo interjornada", termos: [/interjornada/] },
  { rotulo: "Horas extras", termos: [/horas? extras?/, /minutos residuais/, /banco de horas/, /compensacao de jornada/, /jornada de trabalho/] },
  { rotulo: "Domingos e feriados em dobro", termos: [/doming/, /feriad/, /repousos?( semanais?| dominical)?/, /\b386\b/, /dia do (comerciario|trabalho)/, /descanso semanal/] },
  { rotulo: "Acúmulo ou desvio de função", termos: [/acumulo/, /desvio de funcao/] },
  { rotulo: "Diferenças salariais", termos: [/diferencas? salaria/, /integracao de verbas salariais/, /equiparacao salarial/] },
  { rotulo: "Verbas rescisórias", termos: [/verbas (contratuais e )?rescisorias/, /diferencas? de verbas rescisorias/] },
  { rotulo: "Rescisão indireta", termos: [/rescisao indireta/] },
  { rotulo: "Nulidade do pedido de demissão", termos: [/pedido de demissao/] },
  { rotulo: "Reversão da justa causa", termos: [/justa causa/] },
  { rotulo: "Saldo de salário", termos: [/saldo (de )?salari/] },
  { rotulo: "Aviso prévio", termos: [/aviso.?previo/] },
  { rotulo: "Férias + 1/3", termos: [/ferias/] },
  { rotulo: "13º salário", termos: [/13o? salario/, /decimo terceiro/] },
  { rotulo: "FGTS e multa de 40%", termos: [/fgts/, /multa de 40/, /indenizacao de 40/] },
  { rotulo: "Seguro-desemprego", termos: [/seguro.?desemprego/] },
  { rotulo: "Multa do art. 477 da CLT", termos: [/\b477\b/] },
  { rotulo: "Multa do art. 467 da CLT", termos: [/\b467\b/] },
  { rotulo: "Multa convencional (CCT)", termos: [/multa (convencional|normativa)/, /convencao coletiva/, /\bcct\b/] },
  // Assédio e discriminação ficam separados do dano moral genérico (a triagem de rescisão indireta os distingue).
  { rotulo: "Assédio moral", termos: [/assedio/, /perseguicao/] },
  { rotulo: "Discriminação", termos: [/discrimina/] },
  { rotulo: "Danos morais", termos: [/danos? mora/] },
  { rotulo: "Danos materiais e pensão", termos: [/danos? materia/, /lucros cessantes/, /pens(ao|ionamento)/] },
  { rotulo: "Danos estéticos", termos: [/danos? estetic/] },
  { rotulo: "Doença ocupacional ou acidente de trabalho", termos: [/doenca/, /acidente de trabalho/] },
  { rotulo: "Estabilidade e indenização substitutiva", termos: [/estabilidade/, /garantia provisoria/] },
  { rotulo: "Reintegração", termos: [/reintegra/] },
  { rotulo: "Limbo previdenciário", termos: [/limbo/] },
  { rotulo: "Devolução de descontos", termos: [/descont/, /contribuic(ao|oes) (assistencia|sindica|confederativa)/, /seguro de vida/] },
  { rotulo: "PLR", termos: [/\bplr\b/, /participacao nos lucros/] },
  { rotulo: "Vale-transporte e benefícios", termos: [/vale.?(transporte|alimentacao|refeicao|compra)/, /plano de saude/] },
  { rotulo: "Entrega ou retificação do PPP", termos: [/\bppp\b/, /perfil profissiografico/] },
  { rotulo: "Anotação ou baixa na CTPS", termos: [/ctps/, /retificacao de registros/, /anotac/] },
  { rotulo: "Honorários advocatícios", termos: [/honorarios/] },
  { rotulo: "Justiça gratuita", termos: [/justica gratuita/, /isencao de custas/] },
  { rotulo: "Correção monetária e juros", termos: [/correcao monetaria/, /juros/] },
];

const semAcentoDoPedido = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/º/g, "o")
    .replace(/\s+/g, " ")
    .trim();

/** O rótulo da lista para um nome de pedido (como a inicial ou a leitura escreveu); null se nenhum casa. */
export function pedidoDaLista(nome: string | null | undefined): string | null {
  const texto = semAcentoDoPedido(nome ?? "");
  if (!texto) return null;
  const exato = PEDIDOS_TRABALHISTAS.find((item) => semAcentoDoPedido(item.rotulo) === texto);
  if (exato) return exato.rotulo;
  // Vale o termo que aparece primeiro no texto ("Danos morais por supressão do adicional de insalubridade" é dano moral;
  // "Reflexos do adicional de insalubridade no FGTS" é insalubridade); no empate, a ordem da lista.
  let melhor: { rotulo: string; posicao: number } | null = null;
  for (const item of PEDIDOS_TRABALHISTAS) {
    for (const termo of item.termos) {
      const achado = termo.exec(texto);
      if (achado && (!melhor || achado.index < melhor.posicao)) melhor = { rotulo: item.rotulo, posicao: achado.index };
    }
  }
  return melhor?.rotulo ?? null;
}

/** "Outro: …" (pedido fora da lista, com o complemento). */
export function pedidoOutro(complemento: string): string {
  return `${PEDIDO_OUTRO}: ${complemento.replace(/\s+/g, " ").trim().slice(0, 160)}`;
}

/**
 * O pedido como a ficha grava: o rótulo da lista, ou "Outro: complemento" quando nada da lista casa. Aceita o rótulo
 * escolhido na tela, "Outro: …" e o nome livre que a leitura dos autos ou um lançamento antigo trazem.
 */
export function normalizarPedido(nome: string | null | undefined): string | null {
  const texto = (nome ?? "").replace(/\s+/g, " ").trim();
  if (!texto) return null;
  const outro = /^outros?\s*[:\-–—]\s*(.+)$/i.exec(texto);
  if (outro) return pedidoDaLista(outro[1]) ?? pedidoOutro(outro[1]);
  if (semAcentoDoPedido(texto) === semAcentoDoPedido(PEDIDO_OUTRO)) return null;
  return pedidoDaLista(texto) ?? pedidoOutro(texto);
}

/** A chave para achar o mesmo pedido no processo (sem acento nem caixa). */
export function chaveDoPedidoDaLista(nome: string | null | undefined): string {
  return semAcentoDoPedido(normalizarPedido(nome) ?? "");
}
