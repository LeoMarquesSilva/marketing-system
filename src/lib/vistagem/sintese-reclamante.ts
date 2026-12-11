import { ehDoCliente, nomeProprio, parteContraria, partesDoVios } from "@/lib/audiencias/partes";

/**
 * Síntese do processo e reclamante na tabela de publicações (pedido de 11/12/2026: "temos essa informação na tabela de
 * publicações?"). A síntese é a "Observações (síntese do processo)" do VIOS, que o SIOE copia em
 * `processos_completo.observacoes`, pela pasta (CI). O reclamante vale só na Justiça do Trabalho.
 *
 * Reclamante, na ordem:
 * 1. VIOS (cópia do SAMA, `vios_tarefas`): a parte marcada "Reclamante:", em qualquer polo;
 * 2. VIOS sem essa marca: o polo em que o cliente não está (a mesma regra da parte contrária da Pauta);
 * 3. sem o processo no VIOS, o DJEN (partes com o polo A/P), com a mesma regra. No recurso o DJEN põe o recorrente no
 *    polo ativo, e ele pode ser o cliente: por isso o polo do cliente fica de fora.
 */

/** Tamanho máximo gravado no reclamante (o mesmo da parte contrária da Pauta). */
export const LIMITE_RECLAMANTE = 300;

/** Justiça do Trabalho pelo tribunal ou pelo CNJ (segmento J = 5, que pega também o TST). */
export function ehTrabalhista(justica: string | null | undefined, processoDigitos: string | null | undefined): boolean {
  if (justica === "trabalhista") return true;
  const digitos = (processoDigitos ?? "").replace(/\D/g, "");
  return digitos.length === 20 && digitos[13] === "5";
}

export interface PartesNoVios {
  ativas: string | readonly string[] | null;
  passivas: string | readonly string[] | null;
  cliente: string | null;
}

export interface ParteDoDjen {
  nome?: string | null;
  polo?: string | null;
}

function juntar(nomes: string[]): string | null {
  const unicos = [...new Set(nomes.map((nome) => nomeProprio(nome)).filter(Boolean))];
  return unicos.length ? unicos.join(", ").slice(0, LIMITE_RECLAMANTE) : null;
}

/** Pelo VIOS: a parte marcada "Reclamante"; sem a marca, o polo em que o cliente não está. */
export function reclamanteDoVios(vios: PartesNoVios, cliente: string | null | undefined): string | null {
  const partes = [...partesDoVios(vios.ativas), ...partesDoVios(vios.passivas)];
  const marcados = partes.filter((parte) => /^reclamantes?$/i.test(parte.papel.trim()));
  if (marcados.length) return juntar(marcados.map((parte) => parte.nome));
  return parteContraria(vios.ativas, vios.passivas, vios.cliente ?? cliente ?? null);
}

/**
 * Empresa, banco ou órgão. No DJEN o polo ativo da execução traz também terceiros (banco, arrematante, outra vara,
 * União): havendo pessoa física no polo, fica só ela.
 */
const EMPRESA_OU_ORGAO =
  /\b(LTDA|S\s?[./]\s?A|EIRELI|ME|EPP|BANCO|VARA|JUIZO|FUNDO|UNIAO|MINISTERIO|RECEITA|AGENCIA|FAZENDA|MUNICIPIO|ESTADO|INSS|CAIXA|SECURITIZADORA|PARTICIPACOES|ADMINISTRACAO|COMERCIO|INDUSTRIA|SERVICOS|EMPREENDIMENTOS|EXPRESS|MASTERCARD|CNSEG)\b/;

const semAcento = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

/**
 * Pelo DJEN: o polo em que o cliente não está (sem achar o cliente, o ativo), sem o próprio cliente e, havendo pessoa
 * física, só ela.
 */
export function reclamanteDoDjen(partes: readonly ParteDoDjen[] | null | undefined, cliente: string | null | undefined): string | null {
  const doPolo = (polo: "A" | "P") =>
    (partes ?? [])
      .filter((parte) => (parte.polo ?? "").trim().toUpperCase() === polo)
      .map((parte) => (parte.nome ?? "").trim())
      .filter(Boolean);
  const ativo = doPolo("A");
  const passivo = doPolo("P");
  const doCliente = (nome: string) => ehDoCliente(nome, cliente);
  const polo = passivo.some(doCliente) ? ativo : ativo.some(doCliente) ? passivo : ativo;
  const semCliente = polo.filter((nome) => !doCliente(nome));
  const pessoas = semCliente.filter((nome) => !EMPRESA_OU_ORGAO.test(semAcento(nome)));
  return juntar(pessoas.length ? pessoas : semCliente);
}

/** O reclamante da publicação: VIOS primeiro, depois o DJEN; fora da Justiça do Trabalho, nenhum. */
export function reclamanteDaPublicacao(entrada: {
  trabalhista: boolean;
  vios: PartesNoVios | null;
  djenPartes: readonly ParteDoDjen[] | null | undefined;
  cliente: string | null | undefined;
}): string | null {
  if (!entrada.trabalhista) return null;
  return (entrada.vios ? reclamanteDoVios(entrada.vios, entrada.cliente) : null) ?? reclamanteDoDjen(entrada.djenPartes, entrada.cliente);
}

/** A síntese como está no VIOS, sem espaços nas pontas; vazia vira nula. */
export function sinteseLimpa(observacoes: string | null | undefined): string | null {
  return observacoes?.trim() || null;
}
