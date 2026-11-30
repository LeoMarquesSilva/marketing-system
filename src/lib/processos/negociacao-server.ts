import "server-only";

import type { CellObject, CellStyle, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import {
  enviadosRecentesEmHtml,
  enviarEmailMicrosoft,
  imagensEmbutidasDaMensagem,
  microsoftMailConfigurado,
  MicrosoftMailError,
  type AnexoEmbutido,
} from "@/lib/microsoft-mail";
import { ProcessosError } from "./errors";
import { cabecalho, dado, estiloLegenda, estiloTitulo } from "./export-excel";
import {
  assinaturaDaImagem,
  comCopiaObrigatoria,
  conferirDestinatarios,
  contatosUsados,
  etapaDoAcordo,
  conferirImagemDaAssinatura,
  digitosDoCnj,
  extrairAssinaturaDoHtml,
  resumoDoHtmlParaAssinatura,
  ehStatusNegociacao,
  juntarAdvogados,
  lerPlanilhaDeValores,
  negociacaoNova,
  rotuloDaEtapa,
  rotuloDoStatus,
  htmlDoEmail,
  statusAposEnvio,
  type AssinaturaDoEmail,
  type Contato,
  type EventoNegociacao,
  type ImagemDaAssinatura,
  type ImagemEmbutida,
  type LinhaNegociacao,
  type Negociacao,
  type StatusNegociacao,
  type SugestaoDeAdvogado,
} from "./negociacao";
import { carregarParaPlanilha, registrarNoHistorico } from "./processos-server";
import { lerValor, textoOpcional } from "./rec-credito";
import { db, emLotes, falhou, type Ator } from "./server";
import { advogadosDoReclamante, ehTrabalhista, emailsDaParte, formatarReais, poloDoReclamante } from "./trabalhista";
import type { LinhaCarteiraTrabalhista } from "./trabalhista-carteira";

type Linha = Record<string, unknown>;

const COLUNAS_NEGOCIACAO =
  "id, processo_id, status, enviado_em, respondido_em, proposta_valor, proposta_condicoes, contraproposta_valor, contraproposta_condicoes, acordo_valor, acordo_condicoes, valor_maximo_cliente, valor_maximo_em, observacoes, atualizado_por_nome, updated_at";
/** Colunas da esteira (migration 20261129120000). */
const COLUNAS_DA_ESTEIRA = "em_acordos, incluido_em, incluido_por_nome";

let esteiraConferida: { existe: boolean; em: number } | null = null;

/**
 * A esteira de acordos existe no banco (a migration 20261129120000 foi aplicada)? Sem ela, o painel mostra todos os
 * processos trabalhistas, como antes. A resposta "sim" fica guardada; o "não" é conferido de novo a cada minuto.
 */
export async function esteiraDisponivel(): Promise<boolean> {
  if (esteiraConferida && (esteiraConferida.existe || Date.now() - esteiraConferida.em < 60_000)) return esteiraConferida.existe;
  const { error } = await db().from("proc_negociacoes").select("em_acordos").limit(1);
  if (error && !faltaMigration(error)) falhou("conferir a esteira de acordos", error);
  esteiraConferida = { existe: !error, em: Date.now() };
  return esteiraConferida.existe;
}

async function colunasDaNegociacao(): Promise<string> {
  return (await esteiraDisponivel()) ? `${COLUNAS_NEGOCIACAO}, ${COLUNAS_DA_ESTEIRA}` : COLUNAS_NEGOCIACAO;
}

const texto = (valor: unknown) => (typeof valor === "string" && valor ? valor : null);
const numero = (valor: unknown) => (valor === null || valor === undefined || valor === "" ? null : Number(valor));

function paraNegociacao(linha: Linha): Negociacao {
  return {
    id: linha.id as string,
    status: linha.status as StatusNegociacao,
    enviadoEm: texto(linha.enviado_em),
    respondidoEm: texto(linha.respondido_em),
    propostaValor: numero(linha.proposta_valor),
    propostaCondicoes: texto(linha.proposta_condicoes),
    contrapropostaValor: numero(linha.contraproposta_valor),
    contrapropostaCondicoes: texto(linha.contraproposta_condicoes),
    acordoValor: numero(linha.acordo_valor),
    acordoCondicoes: texto(linha.acordo_condicoes),
    valorMaximoCliente: numero(linha.valor_maximo_cliente),
    valorMaximoEm: texto(linha.valor_maximo_em),
    observacoes: texto(linha.observacoes),
    atualizadoPorNome: texto(linha.atualizado_por_nome),
    atualizadoEm: texto(linha.updated_at),
    // Sem a coluna (migration da esteira não aplicada), toda negociação conta como em acordos, como antes.
    emAcordos: linha.em_acordos === undefined ? true : Boolean(linha.em_acordos),
    incluidoEm: texto(linha.incluido_em),
    incluidoPorNome: texto(linha.incluido_por_nome),
  };
}

/** Ids dos processos da área Trabalhista (o filtro do banco é largo; ehTrabalhista confere). */
export async function idsTrabalhistas(): Promise<string[]> {
  const ids: string[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await db().from("proc_processos").select("id, area").ilike("area", "%trabalhist%").range(inicio, inicio + 999);
    if (error) falhou("carregar os processos trabalhistas", error);
    for (const linha of data ?? []) if (ehTrabalhista(linha.area)) ids.push(linha.id as string);
    if (!data || data.length < 1000) break;
  }
  return ids;
}

export async function negociacoesPorProcesso(ids: string[]): Promise<Map<string, Negociacao>> {
  const mapa = new Map<string, Negociacao>();
  for (const lote of emLotes(ids, 200)) {
    const { data, error } = await db().from("proc_negociacoes").select(await colunasDaNegociacao()).in("processo_id", lote);
    if (error) falhou("carregar as negociações", error);
    for (const linha of (data ?? []) as unknown as Linha[]) mapa.set(linha.processo_id as string, paraNegociacao(linha));
  }
  return mapa;
}

/**
 * Advogados que a leitura dos autos achou e ainda esperam aprovação (sugestão "parte nova" de papel advogado). Entram
 * no painel marcados como sugeridos, para o e-mail não esperar a revisão das sugestões.
 */
async function advogadosSugeridos(ids: string[]): Promise<Map<string, SugestaoDeAdvogado[]>> {
  const mapa = new Map<string, SugestaoDeAdvogado[]>();
  for (const lote of emLotes(ids, 200)) {
    const { data, error } = await db().from("proc_sugestoes").select("id, processo_id, valor").eq("tipo", "parte_nova").eq("situacao", "pendente").in("processo_id", lote);
    if (error) falhou("carregar os advogados sugeridos pela leitura", error);
    for (const linha of (data ?? []) as Linha[]) {
      const valor = (linha.valor ?? {}) as Record<string, unknown>;
      const nome = texto(valor.nome)?.trim();
      if (valor.papel !== "advogado" || !nome) continue;
      const contatos = Array.isArray(valor.contatos) ? (valor.contatos as Record<string, unknown>[]) : [];
      const emails = [...new Set(contatos.filter((item) => item.tipo === "email" && typeof item.valor === "string").map((item) => (item.valor as string).trim().toLowerCase()).filter(Boolean))];
      const polo = valor.polo === "ativo" || valor.polo === "passivo" ? valor.polo : null;
      const lista = mapa.get(linha.processo_id as string) ?? [];
      lista.push({ sugestaoId: linha.id as string, polo, advogado: { nome, oab: texto(valor.oab), emails, sugestaoIds: [linha.id as string] } });
      mapa.set(linha.processo_id as string, lista);
    }
  }
  return mapa;
}

async function linhasDoPainel(ids: string[]): Promise<LinhaNegociacao[]> {
  if (!ids.length) return [];
  const [processos, negociacoes, sugeridos] = await Promise.all([carregarParaPlanilha(ids), negociacoesPorProcesso(ids), advogadosSugeridos(ids)]);
  return processos.map(({ id, valores, partes }) => {
    const polo = poloDoReclamante(valores.polo_cliente);
    const reclamante = partes.filter((parte) => parte.papel === "parte" && parte.polo === polo).map((parte) => parte.nome).join("; ") || null;
    const doCadastro = advogadosDoReclamante(partes, valores.polo_cliente).map((parte) => ({ nome: parte.nome, oab: parte.oab, emails: emailsDaParte(parte) }));
    return {
      processoId: id,
      ci: texto(valores.ci),
      cnj: texto(valores.cnj),
      cliente: texto(valores.cliente),
      grupoCliente: texto(valores.grupo_cliente),
      reclamante,
      advogadoResponsavel: texto(valores.advogado_responsavel),
      fase: texto(valores.fase),
      advogados: juntarAdvogados(doCadastro, sugeridos.get(id) ?? [], polo),
      riscoValor: numero(valores.risco_valor),
      riscoReflexos: numero(valores.risco_reflexos),
      riscoTotal: numero(valores.risco_total),
      negociacao: negociacoes.get(id) ?? negociacaoNova(),
      capa: {
        acao: texto(valores.acao),
        situacao: texto(valores.situacao),
        orgaoJulgador: texto(valores.orgao_julgador),
        comarca: texto(valores.comarca_tribunal),
        cidade: texto(valores.cidade),
        uf: texto(valores.uf),
        dataDistribuicao: texto(valores.data_distribuicao),
        dataCitacao: texto(valores.data_citacao),
        valorAcao: numero(valores.valor_acao),
      },
    };
  });
}

/* ------------------------------------------------------------ configuração do envio */

const CHAVE_CONFIGURACAO = "acordos_trabalhistas";

export interface ConfiguracaoDosAcordos {
  /** Caixa do Microsoft 365 de onde saem os e-mails de acordo; vazia: a de quem está logado. */
  remetente: string | null;
  /** Sempre em cópia em todo e-mail de acordo e resposta (a caixa da equipe trabalhista); o servidor garante. */
  cc: string[];
  /** Assinatura no fim do e-mail (texto). O Graph não traz a assinatura do Outlook, então ela é cadastrada aqui. */
  assinatura: string | null;
  /** Imagem da assinatura (a do Outlook costuma ser uma imagem): vai abaixo do texto, embutida no e-mail. */
  assinaturaImagem: ImagemDaAssinatura | null;
  /** A tabela de configurações existe (sem a migration, a tela avisa e usa o padrão). */
  disponivel: boolean;
  atualizadoPorNome: string | null;
  atualizadoEm: string | null;
}

/** Erro do PostgREST de tabela ou coluna que ainda não existe (migration não aplicada). */
export function faltaMigration(erro: { code?: string; message?: string } | null): boolean {
  if (!erro) return false;
  return ["42P01", "42703", "PGRST204", "PGRST205"].includes(erro.code ?? "") || /does not exist|could not find/i.test(erro.message ?? "");
}

export async function configuracaoDosAcordos(): Promise<ConfiguracaoDosAcordos> {
  const { data, error } = await db().from("proc_configuracoes").select("valor, atualizado_por_nome, updated_at").eq("chave", CHAVE_CONFIGURACAO).maybeSingle();
  if (error) {
    if (faltaMigration(error)) return { remetente: null, cc: [], assinatura: null, assinaturaImagem: null, disponivel: false, atualizadoPorNome: null, atualizadoEm: null };
    falhou("carregar a configuração do envio", error);
  }
  const valor = ((data?.valor ?? {}) as Record<string, unknown>) ?? {};
  return {
    remetente: texto(valor.remetente)?.trim().toLowerCase() ?? null,
    cc: Array.isArray(valor.cc) ? (valor.cc as unknown[]).filter((item): item is string => typeof item === "string") : [],
    assinatura: texto(valor.assinatura)?.trim() || null,
    assinaturaImagem: imagemGuardada(valor.assinaturaImagem),
    disponivel: true,
    atualizadoPorNome: texto(data?.atualizado_por_nome),
    atualizadoEm: texto(data?.updated_at),
  };
}

function imagemGuardada(valor: unknown): ImagemDaAssinatura | null {
  try {
    return conferirImagemDaAssinatura(valor);
  } catch {
    return null;
  }
}

/** As imagens da assinatura como anexos embutidos do e-mail (referidas no HTML por cid:). */
export function embutidosDaAssinatura(assinatura: AssinaturaDoEmail | null): AnexoEmbutido[] {
  return (assinatura?.imagens ?? []).map((imagem) => ({ nome: imagem.nome, tipo: imagem.tipo, base64: imagem.base64, contentId: imagem.contentId }));
}

/* ------------------------------------------------------------ assinatura do Outlook */

/** A assinatura do Outlook de uma caixa, guardada na configuração (o Graph não entrega a assinatura configurada). */
interface AssinaturaGuardada {
  html: string | null;
  imagens: ImagemEmbutida[];
  mensagemEm: string | null;
  buscadaEm: string;
  /** Sem assinatura achada: o que a busca olhou (quantos e-mails, quantos com imagem). */
  diagnostico?: string;
}

/** Sem assinatura achada, a busca no Outlook se repete depois deste tempo. */
const REBUSCAR_SEM_ASSINATURA_MS = 24 * 60 * 60_000;
/** Imagens da assinatura somadas, no máximo (o e-mail não deve pesar por causa dela). */
const IMAGENS_DA_ASSINATURA_MAXIMAS = 1024 * 1024;

async function valorDaConfiguracao(): Promise<Record<string, unknown> | null> {
  const { data, error } = await db().from("proc_configuracoes").select("valor").eq("chave", CHAVE_CONFIGURACAO).maybeSingle();
  if (error) {
    if (faltaMigration(error)) return null;
    falhou("carregar a configuração do envio", error);
  }
  return ((data?.valor ?? {}) as Record<string, unknown>) ?? {};
}

function assinaturasGuardadas(valor: Record<string, unknown> | null): Record<string, AssinaturaGuardada> {
  const bruto = valor?.assinaturasOutlook;
  return bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, AssinaturaGuardada>) : {};
}

