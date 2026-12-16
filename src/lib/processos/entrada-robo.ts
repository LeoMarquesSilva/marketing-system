import { andamentoNoRobo, type LinhaDoRobo } from "@/lib/pastas/pedido";
import type { RoboDoPedido, TarefaCriada } from "@/lib/pastas/tipos";
import {
  CAMPOS_DA_CAPA,
  capaParaOVios,
  foraDasListasDoVios,
  problemasParaOVios,
  resumoDaCapa,
  type CampoDaCapa,
  type ChaveDaCapa,
  type DefinicaoDoCampo,
} from "@/lib/vistagem/capa-abertura";
import { podeTerGravadoNoVios } from "@/lib/vistagem/fila-vios";
import { chaveNome } from "./pessoas";

/**
 * A linha da Entrada de clientes no robô (pedido de 16/12/2026): "Conferir e mandar ao robô" abre a pasta no VIOS e
 * agenda os prazos direto pela fila, sem pedido na Central de Solicitações. Funções puras (o banco e a fila ficam em
 * entrada-robo-server.ts).
 */

/** O envio da linha (coluna `envio` de proc_entrada_itens). */
export interface EnvioDaLinha {
  /** "pendente" só existe nos envios de antes de 16/12/2026, que passavam pela Central. */
  situacao: "fila" | "pendente" | "erro" | "feito";
  /** O pedido na Central, nos envios de antes de 16/12/2026. */
  pedidoId?: string | null;
  /** A chave do grupo na fila do robô: acha o envio se a gravação dos ids falhar. */
  grupo?: string | null;
  enviadoEm?: string;
  porNome?: string | null;
  pastaCi?: string | null;
  linkVios?: string | null;
  prazos?: string[];
  erro?: string | null;
  robo?: RoboDoPedido | null;
  /** Os campos da capa que a pessoa preencheu: voltam preenchidos se a linha precisar ir de novo. */
  capa?: Partial<Record<ChaveDaCapa, string>>;
  /** A abertura foi para a fila e os prazos não: a linha volta com erro para mandar só eles, na pasta aberta. */
  prazosForaDaFila?: boolean;
  /** A síntese do processo (resumo da leitura dos autos) pedida ao robô para a pasta nova. */
  sinteseId?: string | null;
}

/** O que a tela manda no campo opcional da capa que a pessoa decidiu deixar vazio. */
export const SEM_VALOR_NA_CAPA = "—";

/** As listas do cadastro do VIOS que a tela da conferência recebe. */
export interface ListasDaConferencia {
  materias: string[];
  sistemas: string[];
  etiquetas: string[];
  tiposVara: string[];
  varas: string[];
}

/** De onde a pessoa escolhe o campo da capa; null no campo de texto livre. */
export function opcoesDoCampo(chave: ChaveDaCapa, listas: ListasDaConferencia): readonly string[] | null {
  const definicao: DefinicaoDoCampo = CAMPOS_DA_CAPA[chave];
  const opcoes =
    definicao.opcoes ??
    { materias: listas.materias, sistema: listas.sistemas, etiqueta: listas.etiquetas, tipoVara: listas.tiposVara, vara: listas.varas }[chave as string] ??
    null;
  return opcoes?.length ? opcoes : null;
}

/**
 * O que, no valor do campo, não está na lista do VIOS (o robô não acharia). A etiqueta e a vara não são conferidas: a
 * nossa lista de etiquetas só tem as já usadas, e a vara o robô acha pelo número.
 */
export function foraDaListaDoCampo(chave: ChaveDaCapa, valor: string | null | undefined, listas: ListasDaConferencia): string[] {
  const definicao: DefinicaoDoCampo = CAMPOS_DA_CAPA[chave];
  const opcoes = opcoesDoCampo(chave, listas);
  if (!opcoes || definicao.aceitaForaDaLista || chave === "vara" || !valor?.trim() || valor === SEM_VALOR_NA_CAPA) return [];
  const naLista = new Set(opcoes.map(chaveNome));
  return (definicao.multiplo ? valor.split(";") : [valor]).map((item) => item.trim()).filter((item) => item && !naLista.has(chaveNome(item)));
}

