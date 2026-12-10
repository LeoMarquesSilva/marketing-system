import { z } from "zod";
import type { SugestaoNova } from "./autos-types";
import { campoPorChave, estaPreenchido, formatarValor, type Valores } from "./campos";
import type { BlocoDeTexto, Conferidor } from "./sugestoes";

/**
 * Leitura de entrada de cliente (carteira nova ou transferida), comum a todas as áreas: o que o escritório anterior
 * deixou (contrário, bloqueio e penhora, defesas, última movimentação, renúncia comunicada) e os prazos em curso para o
 * cliente. Lê o começo dos autos (a inicial) e o fim (o que está pendente). Os campos viram sugestões do cadastro
 * (grupo "Entrada do cliente"); os prazos vão para proc_prazos como "sugerido", com o motivo, e nunca são aceitos
 * sozinhos. Sem banco: o servidor (`entrada-leitura-server.ts`) chama a IA e grava.
 */

const TEXTO = z.object({
  valor: z.string().nullable(),
  pagina: z.number().int().nullable(),
  trecho: z.string().nullable().describe("Cópia literal, curta (até 300 caracteres), do texto dos autos que sustenta o valor."),
});

export const ESQUEMA_LEITURA_ENTRADA = z.object({
  classe: z
    .string()
    .nullable()
    .describe("A classe processual como está na capa, no cabeçalho ou na autuação (ex.: Recuperação Judicial; Execução de Título Extrajudicial; Procedimento Comum Cível; Habilitação de Crédito). Null se não aparecer."),
  acao: TEXTO.describe("O tipo de ação pelo pedido da inicial, com o nome exato da lista de ações do VIOS dada (o mais próximo do pedido principal); nunca o rito (Procedimento Comum, Juizado Especial)."),
  objeto: TEXTO.describe("O objeto da ação: uma frase com o que se pede na inicial (ex.: indenização por danos morais por negativação indevida; cobrança de notas fiscais de serviços não pagas)."),
  contrario_principal: TEXTO.describe("A principal parte contrária ao cliente (nome como nos autos)."),
  polo_cliente: z.enum(["ativo", "passivo"]).nullable().describe("Em que polo o cliente está."),
  pedido_bloqueio: z
    .object({ houve: z.enum(["sim", "nao"]).nullable(), detalhe: z.string().nullable(), pagina: z.number().int().nullable(), trecho: z.string().nullable() })
    .describe("Houve pedido de bloqueio (Sisbajud), penhora, arresto ou indisponibilidade contra quem? O que foi pedido e o resultado."),
  bens_penhorados: TEXTO.describe("Bens efetivamente penhorados, bloqueados ou arrestados (valores e bens), com data."),
  defesas_adotadas: TEXTO.describe("Defesas e recursos do cliente já apresentados (contestação, embargos, impugnação, exceção, recursos), com data."),
  ultima_movimentacao: z.object({ data: z.string().nullable().describe("AAAA-MM-DD"), texto: z.string().nullable(), pagina: z.number().int().nullable() }),
  renuncia: z
    .object({
      comunicada: z.enum(["sim", "nao"]).nullable().describe("sim: há nos autos petição de renúncia do advogado anterior do cliente ou comunicação dela ao cliente."),
      data: z.string().nullable().describe("AAAA-MM-DD da petição ou da comunicação."),
      pagina: z.number().int().nullable(),
      trecho: z.string().nullable(),
    })
    .describe("Renúncia do advogado (ou escritório) anterior do cliente."),
  prazos: z
    .array(
      z.object({
        ato: z.string().describe("O que o cliente precisa fazer (ex.: manifestar-se sobre o laudo; apresentar contrarrazões; pagar em 15 dias)."),
        tarefa_vios: z.string().nullable().describe("O tipo de tarefa da lista da área no VIOS que corresponde ao ato (nome exato da lista dada), ou null."),
        data_intimacao: z.string().nullable().describe("AAAA-MM-DD da intimação ou publicação que abriu o prazo."),
        forma_intimacao: z.string().nullable().describe("Como: publicação no DJEN/DJe, intimação eletrônica pelo portal, carta, mandado, ciência nos autos."),
        dias: z.number().int().nullable(),
        origem_dias: z.enum(["decisao", "legal"]).nullable().describe("decisao: os dias estão no despacho/decisão; legal: a decisão não fixou e os dias são do prazo legal."),
        fundamento: z.string().nullable().describe("Artigo do prazo legal (ex.: CPC art. 1.003, § 5º) ou 'fixado na decisão'."),
        contagem: z.enum(["uteis", "corridos"]).nullable().describe("corridos só quando a lei manda (ex.: Lei 11.101, art. 189, § 1º, I); no CPC, úteis."),
        pagina: z.number().int().nullable(),
        trecho: z.string().nullable().describe("Cópia literal da ordem ou da intimação (até 300 caracteres)."),
        sem_manifestacao: z.string().describe("Por que o prazo está em curso: o que há depois da intimação nos autos (nada do cliente, só atos do cartório, etc.)."),
        confianca: z.enum(["alta", "media", "baixa"]),
      })
    )
    .describe("Só prazos EM CURSO para o cliente: intimação dirigida a ele (ou às partes) sem manifestação dele depois. Vazio se não houver."),
});