/** Procura a assinatura nos últimos e-mails enviados pela caixa: o bloco de assinatura do Outlook e as imagens dele. */
export async function buscarAssinaturaNoOutlook(caixa: string): Promise<AssinaturaGuardada> {
  const agora = new Date().toISOString();
  const mensagens = await enviadosRecentesEmHtml(caixa, 30);
  for (const mensagem of mensagens) {
    const achada = extrairAssinaturaDoHtml(mensagem.html);
    if (!achada) continue;
    let falhaNasImagens: string | null = null;
    const imagens = await imagensEmbutidasDaMensagem(caixa, mensagem.id, achada.cids).catch((erro: unknown) => {
      // A assinatura foi achada: guarda o texto e diz por que as imagens não vieram, em vez de perder tudo.
      falhaNasImagens = erro instanceof Error ? erro.message : "falha ao baixar as imagens";
      console.error("[processos] imagens da assinatura:", falhaNasImagens);
      return [];
    });
    let total = 0;
    const cabem = imagens.filter((imagem) => (total += imagem.tamanho || imagem.base64.length * 0.75) <= IMAGENS_DA_ASSINATURA_MAXIMAS);
    return {
      html: achada.html,
      imagens: cabem.map((imagem) => ({ nome: imagem.nome, tipo: imagem.tipo, base64: imagem.base64, contentId: imagem.contentId })),
      mensagemEm: mensagem.em || null,
      buscadaEm: agora,
      ...(falhaNasImagens ? { diagnostico: `Achei a assinatura, mas as imagens não vieram: ${falhaNasImagens}` } : {}),
    };
  }
  const resumos = mensagens.map((mensagem) => resumoDoHtmlParaAssinatura(mensagem.html));
  const comImagem = resumos.filter((resumo) => resumo.imagens > 0).length;
  const diagnostico = mensagens.length
    ? `Olhei os ${mensagens.length} últimos e-mails enviados: ${comImagem} com imagem no texto escrito${comImagem ? ` (${resumos.reduce((total, resumo) => total + resumo.embutidas, 0)} embutidas)` : ""}, nenhum com a assinatura marcada pelo Outlook.`
    : "A caixa não tem e-mails nos Itens Enviados.";
  return { html: null, imagens: [], mensagemEm: null, buscadaEm: agora, diagnostico };
}