/** Quanto esperar pelos ids do robô num envio marcado "na fila" antes de dizer que ele não chegou lá. */
export const ESPERA_DO_ENVIO_MS = 10 * 60_000;

export const temLinhaNaFila = (envio: EnvioDaLinha) => Boolean(envio.robo?.aberturaId || envio.robo?.tarefasIds?.length);

/** Marcado "na fila" há um tempo e sem nenhuma linha do robô: a resposta se perdeu no meio do envio. */
export function envioPerdido(envio: EnvioDaLinha, agora: number): boolean {
  return envio.situacao === "fila" && !temLinhaNaFila(envio) && agora - Date.parse(envio.enviadoEm ?? "1970-01-01") > ESPERA_DO_ENVIO_MS;
}

/** O robô parou no meio e pode já ter gravado no VIOS: mandar de novo sem conferir abriria a pasta em dobro. */
export function podeTerGravado(envio: EnvioDaLinha | null): boolean {
  return envio?.situacao === "erro" && podeTerGravadoNoVios((envio.robo?.erro ?? "").replace(/^(Abertura da pasta|Tarefas):\s*/, ""));
}

/**
 * Por que a linha não pode ir (de novo) ao robô; null quando pode. O que o robô pode ter gravado antes de parar só vai
 * de novo pela conferência da linha, com a pessoa dizendo que conferiu no VIOS (`conferidoNoVios`).
 */
export function impedimentoDoEnvio(envio: EnvioDaLinha | null, opcoes: { conferidoNoVios: boolean }): string | null {
  if (!envio) return null;
  if (envio.situacao === "feito") return `Esta linha já foi feita pelo robô${envio.pastaCi ? ` (pasta CI ${envio.pastaCi})` : ""}.`;
  if (envio.situacao === "fila") return "Esta linha já está na fila do robô.";
  if (!opcoes.conferidoNoVios && podeTerGravado(envio)) {
    return "O robô parou no meio e pode ter gravado: confira o processo no VIOS e mande pela conferência da linha.";
  }
  return null;
}

/**
 * O envio de cada prazo da linha. O que o robô já criou no VIOS (tem CI) fica feito mesmo se outro falhou: o reenvio
 * leva só o que faltou. A chave da tarefa na fila é `<linha>:<n>`, na ordem de `prazos`.
 */
export function enviosDosPrazos(envio: EnvioDaLinha): { prazoId: string; envio: Record<string, unknown> }[] {
  const tarefas = envio.robo?.tarefas ?? null;
  return (envio.prazos ?? []).map((prazoId, indice) => {
    const tarefa = tarefas?.find((criada) => criada.chave?.endsWith(`:${indice + 1}`)) ?? null;
    const criada = envio.situacao === "erro" && Boolean(tarefa?.ci);
    return {
      prazoId,
      envio: {
        situacao: criada ? "feito" : envio.situacao,
        pastaCi: envio.pastaCi ?? null,
        erro: criada ? null : (envio.erro ?? null),
        tarefas: tarefa ? [tarefa] : tarefas,
      },
    };
  });
}

/**
 * O envio que ficou sem os ids do robô, achado na fila pela chave do grupo. Com prazos na linha e só a abertura na fila,
 * o envio parou entre uma e outra: os prazos ficaram de fora e a linha volta com erro quando a pasta abrir.
 */
export function envioAchadoNaFila(envio: EnvioDaLinha, linhas: { id: string; operacao: string }[]): EnvioDaLinha {
  const aberturaId = linhas.find((linha) => linha.operacao === "abrir_pasta")?.id ?? null;
  const tarefasIds = linhas.filter((linha) => linha.operacao !== "abrir_pasta").map((linha) => linha.id);
  return {
    ...envio,
    robo: { ...(envio.robo ?? { situacao: "fila" }), aberturaId, tarefasIds, ...(envio.pastaCi ? { pastaJaExistia: true } : {}) },
    ...(envio.prazos?.length && !tarefasIds.length ? { prazosForaDaFila: true } : {}),
  };
}

