import { resumoDoErro } from "@/lib/vistagem/aviso-erro-robo";
import { horarioDoAviso } from "@/lib/robos/saude";

/**
 * Aviso de erro de qualquer robô (pedido de 15/12/2026): cada fila guarda o erro do seu jeito; aqui eles viram uma
 * mensagem só, por robô e por erro, com os processos. Antes só o agendamento da Vistagem avisava.
 */

export interface ErroDeRobo {
  /** Única por tentativa: a mesma falha não é avisada de novo, e a nova tentativa que falha, sim. */
  chave: string;
  robo: string;
  processo: string | null;
  erro: string;
  em: string | null;
}

const CNJ = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;

/**
 * A fila do VIOS guarda em `pasta` o CNJ, a CI da pasta ou, na abertura, o CPF/CNPJ do cliente: documento de pessoa não
 * vai para o grupo.
 */
export function processoDaFila(pasta: string | null | undefined): string | null {
  const texto = String(pasta ?? "").trim();
  const cnj = texto.match(CNJ)?.[0];
  if (cnj) return cnj;
  const digitos = texto.replace(/\D/g, "");
  if (digitos.length === 20) return `${digitos.slice(0, 7)}-${digitos.slice(7, 9)}.${digitos.slice(9, 13)}.${digitos.slice(13, 14)}.${digitos.slice(14, 16)}.${digitos.slice(16)}`;
  return /^\d{1,7}$/.test(texto) ? `Pasta ${texto}` : null;
}

/**
 * O que o robô anota quando termina sem fazer tudo. As notas de sempre ("Pasta aberta no VIOS", "inclua à mão a parte
 * sem CPF") não são falha.
 */
const FALHA_NO_AVISO =
  /não consegui|não gravei|não deu tempo|sem tempo|não (foi|foram) (criad|ligad|preenchid)|não entr(ou|aram)|teve um erro|não ficou como|ficaram diferentes depois|não cancelei|não identifiquei|nem toda tarefa|e deveria ser|o jurídico pediu/i;

/** Dos avisos de um trabalho concluído, os que contam uma falha. */
export function avisosDeFalha(avisos: unknown): string[] {
  return Array.isArray(avisos) ? avisos.filter((aviso): aviso is string => typeof aviso === "string" && FALHA_NO_AVISO.test(aviso)) : [];
}

const NOMES_NO_AVISO = 3;

/**
 * Na abertura de pasta, as partes que não entraram viram um aviso só, com a pasta: ela foi aberta, e o que falta são as
 * partes. O robô de antes de 17/12/2026 dava um aviso por parte (a 4192527-91 saiu com 18 no grupo).
 */
export function partesQueFaltaram(avisos: string[], ci: string | null): { erro: string | null; daParte: string[]; outros: string[] } {
  const daParte = avisos.filter((aviso) => /^(Sem tempo para incluir|Parte .+ não entrou)/i.test(aviso));
  const nomes = daParte.flatMap((aviso) => {
    const varias = aviso.match(/^Sem tempo para incluir \d+ parte\(s\): (.+)\. Inclua à mão\.$/i)?.[1];
    if (varias) return varias.split("; ");
    const uma = aviso.match(/^Sem tempo para incluir a parte (.+): inclua à mão/i)?.[1] ?? aviso.match(/^Parte (.+?) não entrou/i)?.[1];
    return uma ? [uma] : [];
  });
  const outros = avisos.filter((aviso) => !daParte.includes(aviso));
  if (!nomes.length) return { erro: null, daParte: [], outros: avisos };
  const citados = nomes.slice(0, NOMES_NO_AVISO).join(", ");
  const resto = nomes.length - NOMES_NO_AVISO;
  const quantas = nomes.length === 1 ? "Falta 1 parte" : `Faltam ${nomes.length} partes`;
  return { erro: `${quantas}${ci ? ` na pasta CI ${ci}` : ""}: ${citados}${resto > 0 ? ` e mais ${resto}` : ""}. Inclua no VIOS.`, daParte, outros };
}

