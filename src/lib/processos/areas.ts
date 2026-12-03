/**
 * Perfil de saneamento de cada área do VIOS. Rec. Crédito e Trabalhista têm roteiro próprio, feito com as equipes;
 * Cível, Tributário, Contratos e Insolvência seguem a praxe de mercado do contencioso (CPC 25 para risco e
 * provisão, mais os campos típicos de cada área); qualquer outra área cai no contencioso geral.
 */

export type PerfilArea = "rec_credito" | "trabalhista" | "civel" | "tributario" | "contratos" | "insolvencia" | "contencioso";

/** Perfis sem roteiro feito com a equipe: usam a leitura e o saneamento do contencioso. */
export const PERFIS_CONTENCIOSO: readonly PerfilArea[] = ["civel", "tributario", "contratos", "insolvencia", "contencioso"];

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Área vazia fica com a Rec. Crédito: era o padrão antes dos perfis, e os processos sem área no cadastro vieram
 * todos da carga da Rec. Crédito.
 */
export function perfilDaArea(area: unknown): PerfilArea {
  if (typeof area !== "string" || !area.trim()) return "rec_credito";
  const texto = semAcento(area);
  if (/trabalhist/.test(texto)) return "trabalhista";
  if (/recuperacao de credito|rec\.? credito|cobranca/.test(texto)) return "rec_credito";
  if (/insolven|falenc|recuperacao judicial|recuperacao extrajudicial|reestrutura/.test(texto)) return "insolvencia";
  if (/tribut|fiscal/.test(texto)) return "tributario";
  if (/contrat/.test(texto)) return "contratos";
  if (/civel|civil|consumidor/.test(texto)) return "civel";
  return "contencioso";
}

export function ehContencioso(area: unknown): boolean {
  return PERFIS_CONTENCIOSO.includes(perfilDaArea(area));
}

export const ROTULO_DO_PERFIL: Record<PerfilArea, string> = {
  rec_credito: "Recuperação de Crédito",
  trabalhista: "Trabalhista",
  civel: "Cível",
  tributario: "Tributário",
  contratos: "Contratos",
  insolvencia: "Insolvência",
  contencioso: "Contencioso",
};

/** Grupos de uma variável de ambiente (separados por vírgula ou ponto e vírgula). */
export function gruposDaLista(valor: string | undefined): string[] {
  return (valor ?? "").split(/[;,]/).map((grupo) => grupo.trim()).filter(Boolean);
}

/**
 * Grupo de cliente cujas sugestões da IA entram no cadastro sem conferência (saneamento em massa de uma carteira):
 * PROCESSOS_GRUPOS_ACEITE_IA. Compara sem acento nem caixa.
 */
export function grupoComAceiteAutomatico(grupo: unknown, env: Record<string, string | undefined> = process.env): boolean {
  if (typeof grupo !== "string" || !grupo.trim()) return false;
  return gruposDaLista(env.PROCESSOS_GRUPOS_ACEITE_IA).some((item) => semAcento(item) === semAcento(grupo.trim()));
}