async function guardarAssinatura(caixa: string, assinatura: AssinaturaGuardada): Promise<void> {
  const valor = await valorDaConfiguracao();
  if (!valor) return;
  const { error } = await db()
    .from("proc_configuracoes")
    .upsert({ chave: CHAVE_CONFIGURACAO, valor: { ...valor, assinaturasOutlook: { ...assinaturasGuardadas(valor), [caixa]: assinatura } }, updated_at: new Date().toISOString() }, { onConflict: "chave" });
  if (error) console.error("[processos] guardar a assinatura do Outlook:", error.message);
}

/**
 * A assinatura que sai com o e-mail da caixa: a do Outlook (tirada do último e-mail enviado por ela e guardada) ou,
 * sem ela, a imagem escolhida em Envio. Com `buscar`, procura no Outlook quando ainda não tem (ou, com `forcar`, sempre).
 */
export async function assinaturaDoEnvio(
  caixa: string | null,
  configuracao: ConfiguracaoDosAcordos,
  opcoes: { buscar?: boolean; forcar?: boolean } = {}
): Promise<AssinaturaDoEmail | null> {
  const chave = caixa?.trim().toLowerCase();
  if (!chave) return assinaturaDaImagem(configuracao.assinaturaImagem);
  let guardada: AssinaturaGuardada | undefined = assinaturasGuardadas(await valorDaConfiguracao())[chave];
  const vencida = !guardada || (!guardada.html && Date.now() - new Date(guardada.buscadaEm).getTime() > REBUSCAR_SEM_ASSINATURA_MS);
  if ((opcoes.forcar || (opcoes.buscar && vencida)) && microsoftMailConfigurado()) {
    try {
      guardada = await buscarAssinaturaNoOutlook(chave);
      await guardarAssinatura(chave, guardada);
    } catch (erro) {
      console.error("[processos] buscar a assinatura no Outlook:", erro instanceof Error ? erro.message : erro);
      if (opcoes.forcar) throw new ProcessosError(`Não foi possível ler a assinatura no Outlook de ${chave}: ${erro instanceof Error ? erro.message : "falha no Microsoft 365"}`, 502);
    }
  }
  if (guardada?.html) return { origem: "outlook", html: guardada.html, imagens: guardada.imagens ?? [], mensagemEm: guardada.mensagemEm };
  return assinaturaDaImagem(configuracao.assinaturaImagem);
}

/** "Buscar no Outlook de novo" (Envio): busca agora e diz o que a busca olhou quando não acha. */
export async function buscarAssinaturaDaCaixa(caixa: string, configuracao: ConfiguracaoDosAcordos): Promise<{ assinatura: AssinaturaDoEmail | null; diagnostico: string | null }> {
  const assinatura = await assinaturaDoEnvio(caixa, configuracao, { forcar: true });
  return { assinatura, diagnostico: assinaturasGuardadas(await valorDaConfiguracao())[caixa.toLowerCase()]?.diagnostico ?? null };
}

/** Tamanho máximo da assinatura (texto). */
const ASSINATURA_MAXIMA = 1500;

/** PUT { remetente?, cc?, assinatura? } — a caixa que envia (vazia: quem está logado), a cópia padrão e a assinatura. */
export async function salvarConfiguracaoDosAcordos(entrada: Record<string, unknown>, ator: Ator): Promise<ConfiguracaoDosAcordos> {
  const remetente = conferirDestinatarios(entrada.remetente ?? "", { opcional: true, rotulo: "Caixa que envia" });
  if (remetente.length > 1) throw new ProcessosError("Informe uma caixa só para enviar.", 400);
  const cc = conferirDestinatarios(entrada.cc ?? [], { opcional: true, rotulo: "Cópia" });
  const assinatura = typeof entrada.assinatura === "string" ? entrada.assinatura.replace(/\r\n/g, "\n").trim() : "";
  if (assinatura.length > ASSINATURA_MAXIMA) throw new ProcessosError(`A assinatura passa de ${ASSINATURA_MAXIMA} caracteres.`, 400);
  // Sem o campo, a imagem que já está fica; null tira.
  const assinaturaImagem = entrada.assinaturaImagem === undefined ? (await configuracaoDosAcordos()).assinaturaImagem : conferirImagemDaAssinatura(entrada.assinaturaImagem);
  const anterior = (await valorDaConfiguracao()) ?? {};
  const { error } = await db()
    .from("proc_configuracoes")
    .upsert(
      { chave: CHAVE_CONFIGURACAO, valor: { ...anterior, remetente: remetente[0] ?? null, cc, assinatura: assinatura || null, assinaturaImagem }, atualizado_por_nome: ator.nome, updated_at: new Date().toISOString() },
      { onConflict: "chave" }
    );
  if (error) {
    if (faltaMigration(error)) throw new ProcessosError("Falta aplicar a migration das conversas dos acordos (20261127210000) para guardar a configuração.", 409);
    falhou("salvar a configuração do envio", error);
  }
  return configuracaoDosAcordos();
}