/** O que falta na capa para o robô gravar a pasta, numa frase; null quando está pronta. */
export function impedimentosDaCapa(campos: CampoDaCapa[]): string | null {
  const { faltando } = resumoDaCapa(campos);
  const fora = foraDasListasDoVios(campos);
  const formatos = problemasParaOVios(capaParaOVios(campos));
  const partes = [
    faltando.length ? `Falta preencher: ${faltando.map((campo) => campo.campo).join(", ")}.` : null,
    fora.length ? `Não está na lista do VIOS: ${fora.map((item) => `${item.campo} (${item.valor})`).join(", ")}.` : null,
    formatos.length ? `${formatos.join(". ")}.` : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" ") : null;
}

/** O envio depois de ler a fila do robô; null enquanto ele não terminou. */
export function envioDepoisDoRobo(envio: EnvioDaLinha, linhas: { abertura: LinhaDoRobo | null; tarefas: LinhaDoRobo | null }): EnvioDaLinha | null {
  if (envio.situacao !== "fila" || !envio.robo) return null;
  const andamento = andamentoNoRobo(envio.robo, linhas, envio.pastaCi ?? null);
  if (!andamento) return null;
  const { robo, pastaCi, linkVios } = andamento;
  const base: EnvioDaLinha = { ...envio, pastaCi, linkVios, robo, erro: robo.erro ?? null };
  if (robo.situacao !== "feito") return { ...base, situacao: "erro" };
  if (envio.prazosForaDaFila) {
    const erro = `A pasta abriu (CI ${pastaCi}), mas os prazos não entraram na fila: mande a linha de novo para agendar só eles.`;
    return { ...base, situacao: "erro", erro, robo: { ...robo, situacao: "erro", erro } };
  }
  return { ...base, situacao: "feito" };
}

/* ------------------------------------------------------------------ Conferência › Abertura de pasta */

/** Uma linha da Entrada de clientes que foi ao robô, como a aba "Abertura de pasta" da Conferência mostra. */
export interface AberturaDaEntrada {
  /** Id da linha da entrada. */
  id: string;
  processo: string;
  area: string | null;
  cliente: string | null;
  entrada: { id: string; nome: string; linha: number };
  situacao: "fila" | "erro" | "feito";
  erro: string | null;
  ci: string | null;
  /** A pasta já existia: o robô só agendou os prazos nela. */
  pastaJaExistia: boolean;
  pedidaPor: string | null;
  enviadaEm: string;
  /** Os prazos agendados e as tarefas que a pasta nova leva (ATUALIZAÇÃO DE CADASTRO). */
  tarefas: TarefaCriada[];
  avisos: string[];
}

const texto = (valor: unknown): string | null => (typeof valor === "string" && valor.trim() ? valor.trim() : null);

/** A linha do banco (item, cliente do processo e entrada) para a aba. Null se a linha nunca foi ao robô. */
export function aberturaDaEntrada(linha: {
  id: string;
  linha: number;
  cnj: string | null;
  area: string | null;
  envio: EnvioDaLinha | null;
  cliente: string | null;
  entrada: { id: string; nome: string | null } | null;
}): AberturaDaEntrada | null {
  const { envio } = linha;
  if (!envio?.enviadoEm || !linha.cnj) return null;
  const { robo } = envio;
  return {
    id: linha.id,
    processo: linha.cnj,
    area: texto(linha.area),
    cliente: texto(linha.cliente),
    entrada: { id: linha.entrada?.id ?? "", nome: texto(linha.entrada?.nome) ?? "Entrada de clientes", linha: linha.linha },
    situacao: envio.situacao === "pendente" ? "erro" : envio.situacao,
    erro: envio.situacao === "feito" ? null : texto(envio.erro),
    ci: texto(envio.pastaCi),
    pastaJaExistia: Boolean(robo?.pastaJaExistia),
    pedidaPor: texto(envio.porNome),
    enviadaEm: envio.enviadoEm,
    tarefas: [...(robo?.tarefas ?? []), ...(robo?.abertura?.tarefas ?? [])],
    // "Pasta aberta no VIOS: CI n" repete a CI que a linha já mostra.
    avisos: (robo?.abertura?.avisos ?? []).filter((aviso) => !/^Pasta aberta no VIOS/i.test(aviso)),
  };
}
