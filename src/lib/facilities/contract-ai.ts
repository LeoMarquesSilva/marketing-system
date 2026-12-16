import "server-only";

// Lê o PDF (ou a foto) de um contrato ou de uma ordem de serviço e devolve os campos para
// pré-preencher o formulário. A pessoa confere antes de salvar; nada é gravado daqui.
import { generateObject } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { z } from "zod";
import { OPENAI_DEFAULT_MODEL, openAIGenerationOptions } from "@/lib/openai-models";
import { openAIKey } from "@/lib/openai-keys";
import { onlyDigits } from "@/lib/masks-br";
import { ADJUSTMENT_INDEXES, ORDER_ITEM_CHARGES, VALUE_PERIODS, type ContractExtraction, type OrderItem } from "./types";
import { checkOrderTotal, type OrderCheck } from "./order";
import { FacilitiesHttpError } from "./server";

export function contractAiKey(): string | null {
  return openAIKey("facilities");
}

const orderItemSchema = z.object({
  descricao: z.string().describe("Nome do item ou serviço, como está na ordem."),
  quantidade: z.number().nullable(),
  unidade: z.string().nullable().describe("Unidade como está na ordem: Un, M², ML, hora. Null se não aparecer."),
  valor_unitario: z.number().nullable(),
  valor_total: z
    .number()
    .nullable()
    .describe("Total impresso na linha, em qualquer coluna de total (produtos, serviços, geral). Null só se a linha não traz total; nunca calcule."),
  cobranca: z
    .enum(ORDER_ITEM_CHARGES)
    .describe("cobrado = entra no valor da ordem; nao_cobrado = comodato, empréstimo, bonificação ou brinde; desconto = abate do valor (total positivo)."),
});

const extractionSchema = z.object({
  tipo_documento: z
    .enum(["contrato", "ordem_servico"])
    .describe(
      "ordem_servico = ordem de serviço, pedido, orçamento aprovado ou recibo com lista de itens; contrato = contrato, termo, proposta ou aditivo com cláusulas de vigência."
    ),
  numero_ordem: z.string().nullable().describe("Número da ordem de serviço ou do pedido. Null em contrato."),
  data_ordem: z.string().nullable().describe("Data de emissão ou lançamento da ordem, AAAA-MM-DD. Null em contrato."),
  itens: z.array(orderItemSchema).describe("Itens e serviços da ordem. Lista vazia em contrato."),
  clausulas: z
    .array(z.string())
    .describe(
      "Cláusulas e condições escritas na ordem (responsabilidade, garantia, entrega, pagamento, multa), uma por item, fiéis ao texto. Vazia em contrato ou se a ordem não trouxer nenhuma."
    ),
  titulo: z.string().nullable().describe("Nome curto, ex.: 'Locação do escritório', 'Licença Legal One', 'Barril de chope 50 L'."),
  objeto: z.string().nullable().describe("Objeto do contrato em uma ou duas frases."),
  inicio_vigencia: z.string().nullable().describe("Início da vigência, AAAA-MM-DD."),
  fim_vigencia: z.string().nullable().describe("Fim da vigência atual, AAAA-MM-DD. Null se prazo indeterminado."),
  renovacao_automatica: z.boolean().nullable(),
  prazo_renovacao_meses: z.number().int().nullable().describe("Duração de cada renovação, em meses."),
  aviso_previo_dias: z.number().int().nullable().describe("Antecedência para não renovar ou rescindir, em dias (1 mês = 30 dias)."),
  carencia_meses: z
    .number()
    .int()
    .nullable()
    .describe("Carência, fidelidade ou permanência mínima, em meses: período em que sair do contrato custa multa. Null se não houver."),
  multa_carencia_percentual: z
    .number()
    .nullable()
    .describe("Multa para sair durante a carência, em % das parcelas restantes (ex.: 30). Null se a multa for em reais ou não existir."),
  multa_carencia_valor: z.number().nullable().describe("Multa para sair durante a carência, em reais, quando for um valor fixo."),
  indice_reajuste: z.enum(ADJUSTMENT_INDEXES).nullable().describe("ipca, igpm, inpc, ivar, fixo (percentual fixo) ou outro."),
  mes_reajuste: z.number().int().min(1).max(12).nullable().describe("Mês-base do reajuste anual (1-12)."),
  valor: z.number().nullable().describe("Valor do contrato em reais, sem símbolo."),
  periodicidade_valor: z.enum(VALUE_PERIODS).nullable().describe("mensal, anual ou total."),
  contratante: z.string().nullable().describe("Quem contrata (o escritório), como está no contrato."),
  documento_contratada: z.string().nullable().describe("CNPJ ou CPF de quem presta o serviço."),
  resumo: z.string().nullable().describe("Até 3 frases com o que mais importa: multa de rescisão, garantias, obrigações fora do comum."),
});

