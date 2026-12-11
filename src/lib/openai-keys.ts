/**
 * Uma chave da OpenAI por categoria do sistema, para o painel de uso da OpenAI
 * mostrar onde vai o gasto. Sem a chave da categoria, usa a chave geral
 * (NEXT_OPENAI_API_KEY ou OPENAI_API_KEY), então dá para trocar aos poucos.
 */
export const OPENAI_KEY_ENV = {
  conteudo: "OPENAI_API_KEY_CONTEUDO",
  atendimento: "OPENAI_API_KEY_ATENDIMENTO",
  pessoas: "OPENAI_API_KEY_PESSOAS",
  relacionamento: "OPENAI_API_KEY_RELACIONAMENTO",
  facilities: "OPENAI_API_KEY_FACILITIES",
  analisePublicacao: "OPENAI_API_KEY_ANALISE_PUBLICACAO",
  processos: "OPENAI_API_KEY_PROCESSOS",
} as const;

export type OpenAIKeyCategory = keyof typeof OPENAI_KEY_ENV;

export function openAIKey(category: OpenAIKeyCategory): string | null {
  return (
    process.env[OPENAI_KEY_ENV[category]]?.trim() ||
    process.env.NEXT_OPENAI_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    null
  );
}

/**
 * Saneamento de processos (10/12/2026): o gasto da OpenAI é cobrado da área dona do processo. Cada área tem um projeto
 * na OpenAI com uma chave própria. "Cível | Insolvência" (a Reestruturação dividida no VIOS) paga pelo projeto da
 * Insolvência. Área sem projeto (Distressed Deals, Operações Legais), vazia ou sem a variável usa a chave de reserva,
 * a dos processos (`openAIKey("processos")`).
 */
export const OPENAI_KEY_SANEAMENTO_ENV: Record<string, string> = {
  trabalhista: "OPENAI_API_KEY_SANEAMENTO_TRABALHISTA",
  "recuperacao de credito": "OPENAI_API_KEY_SANEAMENTO_RECUPERACAO_CREDITO",
  civel: "OPENAI_API_KEY_SANEAMENTO_CIVEL",
  "civel | insolvencia": "OPENAI_API_KEY_SANEAMENTO_INSOLVENCIA",
  tributario: "OPENAI_API_KEY_SANEAMENTO_TRIBUTARIO",
  insolvencia: "OPENAI_API_KEY_SANEAMENTO_INSOLVENCIA",
  contratos: "OPENAI_API_KEY_SANEAMENTO_CONTRATOS",
};

/** A área como chave do mapa: sem acento, minúscula, espaços simples. */
export function chaveDaArea(area: string | null | undefined): string {
  return String(area ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s*\|\s*/g, " | ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A variável da área no mapa do saneamento (null: área sem projeto, usa a reserva). */
export function variavelDoSaneamento(area: string | null | undefined): string | null {
  return OPENAI_KEY_SANEAMENTO_ENV[chaveDaArea(area)] ?? null;
}

/** A chave da OpenAI que paga a IA do saneamento de um processo da área; sem ela, a de reserva (processos). */
export function openAIKeyDoSaneamento(area: string | null | undefined): string | null {
  const variavel = variavelDoSaneamento(area);
  return (variavel ? process.env[variavel]?.trim() : null) || openAIKey("processos");
}