export type LeituraDeEntrada = z.infer<typeof ESQUEMA_LEITURA_ENTRADA>;

export function instrucoesDaLeituraDeEntrada(): string {
  return [
    "Você é advogado(a) de controladoria jurídica e está saneando um processo que o escritório acabou de receber de outro escritório (cliente novo ou carteira transferida).",
    "Leia os trechos dos autos (o começo e o fim do processo, com a marca [[PÁGINA n]]) e responda só com o que está escrito neles. Não invente nada: o que não aparecer fica null.",
    "Cada valor vem com a página e um trecho literal curto que o sustente.",
    "",
    "PRAZOS EM CURSO (o mais importante):",
    "- Liste só o prazo que está correndo para o CLIENTE agora: uma intimação ou publicação dirigida ao cliente (ou a todas as partes) mandando fazer algo, SEM petição ou ato do cliente depois dela nos autos.",
    "- Se depois da intimação há manifestação do cliente, o prazo foi cumprido: não liste.",
    "- Se a ordem é só para a parte contrária, o perito, o cartório ou o administrador judicial, não liste.",
    "- Data da intimação: a da publicação no DJEN/DJe, a da intimação eletrônica (ciência ou decurso de 10 dias, se for o caso) ou a da juntada do mandado/AR cumprido. Escreva a forma em forma_intimacao.",
    "- Dias: se a decisão fixa (\"em 15 dias\", \"no prazo de 5 dias\"), origem_dias = decisao. Se não fixa, use o prazo legal do ato e diga o artigo (origem_dias = legal): manifestação sem prazo fixado, 5 dias (CPC art. 218, § 3º); contestação, 15 (art. 335); réplica, 15 (arts. 350 e 351); embargos à execução, 15 (art. 915); impugnação ao cumprimento, 15 (art. 525); pagamento voluntário no cumprimento, 15 (art. 523); apelação, contrarrazões, agravo de instrumento, agravo interno, recurso especial e extraordinário, 15 (art. 1.003, § 5º); embargos de declaração, 5 (art. 1.023).",
    "- Recuperação judicial e falência (Lei 11.101): prazos em dias corridos (art. 189, § 1º, I).",
    "- tarefa_vios: escolha da lista de tipos de tarefa da área dada abaixo o nome que corresponde ao ato; se nenhum corresponder, null.",
    "- Em sem_manifestacao, explique em uma frase o que há nos autos depois da intimação.",
    "- O 'hoje' é informado: prazo cuja intimação é muito antiga e que já venceu ainda pode ser listado (a equipe confere), com confiança baixa.",
    "",
    "OUTROS CAMPOS:",
    "- classe: a classe processual da ação de origem (primeiro grau) escrita nos autos (capa, cabeçalho das decisões, autuação), como está escrita; não a do recurso (Apelação, Agravo, Recurso Especial). Não deduza pelo assunto: se não estiver escrita, null.",
    "- acao: o tipo de ação pelo que se pede na petição inicial (e não pela classe), escolhido da lista de ações do VIOS dada abaixo, com o nome exato dela. A classe Procedimento Comum, Ordinário, Sumário ou do Juizado Especial é só o rito: nunca é a ação. Ex.: pedido de dano moral ou material, Indenizatória; cobrança de dívida, Cobrança; declarar inexistência de débito, Declaratória; obrigar a fazer, Obrigação de Fazer/ Não Fazer; despejo, Despejo; execução de título, Execução de Título Extrajudicial. A ação é obrigatória no cadastro da pasta: escolha sempre o nome da lista que mais se aproxima do pedido principal; null só se a inicial não estiver nos trechos e nada indicar o pedido.",
    "- objeto: uma frase com o que se pede na inicial (o pedido e o motivo), sem nomes de advogados.",
    "- Identifique o cliente nos autos pelo nome dado (ou pelo autor/réu da lista). Ele pode ser credor numa recuperação judicial ou falência de outra empresa: aí a parte contrária é a recuperanda ou a massa, e as defesas são as do cliente como credor (habilitação, impugnação, objeção ao plano).",
    "- contrario_principal: a principal parte contrária ao cliente.",
    "- pedido_bloqueio: houve pedido de bloqueio/penhora/arresto (de qualquer parte)? detalhe: o que foi pedido, contra quem e o resultado.",
    "- bens_penhorados: só o que foi efetivamente constrito.",
    "- defesas_adotadas: as defesas e recursos que o CLIENTE já apresentou, com data.",
    "- ultima_movimentacao: o último ato do processo nos trechos (data e uma frase).",
    "- renuncia: petição de renúncia do advogado anterior DO CLIENTE (não da parte contrária) ou comunicação dela ao cliente (CPC art. 112).",
  ].join("\n");
}