const SYSTEM_PROMPT = `Você lê contratos de fornecedores de um escritório de advocacia (Bismarchi | Pires Sociedade de Advogados).
Extraia só o que está escrito no documento; quando a informação não aparecer, devolva null — nunca invente.
Datas sempre em AAAA-MM-DD. Se o contrato diz "prazo de 12 meses a partir da assinatura" e a data de assinatura aparece, calcule o fim da vigência.
Aviso prévio em dias (30 dias por mês). Valores em reais como número (1.234,56 → 1234.56).
Carência (fidelidade, permanência mínima, "nos primeiros N meses") em meses, com a multa para sair antes: em % das parcelas restantes ou em reais.
O contratante é o escritório; a contratada é o fornecedor.

Quando o documento for uma ordem de serviço ou pedido:
- valor = total final do documento, com periodicidade "total", a menos que a ordem diga que é mensal ou anual.
- Liste cada linha de produto ou serviço uma vez só. Se um item principal traz a composição dele logo abaixo, liste só os componentes: repetir o principal contaria o valor em dobro. Linha que só soma as outras (total, subtotal) não é item.
- Frete, taxa de entrega e outras despesas cobradas viram itens. Desconto vira item com cobranca "desconto".
- Equipamento em comodato e bonificação são "nao_cobrado", mesmo quando trazem preço.
- O total da linha pode estar em colunas separadas, como "Total produtos" e "Total serviços": use a que estiver preenchida naquela linha.
- Papel escaneado costuma estar torto: antes de responder, conte as descrições e as linhas de valores da tabela. São a mesma quantidade, na mesma ordem; não pule nem desloque nenhuma.
- Copie os números como estão, sem recalcular, mesmo que quantidade × unitário não dê o total.
- Campo de preenchimento vazio (assinatura, data de recolha não definida) não é cláusula.
- Data de entrega não é vigência: deixe início e fim da vigência null, a menos que o serviço seja contínuo e a ordem diga o período.`;

/** Carência e multa: percentual tem preferência; sem prazo, nada da carência é usado. */
function carencia(object: z.infer<typeof extractionSchema>): Pick<ContractExtraction, "grace_months" | "grace_penalty_value" | "grace_penalty_kind"> {
  const months = object.carencia_meses && object.carencia_meses > 0 && object.carencia_meses <= 120 ? object.carencia_meses : null;
  if (!months) return { grace_months: null, grace_penalty_value: null, grace_penalty_kind: null };
  const percent = object.multa_carencia_percentual;
  if (percent != null && percent >= 0 && percent <= 100)
    return { grace_months: months, grace_penalty_value: Math.round(percent), grace_penalty_kind: "percentual" };
  const amount = object.multa_carencia_valor;
  if (amount != null && amount >= 0) return { grace_months: months, grace_penalty_value: amount, grace_penalty_kind: "valor" };
  return { grace_months: months, grace_penalty_value: null, grace_penalty_kind: null };
}

const amountOrNull = (value: number | null) => (value != null && Number.isFinite(value) ? Math.round(Math.abs(value) * 100) / 100 : null);

function orderItems(items: z.infer<typeof orderItemSchema>[]): OrderItem[] {
  return items
    .filter((item) => item.descricao.trim())
    .slice(0, 100)
    .map((item) => ({
      description: item.descricao.trim().slice(0, 400),
      quantity: item.quantidade != null && item.quantidade >= 0 ? item.quantidade : null,
      unit: item.unidade?.trim().slice(0, 20) || null,
      unit_price: amountOrNull(item.valor_unitario),
      total: amountOrNull(item.valor_total),
      charge: item.cobranca,
    }));
}

/** Tempo total da leitura: a rota tem 60 s. */
const READ_BUDGET_MS = 55_000;
/** Só relê se ainda couber outra leitura inteira. */
const REREAD_LIMIT_MS = 27_000;

