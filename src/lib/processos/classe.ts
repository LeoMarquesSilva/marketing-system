/**
 * A classe processual na entrada de cliente: a que não informa nada (erro do tribunal, recurso) e a que só diz o rito.
 * Sem dependências, para a tela também usar.
 */

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * A classe diz algo sobre a ação? Não diz a classe vazia, a de erro do tribunal ("Código de movimento inválido na
 * origem") nem a de recurso (Apelação, Recurso Especial, Agravo, Embargos de Declaração), que vem da tramitação no
 * segundo grau e esconde a ação de origem. Uma classe informativa (da capa de primeiro grau ou lida nos autos) troca
 * uma que não é.
 */
export function classeInformativa(classe: string | null | undefined): boolean {
  const texto = semAcento(classe ?? "").trim();
  if (!texto) return false;
  if (/invalid|codigo de movimento|nao informad|desconhecid/.test(texto)) return false;
  return !/^(apelacao|recurso|agravo|embargos de declaracao|embargos infringentes|remessa necessaria|reexame necessario|conflito de competencia)/.test(texto);
}

/**
 * A classe que só diz o rito (Procedimento Comum Cível, Juizado Especial, Petição Cível) e não o tipo de ação: o
 * VIOS espera a ação pelo pedido (Indenizatória, Cobrança, Declaratória…), que vem da inicial, não da classe.
 */
export function classeEhRito(classe: string | null | undefined): boolean {
  const texto = semAcento(classe ?? "").trim();
  return /^(procedimento (comum|ordinario|sumario|sumarissimo|do juizado|especial)|peticao( civel)?$|acao ordinaria$|processo (civel|comum))/.test(texto);
}

/** A classe que pode valer como ação do VIOS quando o cadastro ainda não tem a ação: informativa e não um rito. */
export function acaoDaClasse(classe: string | null | undefined): string | null {
  return classe && classeInformativa(classe) && !classeEhRito(classe) ? classe : null;
}