/** O erro em linguagem de gente, sem o que muda a cada processo (para o mesmo erro sair numa linha só). */
export function resumoDoErroDoRobo(erro: string | null | undefined): string {
  const texto = String(erro ?? "")
    .replace(new RegExp(`^${CNJ.source}:\\s*`), "")
    .replace(/\s*\.?\s*Diagnóstico guardado em \S+/gi, "")
    .replace(/^⚠️\s*/, "")
    .replace(new RegExp(` para o processo ${CNJ.source}`), "")
    .trim();
  if (/^Graph GET \/shares\//i.test(texto)) {
    if (/\b404\b|itemNotFound/i.test(texto)) return "O link da peça não abre: o arquivo não está mais no SharePoint.";
    if (/\b403\b|accessDenied/i.test(texto)) return "O link da peça não abre: o robô não tem permissão nele.";
    return "O robô não conseguiu abrir o link da peça no SharePoint.";
  }
  if (/invalid_client|AADSTS7000215/i.test(texto)) return "A Microsoft recusou a senha do aplicativo: a integração precisa de uma senha nova.";
  if (/crashed|Target (page|closed)|browser has been closed/i.test(texto)) return "O navegador do robô fechou no meio.";
  if (/is interrupted by another navigation/i.test(texto)) return "O VIOS demorou a entrar e o robô parou antes de gravar.";
  if (/^Não gravou a pasta:/i.test(texto) && /não achou nas listas do VIOS/i.test(texto)) return "A pasta não foi aberta: a capa tem dado que não está nas listas do VIOS.";
  const semProcesso = texto.match(/^(O \S+ do \S+) não mostrou o processo/i);
  if (semProcesso) return `${semProcesso[1]} não achou o processo.`;
  // "Timeout 20000ms exceeded" não diz nada a quem lê; o que o robô estava fazendo vem antes, quando há.
  const tempo = texto.match(/^(.*?):?\s*(?:locator|page)\.\w+: Timeout (\d+)ms exceeded/i);
  if (tempo) return `${tempo[1].trim() ? `${tempo[1].trim()}: a` : "A"} página não respondeu em ${Math.round(Number(tempo[2]) / 1000)} s.`;
  return resumoDoErro(texto);
}

const CAMPOS_DA_CAPA: Record<string, string> = { sistema: "sistema", materias: "matéria", cidade: "cidade", uf: "UF", orgao: "órgão", tipoVara: "vara" };

/** Na abertura de pasta, o que falta acertar na capa: 'cidade "Lapa", matéria "Cível"'. Nos outros erros, null. */
export function oQueAcertarNaCapa(erro: string | null | undefined): string | null {
  const lista = String(erro ?? "").split(/não achou nas listas do VIOS:/i)[1];
  if (!lista) return null;
  const campos = [...lista.matchAll(/(\w+) "([^"]*)"/g)].flatMap(([, campo, valor]) => (CAMPOS_DA_CAPA[campo] ? [`${CAMPOS_DA_CAPA[campo]} "${valor}"`] : []));
  return campos.length ? campos.join(", ") : null;
}

const LIMITE_DE_PROCESSOS = 8;

/** Uma mensagem por rodada. Sem erro, null. */
export function mensagemDosErros(erros: ErroDeRobo[], agora: Date): string | null {
  if (!erros.length) return null;
  const porRobo = new Map<string, Map<string, ErroDeRobo[]>>();
  for (const erro of erros) {
    const doRobo = porRobo.get(erro.robo) ?? new Map<string, ErroDeRobo[]>();
    const resumo = resumoDoErroDoRobo(erro.erro);
    doRobo.set(resumo, [...(doRobo.get(resumo) ?? []), erro]);
    porRobo.set(erro.robo, doRobo);
  }
  const blocos = [...porRobo].map(([robo, porErro]) => {
    const linhas = [...porErro].flatMap(([resumo, itens]) => {
      const processos = [...new Set(itens.flatMap((item) => (item.processo ? [[item.processo, oQueAcertarNaCapa(item.erro)].filter(Boolean).join(": ")] : [])))];
      const ultimo = itens.map((item) => item.em).filter((em): em is string => Boolean(em)).sort().at(-1);
      const vezes = itens.length > 1 ? `, ${itens.length} vezes` : "";
      return [
        `${resumo}${ultimo ? ` (${horarioDoAviso(ultimo, agora)}${vezes})` : ""}`,
        ...processos.slice(0, LIMITE_DE_PROCESSOS).map((processo) => `• ${processo}`),
        ...(processos.length > LIMITE_DE_PROCESSOS ? [`• … e mais ${processos.length - LIMITE_DE_PROCESSOS}`] : []),
      ];
    });
    return [`*${robo}*`, ...linhas].join("\n");
  });
  return ["⚠️ *Erro de robô*", ...blocos].join("\n\n");
}
