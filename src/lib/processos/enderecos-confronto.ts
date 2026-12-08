import type { Citacao } from "./rec-credito";
import { marcasDoEndereco, mesmoEndereco } from "./sugestoes";
import type { OrigemDado, Parte } from "./types";

/**
 * Confronto dos endereços dos devedores (item 6): junta o cadastro (VIOS, autos lidos pela IA e manual), as tentativas
 * de citação e as sugestões da IA ainda sem decisão. O mesmo lugar escrito de jeitos diferentes vira uma linha só, com
 * todas as fontes; endereços que se parecem sem ser o mesmo (mesmo CEP com outra rua ou número, mesma rua com outro
 * número) ficam marcados como divergentes. Sem servidor, para a ficha, a carteira e os testes.
 */

export type FonteDoEndereco = "vios" | "manual" | "ia" | "citacao_positiva" | "citacao_negativa" | "citacao_pendente" | "sugestao";

export const ROTULO_DA_FONTE: Record<FonteDoEndereco, string> = {
  vios: "VIOS",
  manual: "Manual",
  ia: "Autos (IA aprovada)",
  citacao_positiva: "Citação positiva",
  citacao_negativa: "Citação negativa",
  citacao_pendente: "Citação aguardando",
  sugestao: "Sugestão da IA",
};

export interface EnderecoDaFonte {
  endereco: string;
  cidade: string | null;
  uf: string | null;
  cep: string | null;
  fonte: FonteDoEndereco;
  /** De quem é (o devedor); a citação não diz de quem é. */
  quem: string | null;
  /** Data da tentativa de citação. */
  data?: string | null;
  /** A sugestão da IA, para aprovar daqui. */
  sugestaoId?: string;
  documentoId?: string | null;
  pagina?: number | null;
  /** O processo da citação (no match entre processos do mesmo devedor). */
  processo?: { id: string; cnj: string | null; ci: string | null };
}

export interface LinhaDoConfronto {
  chave: string;
  endereco: string;
  cidade: string | null;
  uf: string | null;
  cep: string | null;
  fontes: EnderecoDaFonte[];
  quem: string[];
  /** Está no cadastro da pessoa (VIOS, autos ou manual). */
  noCadastro: boolean;
  tentativas: number;
  /** Só existe como sugestão da IA pendente. */
  soSugestao: boolean;
  /** Motivos de divergência com outras linhas (ou dentro da própria). */
  divergencias: string[];
  /** Avisos que não são divergência (citação negativa num endereço ainda no cadastro…). */
  alertas: string[];
}

export interface ResumoDoConfronto {
  enderecos: number;
  divergentes: number;
  negativosNoCadastro: number;
  pendentes: number;
  semTentativa: number;
}

export const SEM_CONFRONTO: ResumoDoConfronto = { enderecos: 0, divergentes: 0, negativosNoCadastro: 0, pendentes: 0, semTentativa: 0 };

const NO_CADASTRO = new Set<FonteDoEndereco>(["vios", "manual", "ia"]);
const DE_CITACAO = new Set<FonteDoEndereco>(["citacao_positiva", "citacao_negativa", "citacao_pendente"]);

const soDigitos = (cep: string | null) => (cep ?? "").replace(/\D/g, "") || null;
const completude = (item: EnderecoDaFonte) => (item.cep ? 4 : 0) + (item.uf ? 2 : 0) + (item.cidade ? 1 : 0);

/* --------------------------------------------------------- fontes */

const FONTE_DA_ORIGEM: Record<OrigemDado, FonteDoEndereco> = { vios: "vios", manual: "manual", ia: "ia" };

/** Os endereços do cadastro dos devedores (quem está marcado; sem marca, as partes do polo passivo). */
export function enderecosDosDevedores(partes: Pick<Parte, "papel" | "polo" | "devedor" | "nome" | "enderecos">[]): EnderecoDaFonte[] {
  const marcados = partes.filter((parte) => parte.devedor);
  const devedores = marcados.length ? marcados : partes.filter((parte) => parte.papel === "parte" && parte.polo === "passivo");
  return devedores.flatMap((parte) =>
    parte.enderecos.map((item) => ({ endereco: item.endereco, cidade: item.cidade, uf: item.uf, cep: item.cep, fonte: FONTE_DA_ORIGEM[item.origem ?? "manual"] ?? "manual", quem: parte.nome }))
  );
}

/** As tentativas de citação que têm endereço (a citação por edital, sem endereço, fica de fora). */
export function enderecosDasCitacoes(citacoes: Pick<Citacao, "endereco" | "resultado" | "tentativaEm">[], processo?: EnderecoDaFonte["processo"]): EnderecoDaFonte[] {
  return citacoes.flatMap((citacao) =>
    citacao.endereco?.trim()
      ? [{ endereco: citacao.endereco.trim(), cidade: null, uf: null, cep: null, fonte: `citacao_${citacao.resultado}` as FonteDoEndereco, quem: null, data: citacao.tentativaEm, processo }]
      : []
  );
}

/* --------------------------------------------------------- confronto */

function mesmaRuaOutroNumero(a: string, b: string): boolean {
  const [ma, mb] = [marcasDoEndereco(a), marcasDoEndereco(b)];
  const emComum = [...ma.palavras].filter((palavra) => mb.palavras.has(palavra)).length;
  if (emComum < 2 || !ma.numeros.size || !mb.numeros.size) return false;
  return ![...ma.numeros].some((numero) => mb.numeros.has(numero));
}

const chaveDaLinha = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