/** A caixa que envia: a configurada ou, sem ela, a de quem está logado. */
export function caixaQueEnvia(configuracao: ConfiguracaoDosAcordos, ator: Ator): string | null {
  return configuracao.remetente ?? ator.email?.trim().toLowerCase() ?? null;
}

export interface PainelDeNegociacao {
  linhas: LinhaNegociacao[];
  /** O envio pelo Outlook está ligado (credenciais do Graph) e há uma caixa para enviar. */
  envioPeloOutlook: boolean;
  /** A caixa de onde os e-mails saem (a configurada ou a de quem está logado). */
  remetente: string | null;
  configuracao: ConfiguracaoDosAcordos;
  /** Nome de quem está logado, para a assinatura do e-mail. */
  remetenteNome: string | null;
  /** A assinatura que sai com o e-mail da caixa que envia (a do Outlook ou a imagem de Envio). */
  assinatura: AssinaturaDoEmail | null;
  /** Endereços já usados nos e-mails e os dos advogados, para sugerir em Para e Cc. */
  contatos: Contato[];
  /** A esteira existe (migration aplicada): o painel tem só os processos escolhidos para acordos. */
  esteira: boolean;
}

/** Os endereços dos e-mails já trocados nos acordos (os mais recentes), para as sugestões de Para e Cc. */
async function enderecosUsados(): Promise<{ para: string[]; cc: string[]; remetente: string | null; quando: string }[]> {
  const { data, error } = await db()
    .from("proc_negociacao_eventos")
    .select("para, cc, remetente, criado_em")
    .in("tipo", ["email_enviado", "email_rascunho", "email_recebido"])
    .order("criado_em", { ascending: false })
    .limit(3000);
  if (error) {
    // Sem a migration das conversas, não há a coluna cc: as sugestões saem só dos advogados.
    if (faltaMigration(error)) return [];
    falhou("carregar os endereços usados", error);
  }
  return ((data ?? []) as Record<string, unknown>[]).map((linha) => ({
    para: Array.isArray(linha.para) ? (linha.para as string[]) : [],
    cc: Array.isArray(linha.cc) ? (linha.cc as string[]) : [],
    remetente: texto(linha.remetente),
    quando: String(linha.criado_em ?? ""),
  }));
}

/** Os processos que estão na esteira de acordos (escolhidos pela advogada). */
async function idsEmAcordos(): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await db().from("proc_negociacoes").select("processo_id").eq("em_acordos", true).range(inicio, inicio + 999);
    if (error) falhou("carregar os processos em acordos", error);
    for (const linha of data ?? []) ids.add(linha.processo_id as string);
    if (!data || data.length < 1000) break;
  }
  return ids;
}

/** Os processos trabalhistas da esteira de acordos (sem a migration da esteira, todos), com a negociação de cada um. */
export async function carregarPainelDeNegociacao(ator: Ator): Promise<PainelDeNegociacao> {
  const esteira = await esteiraDisponivel();
  const ids = async () => {
    const trabalhistas = await idsTrabalhistas();
    if (!esteira) return trabalhistas;
    const emAcordos = await idsEmAcordos();
    return trabalhistas.filter((id) => emAcordos.has(id));
  };
  const [linhas, configuracao, usados] = await Promise.all([ids().then(linhasDoPainel), configuracaoDosAcordos(), enderecosUsados()]);
  const remetente = caixaQueEnvia(configuracao, ator);
  const assinatura = await assinaturaDoEnvio(remetente, configuracao, { buscar: true }).catch(() => assinaturaDaImagem(configuracao.assinaturaImagem));
  const contatos = contatosUsados(
    [...usados, { para: [], cc: configuracao.cc, remetente: null, quando: "" }],
    linhas.flatMap((linha) => linha.advogados),
    [remetente]
  );
  return { linhas, envioPeloOutlook: microsoftMailConfigurado() && Boolean(remetente), remetente, configuracao, remetenteNome: ator.nome, assinatura, contatos, esteira };
}

/* ------------------------------------------------------------ entrar e sair da esteira */

function idsDaEntrada(entrada: Record<string, unknown>): string[] {
  const ids = Array.isArray(entrada.processoIds) ? [...new Set(entrada.processoIds.filter((id): id is string => typeof id === "string"))] : [];
  if (!ids.length) throw new ProcessosError("Escolha ao menos um processo.", 400);
  if (ids.length > 500) throw new ProcessosError("No máximo 500 processos de uma vez.", 400);
  return ids;
}

async function exigirEsteira(): Promise<void> {
  if (!(await esteiraDisponivel())) throw new ProcessosError("Falta aplicar a migration da esteira de acordos (20261129120000).", 409);
}

/**
 * POST { acao: "incluir", processoIds } — os processos entram na esteira de acordos (etapa "Preparar e enviar" quando
 * a negociação ainda não começou). Quem já está fica como está.
 */
export async function incluirEmAcordos(entrada: Record<string, unknown>, ator: Ator): Promise<{ incluidos: number }> {
  const processoIds = idsDaEntrada(entrada);
  await exigirTrabalhistas(processoIds);
  await exigirEsteira();
  const atuais = await negociacoesPorProcesso(processoIds);
  const novos = processoIds.filter((id) => !atuais.get(id)?.emAcordos);
  if (!novos.length) return { incluidos: 0 };
  const agora = new Date().toISOString();
  const { data, error } = await db()
    .from("proc_negociacoes")
    .upsert(
      novos.map((id) => ({ processo_id: id, em_acordos: true, incluido_em: agora, incluido_por_nome: ator.nome, atualizado_por_nome: ator.nome })),
      { onConflict: "processo_id" }
    )
    .select("id, processo_id");
  if (error) falhou("incluir os processos em acordos", error);
  await registrarEventos(
    ((data ?? []) as Linha[]).map((linha) => ({ negociacao_id: linha.id, processo_id: linha.processo_id, tipo: "inclusao", descricao: "Incluído em acordos" })),
    ator
  );
  for (const id of novos) await registrarNoHistorico(id, "negociacao", null, "Processo incluído em acordos", ator);
  return { incluidos: novos.length };
}