/** Os trechos que a IA lê: o primeiro bloco (inicial, citação, defesa) e os últimos (o que está pendente). */
export function blocosDaEntrada(blocos: BlocoDeTexto[], ultimos = 2): BlocoDeTexto[] {
  if (blocos.length <= ultimos + 1) return blocos;
  return [blocos[0], ...blocos.slice(-ultimos)];
}

export function entradaDaLeituraDeEntrada(
  dados: {
    cnj: string | null;
    cliente: string | null;
    polo: string | null;
    area: string | null;
    classe: string | null;
    hoje: string;
    tarefas: string[];
    /** Os tipos de ação do VIOS (sem os ritos e os recursos). */
    acoes?: string[];
    /** Autor e réu como vieram na lista do cliente. */
    autor?: string | null;
    reu?: string | null;
  },
  blocos: BlocoDeTexto[],
  total: number
): string {
  const lista = dados.tarefas.length ? dados.tarefas.join("; ") : "(lista indisponível: tarefa_vios = null)";
  return [
    `Processo: ${dados.cnj ?? "?"}; classe: ${dados.classe ?? "?"}; área: ${dados.area ?? "?"}.`,
    `Cliente: ${dados.cliente ?? "?"}${dados.polo ? ` (polo ${dados.polo}, segundo a lista do cliente)` : ""}.`,
    ...(dados.autor || dados.reu ? [`Na lista do cliente: autor ${dados.autor ?? "?"}; réu ${dados.reu ?? "?"}.`] : []),
    `Hoje: ${dados.hoje}. Os autos têm ${total} páginas; seguem o começo e o fim.`,
    `Tipos de tarefa de Prazo da área no VIOS: ${lista}.`,
    `Lista de ações do VIOS (para o campo acao): ${dados.acoes?.length ? dados.acoes.join("; ") : "(lista indisponível: acao = null)"}.`,
    "",
    ...blocos.map((bloco) => `===== PÁGINAS ${bloco.inicio} a ${bloco.fim} =====\n${bloco.texto}`),
  ].join("\n");
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const data = (valor: string | null | undefined) => (valor && DATA.test(valor) ? valor : null);

/** Os campos de entrada lidos viram sugestões do cadastro (só o que falta ou mudou), com página e trecho conferidos. */
export function sugestoesDaEntrada(leitura: LeituraDeEntrada, valores: Valores, conferir: Conferidor, acoes: string[] = []): SugestaoNova[] {
  const sugestoes: SugestaoNova[] = [];
  const propor = (campo: string, valor: string | null, pagina: number | null, trecho: string | null, confianca: "alta" | "media" | "baixa" = "media") => {
    const item = campoPorChave(campo);
    if (!item || valor === null || valor === "" || (estaPreenchido(valores[campo]) && String(valores[campo]) === valor)) return;
    const conferido = conferir.trecho(pagina, trecho);
    sugestoes.push({
      tipo: "campo",
      campo,
      parteId: null,
      item: campo,
      chave: `entrada:${campo}:${valor.slice(0, 120)}`,
      resumo: `${item.rotulo}: ${formatarValor(item, valor)}`,
      valor: { valor },
      pagina: conferido.pagina,
      trecho: trecho?.slice(0, 600) ?? null,
      trechoConferido: conferido.conferido,
      confianca: conferido.conferido ? confianca : "baixa",
    });
  };
  const t = (valor: string | null | undefined) => (valor ?? "").trim() || null;
  // A ação só entra com o nome exato de um item da lista do VIOS (o que a IA escreveu fora dela não serve ao cadastro).
  const chaveDaAcao = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const lida = t(leitura.acao?.valor);
  const acao = lida ? acoes.find((item) => chaveDaAcao(item) === chaveDaAcao(lida)) ?? null : null;
  if (acao && !estaPreenchido(valores.acao)) propor("acao", acao, leitura.acao.pagina, leitura.acao.trecho);
  if (!estaPreenchido(valores.objeto)) propor("objeto", t(leitura.objeto?.valor), leitura.objeto?.pagina ?? null, leitura.objeto?.trecho ?? null);
  propor("contrario_principal", t(leitura.contrario_principal.valor), leitura.contrario_principal.pagina, leitura.contrario_principal.trecho);
  if (leitura.pedido_bloqueio.houve) propor("pedido_bloqueio", leitura.pedido_bloqueio.houve, leitura.pedido_bloqueio.pagina, leitura.pedido_bloqueio.trecho);
  propor("pedido_bloqueio_detalhe", t(leitura.pedido_bloqueio.detalhe), leitura.pedido_bloqueio.pagina, leitura.pedido_bloqueio.trecho);
  propor("bens_penhorados", t(leitura.bens_penhorados.valor), leitura.bens_penhorados.pagina, leitura.bens_penhorados.trecho);
  propor("defesas_adotadas", t(leitura.defesas_adotadas.valor), leitura.defesas_adotadas.pagina, leitura.defesas_adotadas.trecho);
  const movimento = data(leitura.ultima_movimentacao.data);
  if (movimento) propor("ultima_movimentacao_data", movimento, leitura.ultima_movimentacao.pagina, null, "alta");
  propor("ultima_movimentacao", t(leitura.ultima_movimentacao.texto), leitura.ultima_movimentacao.pagina, null);
  if (leitura.renuncia.comunicada) propor("renuncia_comunicada", leitura.renuncia.comunicada, leitura.renuncia.pagina, leitura.renuncia.trecho);
  const renuncia = data(leitura.renuncia.data);
  if (leitura.renuncia.comunicada === "sim" && renuncia) propor("renuncia_data", renuncia, leitura.renuncia.pagina, leitura.renuncia.trecho);
  return sugestoes;
}

/** Um prazo lido, pronto para `incluirPrazo` (origem "ia"). */
export interface PrazoLido {
  ato: string;
  tarefaNome: string | null;
  dataIntimacao: string | null;
  formaIntimacao: string | null;
  dias: number | null;
  contagem: "uteis" | "corridos" | null;
  origemDias: "decisao" | "legal" | null;
  fundamento: string | null;
  pagina: number | null;
  trecho: string | null;
  trechoConferido: boolean;
  semManifestacao: string;
  motivo: string;
  confianca: "alta" | "media" | "baixa";
}

/**
 * Os prazos lidos, conferidos: sem ato ou sem data ficam de fora; trecho que não está nos autos derruba a confiança.
 * Repetidos (mesmo ato e mesma intimação) e os que já existem no processo (`jaExistem`: "data|ato") saem.
 */
export function prazosDaEntrada(leitura: LeituraDeEntrada, conferir: Conferidor, jaExistem: Set<string>): PrazoLido[] {
  const vistos = new Set(jaExistem);
  const prazos: PrazoLido[] = [];
  for (const prazo of leitura.prazos) {
    const ato = prazo.ato.trim();
    const dataIntimacao = data(prazo.data_intimacao);
    if (!ato || !dataIntimacao) continue;
    const conferido = conferir.trecho(prazo.pagina, prazo.trecho);
    // Uma intimação, um prazo: a mesma data e página (ou o mesmo ato) já sugerida, decidida ou nesta leitura não repete.
    const chaves = chavesDoPrazo(dataIntimacao, ato, conferido.pagina ?? prazo.pagina);
    if (chaves.some((chave) => vistos.has(chave))) continue;
    for (const chave of chaves) vistos.add(chave);
    const dias = prazo.dias && prazo.dias >= 1 && prazo.dias <= 365 ? prazo.dias : null;
    prazos.push({
      ato: ato.slice(0, 300),
      tarefaNome: prazo.tarefa_vios?.trim() || null,
      dataIntimacao,
      formaIntimacao: prazo.forma_intimacao?.trim() || null,
      dias,
      contagem: prazo.contagem,
      origemDias: dias ? prazo.origem_dias : null,
      fundamento: prazo.fundamento?.trim() || null,
      pagina: conferido.pagina,
      trecho: prazo.trecho?.trim().slice(0, 2000) || null,
      trechoConferido: conferido.conferido,
      semManifestacao: prazo.sem_manifestacao.trim(),
      motivo: `Lido nos autos${conferido.pagina ? `, p. ${conferido.pagina}` : ""}${conferido.conferido ? "" : " (trecho não localizado no PDF: confira)"}.`,
      confianca: conferido.conferido ? prazo.confianca : "baixa",
    });
  }
  return prazos;
}

/**
 * As chaves com que um prazo se repete: a mesma intimação (data e página dos autos), que a IA descreve com palavras
 * diferentes a cada leitura, ou o mesmo ato na mesma data.
 */
export function chavesDoPrazo(dataIntimacao: string | null, ato: string, pagina: number | null | undefined): string[] {
  return [chaveDoPrazo(dataIntimacao, ato), ...(dataIntimacao && pagina ? [`${dataIntimacao}|p${pagina}`] : [])];
}

export function chaveDoPrazo(dataIntimacao: string | null, ato: string): string {
  return `${dataIntimacao ?? ""}|${ato.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60)}`;
}