/**
 * O mesmo lugar: a regra das sugestões (duas palavras do logradouro e o número) ou, para rua de nome curto ("Av. das
 * Flores, 1.234" e "AV DAS FLORES 1234"), uma palavra e o mesmo número, desde que os CEPs não se contradigam.
 */
function mesmoLugar(a: EnderecoDaFonte, b: EnderecoDaFonte): boolean {
  if (mesmoEndereco(a, b)) return true;
  const [cepA, cepB] = [soDigitos(a.cep), soDigitos(b.cep)];
  if (cepA && cepB && cepA !== cepB) return false;
  const [ma, mb] = [marcasDoEndereco(a.endereco), marcasDoEndereco(b.endereco)];
  const palavras = [...ma.palavras].filter((palavra) => mb.palavras.has(palavra)).length;
  return palavras >= 1 && [...ma.numeros].some((numero) => mb.numeros.has(numero));
}

/** Junta as fontes em linhas (o mesmo lugar numa linha só) e marca divergências e alertas. */
export function confrontarEnderecos(fontes: EnderecoDaFonte[]): LinhaDoConfronto[] {
  const grupos: EnderecoDaFonte[][] = [];
  for (const fonte of fontes) {
    if (fonte.endereco.trim().length < 5) continue;
    const grupo = grupos.find((lista) => lista.some((item) => mesmoLugar(item, fonte)));
    if (grupo) grupo.push(fonte);
    else grupos.push([fonte]);
  }
  const linhas: LinhaDoConfronto[] = grupos.map((grupo) => {
    // A grafia que representa a linha: a do cadastro, a mais completa e, no empate, a mais longa.
    const principal = [...grupo].sort(
      (a, b) => Number(NO_CADASTRO.has(b.fonte)) - Number(NO_CADASTRO.has(a.fonte)) || completude(b) - completude(a) || b.endereco.length - a.endereco.length
    )[0];
    const ceps = [...new Set(grupo.map((item) => soDigitos(item.cep)).filter((cep): cep is string => Boolean(cep)))];
    const noCadastro = grupo.some((item) => NO_CADASTRO.has(item.fonte));
    const tentativas = grupo.filter((item) => DE_CITACAO.has(item.fonte)).length;
    const negativa = grupo.some((item) => item.fonte === "citacao_negativa");
    const positiva = grupo.some((item) => item.fonte === "citacao_positiva");
    const alertas: string[] = [];
    if (negativa && noCadastro && !positiva) alertas.push("Citação negativa neste endereço, que continua no cadastro.");
    if (positiva) alertas.push("Já houve citação positiva neste endereço.");
    else if (noCadastro && !tentativas) alertas.push("Ainda sem tentativa de citação.");
    return {
      chave: chaveDaLinha(principal.endereco),
      endereco: principal.endereco,
      cidade: principal.cidade ?? grupo.find((item) => item.cidade)?.cidade ?? null,
      uf: principal.uf ?? grupo.find((item) => item.uf)?.uf ?? null,
      cep: principal.cep ?? grupo.find((item) => item.cep)?.cep ?? null,
      fontes: grupo,
      quem: [...new Set(grupo.map((item) => item.quem).filter((nome): nome is string => Boolean(nome)))],
      noCadastro,
      tentativas,
      soSugestao: grupo.every((item) => item.fonte === "sugestao"),
      divergencias: ceps.length > 1 ? ["O mesmo endereço aparece com CEPs diferentes."] : [],
      alertas,
    };
  });
  // Entre linhas: o mesmo CEP com rua ou número diferente; a mesma rua com outro número.
  for (let i = 0; i < linhas.length; i += 1) {
    for (let j = i + 1; j < linhas.length; j += 1) {
      const [a, b] = [linhas[i], linhas[j]];
      const cepA = soDigitos(a.cep);
      let motivo: string | null = null;
      if (cepA && cepA === soDigitos(b.cep)) motivo = "mesmo CEP, rua ou número diferente";
      else if (mesmaRuaOutroNumero(a.endereco, b.endereco)) motivo = "mesma rua, número diferente";
      if (!motivo) continue;
      a.divergencias.push(`Diverge de "${b.endereco}" (${motivo}).`);
      b.divergencias.push(`Diverge de "${a.endereco}" (${motivo}).`);
    }
  }
  // Onde já houve citação positiva primeiro; depois divergentes, os do cadastro, os só de citação e as sugestões.
  const peso = (linha: LinhaDoConfronto) =>
    linha.fontes.some((item) => item.fonte === "citacao_positiva") ? 0 : linha.divergencias.length ? 1 : linha.noCadastro ? 2 : linha.soSugestao ? 4 : 3;
  return linhas.sort((a, b) => peso(a) - peso(b) || a.endereco.localeCompare(b.endereco, "pt-BR"));
}

export function resumoDoConfronto(linhas: LinhaDoConfronto[]): ResumoDoConfronto {
  return {
    enderecos: linhas.length,
    divergentes: linhas.filter((linha) => linha.divergencias.length).length,
    negativosNoCadastro: linhas.filter((linha) => linha.alertas.some((alerta) => alerta.startsWith("Citação negativa"))).length,
    pendentes: linhas.reduce((total, linha) => total + linha.fontes.filter((item) => item.fonte === "sugestao").length, 0),
    semTentativa: linhas.filter((linha) => linha.noCadastro && !linha.tentativas).length,
  };
}

/** O processo pede conferência dos endereços: divergência, citação negativa ainda no cadastro ou sugestão pendente. */
export function pedeConferencia(resumo: ResumoDoConfronto): boolean {
  return resumo.divergentes > 0 || resumo.negativosNoCadastro > 0 || resumo.pendentes > 0;
}