/** POST { acao: "retirar", processoIds } — os processos saem da esteira (a negociação e o histórico ficam guardados). */
export async function retirarDeAcordos(entrada: Record<string, unknown>, ator: Ator): Promise<{ retirados: number }> {
  const processoIds = idsDaEntrada(entrada);
  await exigirTrabalhistas(processoIds);
  await exigirEsteira();
  const atuais = await negociacoesPorProcesso(processoIds);
  const saem = processoIds.filter((id) => atuais.get(id)?.emAcordos);
  if (!saem.length) return { retirados: 0 };
  const { error } = await db().from("proc_negociacoes").update({ em_acordos: false, atualizado_por_nome: ator.nome }).in("processo_id", saem);
  if (error) falhou("retirar os processos de acordos", error);
  await registrarEventos(
    saem.map((id) => ({ negociacao_id: atuais.get(id)?.id, processo_id: id, tipo: "retirada", descricao: "Retirado de acordos" })),
    ator
  );
  for (const id of saem) await registrarNoHistorico(id, "negociacao", null, "Processo retirado de acordos", ator);
  return { retirados: saem.length };
}

const COLUNAS_EVENTO = "id, tipo, descricao, valor, para, remetente, assunto, corpo, autor_nome, criado_em";
const COLUNAS_EVENTO_CONVERSA = `${COLUNAS_EVENTO}, cc, caixa, mensagem_id, mensagem_em`;

function paraEvento(linha: Linha): EventoNegociacao {
  return {
    id: linha.id as string,
    tipo: linha.tipo as string,
    descricao: linha.descricao as string,
    valor: numero(linha.valor),
    para: (linha.para as string[] | null) ?? [],
    cc: (linha.cc as string[] | null) ?? [],
    remetente: texto(linha.remetente),
    assunto: texto(linha.assunto),
    corpo: texto(linha.corpo),
    autor: texto(linha.autor_nome),
    quando: linha.criado_em as string,
    caixa: texto(linha.caixa),
    mensagemId: texto(linha.mensagem_id),
    mensagemEm: texto(linha.mensagem_em),
  };
}

export async function eventosDaNegociacao(processoId: string): Promise<EventoNegociacao[]> {
  if (!/^[0-9a-f-]{36}$/i.test(processoId)) throw new ProcessosError("Processo não encontrado.", 404);
  const consulta = (colunas: string) => db().from("proc_negociacao_eventos").select(colunas).eq("processo_id", processoId).order("criado_em", { ascending: false }).limit(300);
  let { data, error } = await consulta(COLUNAS_EVENTO_CONVERSA);
  // Sem a migration das conversas: o histórico de antes, sem cópia nem mensagens.
  if (error && faltaMigration(error)) ({ data, error } = await consulta(COLUNAS_EVENTO));
  if (error) falhou("carregar o histórico da negociação", error);
  return ((data ?? []) as unknown as Linha[]).map(paraEvento);
}

export async function exigirTrabalhistas(processoIds: string[]): Promise<Map<string, { cnj: string | null; cliente: string | null }>> {
  const ids = [...new Set(processoIds)].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length || ids.length !== new Set(processoIds).size) throw new ProcessosError("Processo não encontrado.", 404);
  const { data, error } = await db().from("proc_processos").select("id, area, cnj, cliente").in("id", ids);
  if (error) falhou("carregar os processos", error);
  if ((data ?? []).length !== ids.length) throw new ProcessosError("Processo não encontrado.", 404);
  const naoTrabalhista = (data ?? []).filter((linha) => !ehTrabalhista(linha.area));
  if (naoTrabalhista.length) throw new ProcessosError("O controle de acordos é dos processos da área Trabalhista.", 400);
  return new Map((data ?? []).map((linha) => [linha.id as string, { cnj: texto(linha.cnj), cliente: texto(linha.cliente) }]));
}

export async function negociacaoDoProcesso(processoId: string): Promise<Negociacao> {
  const { data, error } = await db().from("proc_negociacoes").select(await colunasDaNegociacao()).eq("processo_id", processoId).maybeSingle();
  if (error) falhou("carregar a negociação", error);
  return data ? paraNegociacao(data as unknown as Linha) : negociacaoNova();
}

export async function gravarNegociacao(processoId: string, patch: Record<string, unknown>, ator: Ator): Promise<string> {
  const { data, error } = await db()
    .from("proc_negociacoes")
    .upsert({ processo_id: processoId, ...patch, atualizado_por_nome: ator.nome }, { onConflict: "processo_id" })
    .select("id")
    .single();
  if (error) falhou("salvar a negociação", error);
  return data.id as string;
}

/** Colunas que só existem depois da migration das conversas (20261127210000). */
const COLUNAS_DA_CONVERSA = ["cc", "envio_id", "caixa", "conversa_id", "mensagem_id", "mensagem_em"];

export async function registrarEventos(eventos: Record<string, unknown>[], ator: Ator | null): Promise<void> {
  if (!eventos.length) return;
  const linhas = eventos.map((evento) => ({ ...evento, autor_id: ator?.authUserId ?? null, autor_nome: ator?.nome ?? null }));
  let { error } = await db().from("proc_negociacao_eventos").insert(linhas);
  // Sem a migration: grava o que a tabela antiga tem (o e-mail sai igual; só não dá para acompanhar a conversa).
  if (error && faltaMigration(error)) {
    ({ error } = await db()
      .from("proc_negociacao_eventos")
      .insert(linhas.map((linha) => Object.fromEntries(Object.entries(linha).filter(([chave]) => !COLUNAS_DA_CONVERSA.includes(chave))))));
  }
  if (error) falhou("registrar o histórico da negociação", error);
}

function valorOpcional(bruto: unknown, rotulo: string, positivo = true): number | null {
  const valor = lerValor(bruto);
  if (valor === null) return null;
  if (!Number.isFinite(valor) || valor < 0 || (positivo && valor === 0)) throw new ProcessosError(`Valor inválido em ${rotulo}.`, 400);
  return Math.round(valor * 100) / 100;
}

const CAMPOS_DE_VALOR: Record<string, { coluna: keyof Negociacao; rotulo: string; evento: string; positivo: boolean }> = {
  proposta_valor: { coluna: "propostaValor", rotulo: "a proposta recebida", evento: "proposta", positivo: true },
  contraproposta_valor: { coluna: "contrapropostaValor", rotulo: "a contraproposta", evento: "contraproposta", positivo: true },
  acordo_valor: { coluna: "acordoValor", rotulo: "o valor do acordo", evento: "acordo", positivo: true },
  valor_maximo_cliente: { coluna: "valorMaximoCliente", rotulo: "o valor máximo do cliente", evento: "valor_maximo", positivo: false },
};

const CAMPOS_DE_TEXTO: Record<string, keyof Negociacao> = {
  proposta_condicoes: "propostaCondicoes",
  contraproposta_condicoes: "contrapropostaCondicoes",
  acordo_condicoes: "acordoCondicoes",
  observacoes: "observacoes",
};

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const diaEmBrasilia = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

/**
 * Salva o que a pessoa mudou na negociação de um processo (status, propostas, valor máximo, observações). Cada
 * mudança relevante vira um evento no histórico da negociação; a mudança de status também vai para o histórico
 * do processo.
 */
