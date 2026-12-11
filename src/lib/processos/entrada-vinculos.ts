import { cnjsDosOutrosNumeros, type TipoVinculo } from "./vinculos";

/**
 * Vínculos na entrada de cliente: recursos, incidentes (habilitação e impugnação de crédito numa RJ, embargos, tutela
 * cautelar), cumprimentos de sentença e ações dependentes chegam numa lista solta. A sugestão sai da classe do
 * processo e dos números de outros processos que a IA leu nos autos ("Outros números"); a pessoa confirma na
 * conferência da linha, e o robô liga a pasta nova à do principal no VIOS. Sem banco.
 */

/** O tipo do vínculo pela classe do processo; null quando a classe é de processo principal (ação, execução, RJ). */
export function tipoDoVinculoPelaClasse(classe: string | null | undefined): TipoVinculo | null {
  const texto = (classe ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (!texto) return null;
  if (/cumprimento (provisorio )?de sentenca|liquidacao (de sentenca|por arbitramento|pelo procedimento comum)/.test(texto)) return "cumprimento";
  if (/\b(agravo|apelacao|recurso|embargos infringentes|embargos de divergencia|reclamacao|remessa necessaria)\b/.test(texto)) return "recurso";
  if (/habilitacao de credito|impugnacao de credito|impugnacao (a|ao) (relacao|quadro)|divergencia de credito|incidente|embargos a execucao|embargos de terceiro|excecao de|desconsideracao da personalidade|tutela (cautelar|antecipada) (em carater )?antecedente|tutela cautelar|producao antecipada de prova|exibicao de documento|restauracao de autos/.test(texto)) {
    return "incidente";
  }
  return null;
}

/** O tipo do vínculo no VIOS (subtipo da pasta vinculada); null quando o VIOS não tem um equivalente (conexa, RJ). */
export type TipoNoVios = "APENSO" | "INCIDENTE" | "RECURSO";

export function tipoNoVios(tipo: TipoVinculo): TipoNoVios | null {
  if (tipo === "recurso") return "RECURSO";
  if (tipo === "incidente" || tipo === "cumprimento") return "INCIDENTE";
  if (tipo === "apenso") return "APENSO";
  return null;
}

/**
 * O "Tipo de vínculo" do VIOS (subtipo, pelo nome da lista do VIOS lida em 11/12/2026) pela classe do processo
 * vinculado. Sem um que bata, o genérico do tipo: o robô escolhe "INCIDENTE", "RECURSO" ou "Apenso" na tela.
 */
const SUBTIPOS: { tipo: TipoNoVios; nome: string; classe: RegExp }[] = [
  { tipo: "INCIDENTE", nome: "Habilitação de Crédito", classe: /habilitacao de credito/ },
  { tipo: "INCIDENTE", nome: "Impugnação de Crédito", classe: /impugnacao (de credito|a(o)? (relacao|quadro))|divergencia de credito/ },
  { tipo: "INCIDENTE", nome: "Cumprimento Provisório de Sentença", classe: /cumprimento provisorio/ },
  { tipo: "INCIDENTE", nome: "Cumprimento de sentença", classe: /cumprimento de sentenca/ },
  { tipo: "INCIDENTE", nome: "LIQUIDACAO DE SENTENCA", classe: /liquidacao/ },
  { tipo: "INCIDENTE", nome: "Tutela Cautelar Antecedente", classe: /tutela (cautelar|antecipada)/ },
  { tipo: "INCIDENTE", nome: "Desconsideração da Personalidade Jurídica", classe: /desconsideracao/ },
  { tipo: "INCIDENTE", nome: "Embargos à Execução", classe: /embargos a execucao/ },
  { tipo: "INCIDENTE", nome: "Embargos de Terceiro", classe: /embargos de terceiro/ },
  { tipo: "INCIDENTE", nome: "Exibição de documento ou coisa", classe: /exibicao de documento/ },
  { tipo: "INCIDENTE", nome: "Petição Cível", classe: /peticao civel/ },
  { tipo: "RECURSO", nome: "Agravo em Recurso Especial", classe: /agravo em recurso especial/ },
  { tipo: "RECURSO", nome: "Agravo em Recurso Extraordinário", classe: /agravo em recurso extraordinario/ },
  { tipo: "RECURSO", nome: "Agravo Interno", classe: /agravo interno/ },
  { tipo: "RECURSO", nome: "Agravo de Instrumento", classe: /agravo de instrumento/ },
  { tipo: "RECURSO", nome: "Apelação", classe: /apelacao/ },
  { tipo: "RECURSO", nome: "Recurso especial", classe: /recurso especial/ },
  { tipo: "RECURSO", nome: "Recurso extraordinário", classe: /recurso extraordinario/ },
  { tipo: "RECURSO", nome: "Embargos de declaração", classe: /embargos de declaracao/ },
  { tipo: "RECURSO", nome: "Reclamação", classe: /reclamacao/ },
];

const GENERICO: Record<TipoNoVios, string> = { APENSO: "Apenso", INCIDENTE: "INCIDENTE", RECURSO: "RECURSO" };

export function subtipoNoVios(tipo: TipoNoVios, classe: string | null | undefined): string {
  const texto = (classe ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return SUBTIPOS.find((item) => item.tipo === tipo && item.classe.test(texto))?.nome ?? GENERICO[tipo];
}

/** O ano do CNJ (0000000-00.AAAA…), para saber qual de dois processos ligados veio antes. */
function anoDoCnj(digitos: string): number {
  return Number(digitos.slice(9, 13)) || 0;
}

export interface LinhaParaVinculo {
  /** CNJ só com dígitos. */
  cnj: string;
  linha: number;
  classe: string | null;
}

export interface VinculoSugerido {
  /** CNJ do principal, só dígitos. */
  principal: string;
  /** Linha da entrada do principal, quando ele está na mesma lista. */
  linhaDoPrincipal: number | null;
  tipo: TipoVinculo;
  motivo: string;
}

/**
 * O principal e o tipo sugeridos para uma linha da entrada, ou null quando a linha parece ser ela mesma o principal.
 * - Classe de recurso, incidente ou cumprimento: o principal é o outro processo lido nos autos (de preferência um da
 *   mesma entrada com classe de ação principal).
 * - Classe de ação principal ligada a outro processo da mesma entrada, também principal: o mais antigo é o principal e
 *   o mais novo fica como "apenso ou dependente".
 * Os números fora da entrada só valem para as classes derivadas (o resto é contexto demais para adivinhar).
 */
export function sugerirVinculo(linha: LinhaParaVinculo, outrosNumeros: unknown[], entrada: ReadonlyMap<string, LinhaParaVinculo>): VinculoSugerido | null {
  // A IA grava a lista como texto, um número por linha: cada linha é lida à parte (juntas, viram um número só).
  const itens = outrosNumeros.flat().flatMap((valor) => (typeof valor === "string" ? valor.split(/[\n;,]+/) : [valor]));
  const outros = [...new Set(itens.flatMap((valor) => cnjsDosOutrosNumeros([valor])))].filter((cnj) => cnj !== linha.cnj);
  if (!outros.length) return null;
  const tipoDaClasse = tipoDoVinculoPelaClasse(linha.classe);
  if (tipoDaClasse) {
    const naEntrada = outros.map((cnj) => entrada.get(cnj)).filter((outra): outra is LinhaParaVinculo => Boolean(outra));
    const principal = naEntrada.find((outra) => !tipoDoVinculoPelaClasse(outra.classe)) ?? naEntrada[0] ?? null;
    // Fora da entrada: o do mesmo tribunal (J.TR do CNJ) e, entre eles, o primeiro citado.
    const mesmoTribunal = outros.find((outro) => outro.slice(13, 16) === linha.cnj.slice(13, 16));
    const cnj = principal?.cnj ?? mesmoTribunal ?? outros[0];
    return {
      principal: cnj,
      linhaDoPrincipal: principal?.linha ?? null,
      tipo: tipoDaClasse,
      motivo: `A classe (${linha.classe}) é de ${tipoDaClasse === "recurso" ? "recurso" : tipoDaClasse === "cumprimento" ? "cumprimento de sentença" : "incidente"}, e os autos citam ${principal ? `o processo da linha ${principal.linha}` : "este processo"}.`,
    };
  }
  for (const cnj of outros) {
    const outra = entrada.get(cnj);
    if (!outra || tipoDoVinculoPelaClasse(outra.classe)) continue;
    if (anoDoCnj(cnj) < anoDoCnj(linha.cnj)) {
      return {
        principal: cnj,
        linhaDoPrincipal: outra.linha,
        tipo: "apenso",
        motivo: `Os autos citam o processo da linha ${outra.linha}, mais antigo: este parece dependente dele (distribuído por dependência ou conexo).`,
      };
    }
  }
  return null;
}