/** O que dizer à IA quando a soma dos itens não fecha com o valor da ordem. */
function rereadHint(check: OrderCheck, value: number | null): string | null {
  if (check.status === "incompleto") {
    return `Na primeira leitura, ${check.missing} item(ns) cobrado(s) ficaram sem total. Releia a tabela inteira, linha por linha, olhando todas as colunas de total.`;
  }
  if (check.status === "diferente") {
    return `Na primeira leitura, os itens cobrados somaram ${check.total.toFixed(2)}, mas o valor da ordem é ${(value ?? 0).toFixed(2)}. Algum item foi pulado, repetido ou deslocado. Releia a tabela inteira, linha por linha. Não ajuste números para fechar a conta: se o documento não fecha, devolva como está.`;
  }
  return null;
}

const isoDate = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);

export async function extractContract(input: { apiKey: string; bytes: Uint8Array; contentType: string; fileName: string }): Promise<ContractExtraction> {
  const isPdf = input.contentType === "application/pdf";
  const isImage = input.contentType.startsWith("image/");
  if (!isPdf && !isImage) {
    throw new FacilitiesHttpError("A leitura automática funciona com PDF ou foto do contrato.", 415, "UNSUPPORTED_TYPE");
  }

  const modelId = process.env.OPENAI_CONTRACTS_MODEL?.trim() || OPENAI_DEFAULT_MODEL;
  const startedAt = Date.now();
  const read = async (hint: string | null) => {
    const { object } = await generateObject({
      model: createOpenAI({ apiKey: input.apiKey })(modelId),
      schema: extractionSchema,
      schemaName: "contrato_fornecedor",
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `Leia o documento "${input.fileName}" e preencha os campos.${hint ? `\n${hint}` : ""}` },
            isPdf
              ? { type: "file", data: input.bytes, mediaType: "application/pdf", filename: input.fileName }
              : { type: "image", image: input.bytes, mediaType: input.contentType },
          ],
        },
      ],
      ...openAIGenerationOptions(modelId, { reasoningEffort: hint ? "medium" : "low", temperature: 0 }),
      maxRetries: hint ? 0 : 1,
      abortSignal: AbortSignal.timeout(Math.max(1_000, READ_BUDGET_MS - (Date.now() - startedAt))),
    });
    return toExtraction(object);
  };

  const first = await read(null);
  const check = checkOrderTotal(first.order_items, first.value);
  const hint = first.document_type === "ordem_servico" ? rereadHint(check, first.value) : null;
  if (!hint || Date.now() - startedAt > REREAD_LIMIT_MS) return first;
  try {
    const second = await read(hint);
    // A segunda só vale se fechar a conta; senão fica a primeira, e a tela avisa a diferença.
    return checkOrderTotal(second.order_items, second.value).status === "confere" ? second : first;
  } catch (error) {
    console.error("[facilities] releitura da ordem:", error instanceof Error ? error.message : error);
    return first;
  }
}

function toExtraction(object: z.infer<typeof extractionSchema>): ContractExtraction {
  const start = isoDate(object.inicio_vigencia);
  const end = isoDate(object.fim_vigencia);
  const document = object.documento_contratada ? onlyDigits(object.documento_contratada) : "";
  const isOrder = object.tipo_documento === "ordem_servico";
  return {
    document_type: object.tipo_documento,
    order_number: (isOrder && object.numero_ordem?.trim().slice(0, 60)) || null,
    order_date: isOrder ? isoDate(object.data_ordem) : null,
    order_items: isOrder ? orderItems(object.itens) : [],
    clauses: isOrder
      ? object.clausulas
          .map((clause) => clause.replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .join("\n")
          .slice(0, 6000) || null
      : null,
    title: object.titulo?.trim() || null,
    object: object.objeto?.trim() || null,
    start_date: start,
    end_date: end && (!start || end >= start) ? end : null,
    auto_renew: object.renovacao_automatica,
    renewal_months: object.prazo_renovacao_meses && object.prazo_renovacao_meses > 0 ? object.prazo_renovacao_meses : null,
    notice_days: object.aviso_previo_dias != null && object.aviso_previo_dias >= 0 ? object.aviso_previo_dias : null,
    ...carencia(object),
    adjustment_index: object.indice_reajuste,
    adjustment_month: object.mes_reajuste,
    value: object.valor != null && object.valor >= 0 ? object.valor : null,
    value_period: object.periodicidade_valor,
    contracting_party: object.contratante?.trim() || null,
    supplier_document: document.length === 11 || document.length === 14 ? document : null,
    summary: object.resumo?.trim() || null,
  };
}