export async function salvarNegociacao(processoId: string, entrada: Record<string, unknown>, ator: Ator): Promise<Negociacao> {
  await exigirTrabalhistas([processoId]);
  const atual = await negociacaoDoProcesso(processoId);
  const patch: Record<string, unknown> = {};
  const eventos: { tipo: string; descricao: string; valor?: number | null }[] = [];

  if (entrada.status !== undefined) {
    if (!ehStatusNegociacao(entrada.status)) throw new ProcessosError("Status inválido.", 400);
    if (entrada.status !== atual.status) {
      patch.status = entrada.status;
      eventos.push({ tipo: "status", descricao: `${rotuloDoStatus(atual.status)} → ${rotuloDoStatus(entrada.status)}` });
      // A data de cada passo, quando a pessoa não informou.
      if (entrada.status === "enviado" && !atual.enviadoEm && entrada.enviado_em === undefined) patch.enviado_em = new Date().toISOString();
      if (["respondido", "proposta_recebida", "sem_interesse"].includes(entrada.status) && !atual.respondidoEm && entrada.respondido_em === undefined) patch.respondido_em = new Date().toISOString();
    }
  }
  for (const [chave, rotulo] of [
    ["enviado_em", "a data do envio"],
    ["respondido_em", "a data da resposta"],
  ] as const) {
    if (entrada[chave] === undefined) continue;
    const bruto = entrada[chave];
    const atualEm = chave === "enviado_em" ? atual.enviadoEm : atual.respondidoEm;
    if (bruto === null || bruto === "") {
      if (atualEm) patch[chave] = null;
    } else if (typeof bruto === "string" && !Number.isNaN(Date.parse(bruto))) {
      // A tela manda só o dia: o mesmo dia de antes não muda a hora gravada (a do envio pelo Outlook, por exemplo).
      if (bruto.length === 10 && atualEm && diaEmBrasilia(atualEm) === bruto) continue;
      patch[chave] = new Date(bruto.length === 10 ? `${bruto}T12:00:00-03:00` : bruto).toISOString();
    } else throw new ProcessosError(`Data inválida em ${rotulo}.`, 400);
  }
  for (const [chave, campo] of Object.entries(CAMPOS_DE_VALOR)) {
    if (entrada[chave] === undefined) continue;
    const valor = valorOpcional(entrada[chave], campo.rotulo, campo.positivo);
    if (valor === atual[campo.coluna]) continue;
    patch[chave] = valor;
    if (chave === "valor_maximo_cliente") patch.valor_maximo_em = valor === null ? null : hoje();
    const descricao = {
      proposta: "Proposta recebida",
      contraproposta: "Contraproposta",
      acordo: "Acordo fechado",
      valor_maximo: "Valor máximo do cliente",
    }[campo.evento];
    eventos.push({ tipo: campo.evento, descricao: `${descricao}: ${valor === null ? "apagado" : formatarReais(valor)}`, valor });
  }
  for (const [chave, coluna] of Object.entries(CAMPOS_DE_TEXTO)) {
    if (entrada[chave] === undefined) continue;
    const valor = textoOpcional(entrada[chave], 4000);
    if (valor === atual[coluna]) continue;
    patch[chave] = valor;
    if (chave === "observacoes" && valor) eventos.push({ tipo: "observacao", descricao: `Observações: ${valor.slice(0, 300)}` });
  }
  if (!Object.keys(patch).length) return atual;

  const negociacaoId = await gravarNegociacao(processoId, patch, ator);
  await registrarEventos(
    eventos.map((evento) => ({ negociacao_id: negociacaoId, processo_id: processoId, tipo: evento.tipo, descricao: evento.descricao, valor: evento.valor ?? null })),
    ator
  );
  const status = eventos.find((evento) => evento.tipo === "status");
  if (status) await registrarNoHistorico(processoId, "negociacao", null, `Negociação de acordo: ${status.descricao}`, ator);
  return negociacaoDoProcesso(processoId);
}

export interface EnvioDeEmail {
  processoIds: string[];
  para: string[];
  cc: string[];
  assunto: string;
  texto: string;
}

function lerEnvio(entrada: Record<string, unknown>): EnvioDeEmail {
  const processoIds = Array.isArray(entrada.processoIds) ? entrada.processoIds.filter((id): id is string => typeof id === "string") : [];
  if (!processoIds.length || processoIds.length > 50) throw new ProcessosError("Escolha de 1 a 50 processos para o e-mail.", 400);
  const assunto = textoOpcional(entrada.assunto, 300);
  const corpo = textoOpcional(entrada.texto, 20000);
  if (!assunto) throw new ProcessosError("Informe o assunto do e-mail.", 400);
  if (!corpo) throw new ProcessosError("Informe o texto do e-mail.", 400);
  const para = conferirDestinatarios(entrada.para, { rotulo: "Para" });
  const cc = conferirDestinatarios(entrada.cc ?? [], { opcional: true, rotulo: "Cc" }).filter((item) => !para.includes(item));
  return { processoIds, para, cc, assunto, texto: corpo };
}

/** Depois do envio (ou do rascunho marcado como enviado): status, data e o e-mail no histórico de cada processo. */
async function registrarEnvio(envio: EnvioDeEmail, ator: Ator, comoFoi: "outlook" | "rascunho", remetente: string | null): Promise<void> {
  const agora = new Date().toISOString();
  // Um id por e-mail: as linhas dos vários processos dele acham juntas a conversa no Outlook.
  const envioId = crypto.randomUUID();
  for (const processoId of envio.processoIds) {
    const atual = await negociacaoDoProcesso(processoId);
    const negociacaoId = await gravarNegociacao(processoId, { status: statusAposEnvio(atual.status), enviado_em: agora }, ator);
    await registrarEventos(
      [
        {
          negociacao_id: negociacaoId,
          processo_id: processoId,
          tipo: comoFoi === "outlook" ? "email_enviado" : "email_rascunho",
          descricao: comoFoi === "outlook" ? `E-mail enviado pelo Outlook de ${remetente} para ${envio.para.join(", ")}` : `Rascunho (.eml) marcado como enviado, para ${envio.para.join(", ")}`,
          para: envio.para,
          cc: envio.cc,
          remetente,
          assunto: envio.assunto,
          corpo: envio.texto,
          envio_id: envioId,
          caixa: comoFoi === "outlook" ? remetente : null,
          mensagem_em: agora,
        },
      ],
      ator
    );
    await registrarNoHistorico(processoId, "negociacao", null, `E-mail de pretensão para acordo ${comoFoi === "outlook" ? "enviado" : "marcado como enviado"} (${envio.para.join(", ")})`, ator);
  }
}

/**
 * Envia o e-mail de pretensão para acordo pela caixa configurada (ou, sem ela, a de quem está logado), com cópia nos
 * Itens Enviados dela. Só é chamado pelo botão de confirmação da tela, que mostra remetente, destinatários, cópia,
 * assunto e texto.
 */
export async function enviarEmailDeAcordo(entrada: Record<string, unknown>, ator: Ator): Promise<{ enviados: number; remetente: string }> {
  if (entrada.confirmado !== true) throw new ProcessosError("Confirme o envio na tela antes de enviar.", 400);
  const envio = lerEnvio(entrada);
  await exigirTrabalhistas(envio.processoIds);
  if (!microsoftMailConfigurado()) throw new ProcessosError("O envio pelo Outlook não está configurado. Baixe o rascunho (.eml) e marque como enviado.", 503);
  const configuracao = await configuracaoDosAcordos();
  // A equipe (Cópia sempre, de Envio) vai em cópia mesmo que tenham tirado na tela.
  envio.cc = comCopiaObrigatoria(envio.para, envio.cc, configuracao.cc);
  const remetente = caixaQueEnvia(configuracao, ator);
  if (!remetente) throw new ProcessosError("Sem caixa para enviar: configure a caixa que envia ou baixe o rascunho (.eml).", 400);
  const assinatura = await assinaturaDoEnvio(remetente, configuracao, { buscar: true });
  try {
    await enviarEmailMicrosoft({
      para: envio.para,
      cc: envio.cc,
      assunto: envio.assunto,
      html: htmlDoEmail(envio.texto, assinatura),
      embutidos: embutidosDaAssinatura(assinatura),
      remetente,
      salvarEmEnviados: true,
    });
  } catch (erro) {
    if (erro instanceof MicrosoftMailError) {
      console.error("[processos] envio do e-mail de acordo:", erro.message);
      const motivo = erro.status === 403 || erro.code === "ErrorAccessDenied" ? `o ORQESTRAI não tem permissão de enviar pela caixa ${remetente}` : erro.status === 404 ? `a caixa ${remetente} não foi encontrada no Microsoft 365` : "o Microsoft 365 recusou o envio";
      throw new ProcessosError(`Não foi possível enviar: ${motivo}. Baixe o rascunho (.eml) e envie pelo seu Outlook.`, 502);
    }
    throw erro;
  }
  await registrarEnvio(envio, ator, "outlook", remetente);
  return { enviados: envio.processoIds.length, remetente };
}

/** O rascunho (.eml) foi baixado e enviado pela pessoa: registra como enviado, com o texto que saiu. */
export async function marcarRascunhoEnviado(entrada: Record<string, unknown>, ator: Ator): Promise<{ marcados: number }> {
  const envio = lerEnvio(entrada);
  await exigirTrabalhistas(envio.processoIds);
  envio.cc = comCopiaObrigatoria(envio.para, envio.cc, (await configuracaoDosAcordos()).cc);
  await registrarEnvio(envio, ator, "rascunho", ator.email ?? null);
  return { marcados: envio.processoIds.length };
}

/* ------------------------------------------------------------ planilha */

type Valor = string | number | null;

/** Uma linha da planilha: a negociação e, quando houver, a linha da Carteira Trabalhista do mesmo processo. */
export interface LinhaDaPlanilhaDeAcordos {
  negociacao: LinhaNegociacao;
  carteira?: LinhaCarteiraTrabalhista;
}

interface Coluna {
  rotulo: string;
  largura: number;
  real?: boolean;
  percentual?: boolean;
  /** Coluna que o cliente preenche (cabeçalho em destaque). */
  doCliente?: boolean;
  valor: (linha: LinhaDaPlanilhaDeAcordos) => Valor;
}

const dataBr = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const momentoBr = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso)) : null;

/**
 * As colunas da Carteira Trabalhista (identificação, contrato, laudo, decisão, prescrição, pedidos, risco e saneamento)
 * e as da negociação. "Processo" e "Valor máximo para acordo" mantêm o nome: é por elas que a planilha volta ao sistema.
 */
const COLUNAS: Coluna[] = [
  { rotulo: "Processo", largura: 27, valor: ({ negociacao }) => negociacao.cnj },
  { rotulo: "CI", largura: 9, valor: ({ negociacao }) => negociacao.ci },
  { rotulo: "Grupo do cliente", largura: 18, valor: ({ negociacao }) => negociacao.grupoCliente },
  { rotulo: "Cliente", largura: 30, valor: ({ negociacao }) => negociacao.cliente },
  { rotulo: "Reclamante", largura: 30, valor: ({ negociacao }) => negociacao.reclamante },
  { rotulo: "Advogado(s) do reclamante", largura: 34, valor: ({ negociacao }) => negociacao.advogados.map((item) => `${item.nome}${item.oab ? ` (OAB ${item.oab})` : ""}`).join("\n") },
  { rotulo: "E-mail(s)", largura: 32, valor: ({ negociacao }) => [...new Set(negociacao.advogados.flatMap((item) => item.emails))].join("\n") },
  { rotulo: "Advogado responsável", largura: 24, valor: ({ negociacao }) => negociacao.advogadoResponsavel },
  { rotulo: "Fase", largura: 14, valor: ({ negociacao }) => negociacao.fase },
  { rotulo: "Situação", largura: 14, valor: ({ carteira }) => (carteira ? (carteira.encerrado ? "Encerrado" : "Ativo") : null) },
  { rotulo: "Cargo", largura: 22, valor: ({ carteira }) => carteira?.cargo ?? null },
  { rotulo: "Admissão", largura: 12, valor: ({ carteira }) => dataBr(carteira?.admissao) },
  { rotulo: "Término", largura: 12, valor: ({ carteira }) => dataBr(carteira?.termino) },
  { rotulo: "Tipo de término", largura: 22, valor: ({ carteira }) => carteira?.tipoTermino ?? null },
  { rotulo: "Afastamentos INSS", largura: 11, valor: ({ carteira }) => carteira?.afastamentos || null },
  { rotulo: "Laudo", largura: 22, valor: ({ carteira }) => carteira?.laudo ?? null },
  { rotulo: "Decisão que prevalece", largura: 18, valor: ({ carteira }) => carteira?.decisao ?? null },
  { rotulo: "Trânsito", largura: 12, valor: ({ carteira }) => dataBr(carteira?.transito) },
  { rotulo: "Prescrição", largura: 30, valor: ({ carteira }) => carteira?.prescricao ?? null },
  { rotulo: "Pedidos", largura: 9, valor: ({ carteira }) => carteira?.pedidos || null },
  { rotulo: "Pedidos deferidos", largura: 10, valor: ({ carteira }) => carteira?.pedidosDeferidos || null },
  { rotulo: "Risco: valor", largura: 15, real: true, valor: ({ negociacao }) => negociacao.riscoValor },
  { rotulo: "Risco: reflexos", largura: 15, real: true, valor: ({ negociacao }) => negociacao.riscoReflexos },
  { rotulo: "Risco: total", largura: 15, real: true, valor: ({ negociacao }) => negociacao.riscoTotal },
  { rotulo: "Saneamento", largura: 10, percentual: true, valor: ({ carteira }) => (carteira ? carteira.saneamento.percentual / 100 : null) },
  { rotulo: "Falta no saneamento", largura: 40, valor: ({ carteira }) => carteira?.saneamento.faltando.join("\n") ?? null },
  { rotulo: "Acordo: etapa", largura: 18, valor: ({ negociacao }) => rotuloDaEtapa(etapaDoAcordo(negociacao.negociacao.status)) },
  { rotulo: "Acordo: status", largura: 16, valor: ({ negociacao }) => rotuloDoStatus(negociacao.negociacao.status) },
  { rotulo: "Incluído em acordos", largura: 16, valor: ({ negociacao }) => momentoBr(negociacao.negociacao.incluidoEm) },
  { rotulo: "E-mail enviado em", largura: 16, valor: ({ negociacao }) => momentoBr(negociacao.negociacao.enviadoEm) },
  { rotulo: "Respondido em", largura: 16, valor: ({ negociacao }) => momentoBr(negociacao.negociacao.respondidoEm) },
  { rotulo: "Proposta recebida", largura: 15, real: true, valor: ({ negociacao }) => negociacao.negociacao.propostaValor },
  { rotulo: "Condições da proposta", largura: 30, valor: ({ negociacao }) => negociacao.negociacao.propostaCondicoes },
  { rotulo: "Contraproposta", largura: 15, real: true, valor: ({ negociacao }) => negociacao.negociacao.contrapropostaValor },
  { rotulo: "Condições da contraproposta", largura: 30, valor: ({ negociacao }) => negociacao.negociacao.contrapropostaCondicoes },
  { rotulo: "Acordo fechado", largura: 15, real: true, valor: ({ negociacao }) => negociacao.negociacao.acordoValor },
  { rotulo: "Condições do acordo", largura: 30, valor: ({ negociacao }) => negociacao.negociacao.acordoCondicoes },
  { rotulo: "Valor máximo para acordo", largura: 17, real: true, doCliente: true, valor: ({ negociacao }) => negociacao.negociacao.valorMaximoCliente },
  { rotulo: "Observações", largura: 40, doCliente: true, valor: ({ negociacao }) => negociacao.negociacao.observacoes },
];

/** Planilha do painel: o cliente preenche a coluna "Valor máximo para acordo" e devolve. */
export function montarPlanilhaDeNegociacao(linhas: LinhaDaPlanilhaDeAcordos[], agora: Date = new Date()): Buffer {
  const ws: WorkSheet = {};
  const ultima = COLUNAS.length - 1;
  const geradaEm = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(agora);
  const por = (r: number, c: number, item: CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = item;
  };
  por(0, 0, { t: "s", v: "Acordos trabalhistas — Bismarchi | Pires", s: estiloTitulo });
  por(1, 0, {
    t: "s",
    v: `Gerada em ${geradaEm} · ${linhas.length} processo${linhas.length === 1 ? "" : "s"} · Preencha "Valor máximo para acordo" (e, se quiser, "Observações") e devolva: a planilha volta ao sistema pelo número do processo.`,
    s: estiloLegenda,
  });
  for (let c = 1; c <= ultima; c += 1) {
    por(0, c, { t: "s", v: "", s: estiloTitulo });
    por(1, c, { t: "s", v: "", s: estiloLegenda });
  }
  COLUNAS.forEach((coluna, c) => por(2, c, { t: "s", v: coluna.rotulo, s: cabecalho(Boolean(coluna.doCliente)) }));
  linhas.forEach((linha, i) => {
    const estilo = dado(i % 2 === 1);
    COLUNAS.forEach((coluna, c) => {
      const valor = coluna.valor(linha);
      if (typeof valor === "number") {
        const s: CellStyle = { ...estilo, numFmt: coluna.real ? '"R$" #,##0.00' : coluna.percentual ? "0%" : undefined, alignment: { ...estilo.alignment, horizontal: "right" } };
        por(3 + i, c, { t: "n", v: valor, s });
      } else por(3 + i, c, { t: "s", v: (valor ?? "").slice(0, 32000), s: estilo });
    });
  });
  const ultimaLinha = 3 + Math.max(linhas.length, 1) - 1;
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: ultimaLinha, c: ultima } });
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: ultima } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: ultima } },
  ];
  ws["!cols"] = COLUNAS.map((coluna) => ({ wch: coluna.largura }));
  ws["!rows"] = [{ hpt: 26 }, { hpt: 30 }, { hpt: 34 }];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: ultimaLinha, c: ultima } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Acordos");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export async function planilhaDeNegociacao(ids: string[] | null): Promise<Buffer> {
  const todos = await idsTrabalhistas();
  const escolhidos = ids ? todos.filter((id) => ids.includes(id)) : todos;
  // A Carteira Trabalhista importa este módulo: carregada só aqui, para não criar o ciclo na subida.
  const { carregarCarteiraTrabalhista } = await import("./trabalhista-carteira-server");
  const [negociacoes, carteira] = await Promise.all([linhasDoPainel(escolhidos), carregarCarteiraTrabalhista(escolhidos)]);
  const daCarteira = new Map(carteira.map((linha) => [linha.id, linha]));
  const linhas = negociacoes
    .sort((a, b) => (a.cnj ?? "").localeCompare(b.cnj ?? ""))
    .map((negociacao) => ({ negociacao, carteira: daCarteira.get(negociacao.processoId) }));
  return montarPlanilhaDeNegociacao(linhas);
}

export interface ResultadoImportacao {
  lidos: number;
  atualizados: number;
  semProcesso: string[];
  avisos: string[];
}

/** A planilha devolvida pelo cliente: grava o valor máximo (e as observações) de cada processo pelo número. */
export async function importarPlanilhaDeNegociacao(arquivo: Uint8Array, ator: Ator): Promise<ResultadoImportacao> {
  let linhas: unknown[][];
  try {
    const wb = XLSX.read(arquivo, { type: "array" });
    const planilha = wb.Sheets[wb.SheetNames[0]];
    linhas = XLSX.utils.sheet_to_json<unknown[]>(planilha, { header: 1, raw: true, defval: null });
  } catch {
    throw new ProcessosError("O arquivo não pôde ser lido como planilha do Excel.", 422);
  }
  const { itens, avisos } = lerPlanilhaDeValores(linhas);
  const painel = await linhasDoPainel(await idsTrabalhistas());
  const porCnj = new Map(painel.filter((linha) => linha.cnj).map((linha) => [digitosDoCnj(linha.cnj), linha]));
  let atualizados = 0;
  const semProcesso: string[] = [];
  for (const item of itens) {
    const linha = porCnj.get(item.cnj);
    if (!linha) {
      semProcesso.push(item.cnj);
      continue;
    }
    const entrada: Record<string, unknown> = {};
    if (item.valorMaximo !== null && item.valorMaximo !== linha.negociacao.valorMaximoCliente) entrada.valor_maximo_cliente = item.valorMaximo;
    if (item.observacao && item.observacao !== linha.negociacao.observacoes) {
      entrada.observacoes = linha.negociacao.observacoes ? `${linha.negociacao.observacoes}\n${item.observacao}` : item.observacao;
    }
    if (!Object.keys(entrada).length) continue;
    await salvarNegociacao(linha.processoId, entrada, ator);
    atualizados += 1;
  }
  return { lidos: itens.length, atualizados, semProcesso, avisos };
}
