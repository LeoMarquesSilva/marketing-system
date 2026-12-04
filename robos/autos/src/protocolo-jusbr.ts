/**
 * Mala Direta, fase 2: as regras puras do peticionamento intercorrente no Portal de Serviços do Jus.br, copiadas do
 * código do portal (v1.1.4, lido em 03/12/2026) para o robô mandar à API exatamente o que a tela "nova petição" manda:
 * - o rascunho sai da fase do processo cuja data de distribuição é a da consulta (conversor fromProcesso do portal);
 * - cada arquivo é identificado pelo SHA-1 (hexadecimal minúsculo) dos bytes;
 * - o tipo de cada documento depende da origem dos tipos do tribunal (1 TPU, 2 do tribunal, 3 complemento);
 * - a petição vai inteira em POST /v1/peticoes (rascunho) e em POST /v1/peticoes/protocolar.
 * Nada aqui fala com o portal: protocolo.ts faz os pedidos.
 */

/** Tipo de petição "outras" do portal (ID_TIPO_DOCUMENTO_PETICAO_OUTRAS): o padrão da tela. */
export const TIPO_PETICAO_OUTRAS = 50;
/** Total de arquivos por petição (TAMANHO_MAXIMO_MB do portal). */
export const LIMITE_TOTAL_BYTES = 20 * 1024 * 1024;

export const ORIGEM_TPU = 1;
export const ORIGEM_TRIBUNAL = 2;
export const ORIGEM_COMPLEMENTO = 3;

export interface TipoDeDocumento {
  id: number | string;
  codigo?: string | number | null;
  descricao: string;
}

type Bruto = Record<string, unknown>;
const objeto = (valor: unknown): Bruto | null => (valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Bruto) : null);
const lista = (valor: unknown): unknown[] => (Array.isArray(valor) ? valor : []);

/** Os 14 dígitos (aaaammddhhmmss) da data de distribuição, como o portal manda à API. */
export function numeroDaData(dataHora: unknown): number | null {
  const digitos = (typeof dataHora === "string" ? dataHora : "").replace(/\D/g, "").substring(0, 14);
  return digitos ? Number(digitos) : null;
}

function partesDaData(numero: number): string[] | null {
  const texto = String(numero);
  if (texto.length !== 14) return null;
  return [texto.slice(0, 4), texto.slice(4, 6), texto.slice(6, 8), texto.slice(8, 10), texto.slice(10, 12), texto.slice(12, 14)];
}

/** "distribuidoEm" da petição: "aaaa-mm-dd hh:mm:ss" (função Dt do portal). */
export function distribuidoEm(numero: number | null): string | null {
  const p = numero ? partesDaData(numero) : null;
  return p ? `${p[0]}-${p[1]}-${p[2]} ${p[3]}:${p[4]}:${p[5]}` : null;
}

/** A data de distribuição no filtro de rascunhos (GET /v1/peticoes): "aaaa-mm-ddThh:mm:ss". */
export function dataDoFiltro(numero: number): string | null {
  const p = partesDaData(numero);
  return p ? `${p[0]}-${p[1]}-${p[2]}T${p[3]}:${p[4]}:${p[5]}` : null;
}

/** Uma fase (tramitação) do processo como a API de petição devolve, já com a data de distribuição calculada. */
export interface FaseDaPeticao {
  bruta: Bruto;
  atual: boolean;
  dataDistribuicao: number | null;
}

/** A fase cuja distribuição é a da consulta (a atual usa "distribuicao"; as outras, "distribuicoes"). */
export function faseDaPeticao(processo: Bruto, dataDistribuicao: number): FaseDaPeticao | null {
  const fases: FaseDaPeticao[] = [];
  const atual = objeto(processo.tramitacaoAtual);
  if (atual) fases.push({ bruta: atual, atual: true, dataDistribuicao: numeroDaData(objeto(lista(atual.distribuicao)[0])?.dataHora) });
  for (const fase of lista(processo.tramitacoes)) {
    const bruta = objeto(fase);
    if (bruta) fases.push({ bruta, atual: false, dataDistribuicao: numeroDaData(objeto(lista(bruta.distribuicoes)[0])?.dataHora) });
  }
  return fases.find((fase) => fase.dataDistribuicao === dataDistribuicao) ?? fases.find((fase) => fase.atual) ?? null;
}

/** Uma parte, como o portal converte (fromV2): polo "AT"/"PA", advogados e procuradores com o objeto bruto. */
export function parteDoPortal(parte: Bruto): Bruto {
  const documentos = lista(parte.documentosPrincipais).map(objeto).filter(Boolean) as Bruto[];
  const representantes = lista(parte.representantes).map(objeto).filter(Boolean) as Bruto[];
  return {
    assistenciaJudiciaria: parte.assistenciaJudiciariaGratuita === true,
    modalidadePolo: typeof parte.polo === "string" ? parte.polo.substring(0, 2) : parte.polo,
    pessoa: {
      nome: parte.nome,
      outrosNomes: parte.outrosNomes,
      numeroDocumentoPrincipal: documentos.length ? documentos[0].numero : null,
      modalidadeDocumentoIdentificador: documentos.length ? documentos[0].tipo : null,
    },
    advogados: representantes
      .filter((r) => r.tipoRepresentacao === "ADVOGADO" || r.tipoRepresentacao === "PROCURADOR")
      .map((r) => ({ pessoa: { nome: r.nome }, modalidadeParticipacao: r.tipoRepresentacao, representante: r })),
  };
}

/** Os assuntos: o principal com "nome" (= descrição) e os outros como vieram. */
export function assuntosDoPortal(fase: Bruto): unknown[] {
  const assunto = lista(fase.assunto);
  if (!assunto.length) return [];
  const principal = objeto(assunto[0]) ?? {};
  return [{ ...principal, nome: principal.descricao }, ...lista(fase.outrosAssuntos)];
}

export interface DocumentoDaPeticao {
  id: null;
  hash: string;
  base64: null;
  file: Record<string, never>;
  descricao: string;
  idTipoDocumento: number | string;
  nomeTipoDocumento: string;
  idOrigemTipoDocumento: string;
  mimeType: string;
  nome: string;
  ordem: number;
  principal: boolean;
  sigiloso: boolean;
  tamanho: number;
  url: null;
}

/** "descricao" do documento: o nome do arquivo sem a extensão (o portal exige 3 letras ou mais). */
export function descricaoDoArquivo(nome: string): string {
  const semExtensao = nome.replace(/\.[^.]+$/, "").trim();
  return semExtensao.length >= 3 ? semExtensao.slice(0, 250) : `${semExtensao || "Documento"} - anexo`.slice(0, 250);
}

/** O corpo de POST /v1/documentos/{numeroProcesso}/upload/url (createDocumentData do portal). */
export function pedidoDeUpload(documento: DocumentoDaPeticao): Bruto {
  return {
    id: documento.id,
    idTipoDocumento: String(documento.idTipoDocumento),
    nomeTipoDocumento: documento.nomeTipoDocumento,
    idOrigemTipoDocumento: documento.idOrigemTipoDocumento,
    mimeType: documento.mimeType,
    nome: documento.nome,
    ordem: documento.ordem,
    principal: documento.principal,
    sigiloso: documento.sigiloso,
    tamanho: documento.tamanho,
    descricao: documento.descricao,
    hash: documento.hash,
    file: {},
  };
}

/** O que a configuração do tribunal (GET /v1/tribunal/listar?jtrTribunal=) diz sobre os tipos e formulários. */
export interface TiposDoTribunal {
  origem: number;
  principal: TipoDeDocumento[];
  anexos: TipoDeDocumento[];
  /** Tipo do anexo que a tela já deixa escolhido (origem 3: o de código "401"). */
  anexoPadrao: TipoDeDocumento | null;
  /** Formulários próprios do tribunal na petição intercorrente: o robô não preenche. */
  formularios: { descricao: string; estrutura: string }[];
}

const comoTipo = (bruto: Bruto, descricao: unknown): TipoDeDocumento | null =>
  bruto.id !== undefined && bruto.id !== null && typeof descricao === "string" ? { id: bruto.id as number | string, codigo: (bruto.codigo as string | number | null) ?? null, descricao: descricao.trim() } : null;

/**
 * Os tipos de documento que a tela ofereceria para a peça (principal) e os anexos, pela origem do tribunal:
 * 1 TPU (GET /v1/tpu/tipoDocumentos), 2 lista do próprio tribunal, 3 o catálogo do portal (GET /v1/tipo/documento).
 */
export function tiposDoTribunal(tribunal: Bruto, catalogo: unknown[], tpu: unknown[] | null): TiposDoTribunal {
  const origem = Number(objeto(tribunal.origemTipoDocumento)?.id ?? ORIGEM_COMPLEMENTO);
  const doCatalogo = tiposDoCatalogo(catalogo);
  const funcionalidade = lista(tribunal.tribunalFuncionalidade)
    .map(objeto)
    .find((f) => objeto(f?.funcionalidades)?.codigo === "PETICAO_INTERCORRENTE");
  const formularios = lista(funcionalidade?.tribunalFormularioFuncionalidades)
    .map((f) => objeto(objeto(f)?.formularioDinamico))
    .filter(Boolean)
    .map((f) => ({ descricao: String(f!.descricao ?? f!.sessao ?? "formulário"), estrutura: String(f!.estrutura ?? "") }));

  if (origem === ORIGEM_TPU) {
    const tipos = (tpu ?? [])
      .map((t) => objeto(t))
      .filter((t): t is Bruto => Boolean(t) && t!.cod_item !== undefined && typeof t!.nome === "string")
      .map((t) => ({ id: t.cod_item as number | string, codigo: t.cod_item as number | string, descricao: String(t.nome).trim() }));
    return { origem, principal: tipos, anexos: tipos, anexoPadrao: null, formularios };
  }
  if (origem === ORIGEM_TRIBUNAL) {
    const doTribunal = lista(tribunal.tribunalTipoDocumentos)
      .map(objeto)
      .filter((t): t is Bruto => Boolean(t))
      .filter((t) => !objeto(t.funcionalidade) || objeto(t.funcionalidade)?.codigo === "PETICAO_INTERCORRENTE");
    const de = (tipos: number[]) => doTribunal.filter((t) => tipos.includes(Number(t.tipo))).map((t) => comoTipo(t, t.nomeDocumento)).filter(Boolean) as TipoDeDocumento[];
    // Justiça do Trabalho (TRT3, visto em 04/12): os 165 tipos vêm todos como de peça, e os de anexo se chamam
    // "ANEXO …" (ANEXO Documento Diverso, ANEXO Substabelecimento sem Reserva de Poderes…). Nunca vão na peça; sem
    // lista própria de anexos, são eles os tipos dos anexos (o protocolo 2026-4-000000019798 passou assim).
    // TJES, TJPA e TRF4 (mapa de 04/12) também só têm a lista da peça, sem "ANEXO …": os anexos usam a mesma lista.
    const principal = de([1, 3]);
    const anexos = de([2, 3]);
    const deAnexo = (t: TipoDeDocumento) => PREFIXO_ANEXO.test(semAcento(t.descricao));
    const comPrefixo = principal.filter(deAnexo);
    const semPrefixo = principal.filter((t) => !deAnexo(t));
    return { origem, principal: semPrefixo, anexos: anexos.length ? anexos : comPrefixo.length ? comPrefixo : semPrefixo, anexoPadrao: null, formularios };
  }
  return { origem, principal: doCatalogo, anexos: doCatalogo, anexoPadrao: doCatalogo.find((t) => String(t.codigo) === "401") ?? null, formularios };
}

const semAcento = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** "ANEXO Documento Diverso": tipo de anexo na lista da Justiça do Trabalho. */
const PREFIXO_ANEXO = /^anexo\s+/;

/**
 * O primeiro tipo da lista que atende a uma das preferências (na ordem): id exato ou expressão sobre a descrição
 * (sem acento, minúscula e sem o "ANEXO " da Justiça do Trabalho).
 */
export function escolherTipo(tipos: TipoDeDocumento[], preferencias: (number | RegExp)[]): TipoDeDocumento | null {
  for (const preferencia of preferencias) {
    const achado =
      typeof preferencia === "number"
        ? tipos.find((t) => Number(t.id) === preferencia)
        : tipos.find((t) => preferencia.test(semAcento(t.descricao).replace(PREFIXO_ANEXO, "")));
    if (achado) return achado;
  }
  return null;
}

/** Tipos genéricos de anexo, se o nome do arquivo não sugerir um tipo próprio e a tela não tiver um padrão. */
/**
 * Renúncia ao mandato. Nunca só "renúncia": há "Renúncia de prazo" (TJES), "Renúncia ao prazo" e "Renúncia ao direito
 * sobre o qual se funda a ação" nas listas (mapa de 04/12).
 */
const RENUNCIA_DE_MANDATO = /^renuncia de (mandato|poderes|procuracao)/;

const ANEXO_GENERICO: RegExp[] = [/^documento de comprovacao/, /^outros documentos/, /^documento diverso/, /^documentos? diversos?/, /^outros/, /^documento$/];

/**
 * O que o nome do anexo sugere (substabelecimento, procuração…): vale antes do padrão da tela. Substabelecimento
 * com ou sem reserva só pelo nome do arquivo ("SUBS SEM RESERVA.pdf"): sem isso, só o tipo que não diz qual é (a
 * lista do TRT só tem os dois, e aí o anexo fica com o genérico, nunca com um chute).
 */
export function preferenciasDoAnexo(nome: string): RegExp[] {
  const n = semAcento(nome);
  const especificas: RegExp[] = [];
  if (/subs/.test(n)) {
    // Também no meio do nome: "Procuração/Substabelecimento sem reserva de poderes" (TJES).
    if (/sem[\W_]*reserva/.test(n)) especificas.push(/^substabelecimento sem reserva/, /substabelecimento sem reserva/);
    else if (/com[\W_]*reserva/.test(n)) especificas.push(/^substabelecimento com reserva/, /substabelecimento com reserva/);
    especificas.push(/^substabelecimento$/);
  }
  // "PROCURAÇÃO RÉU" (TJRS) e "PROCURAÇÃO AUTOR" (TJTO) dependem do lado do cliente: pelo nome do arquivo, nunca.
  if (/procura/.test(n)) especificas.push(/^procuracao(?!.*\b(autor|reu|requerente|requerido|recorrente|recorrido)\b)/, /instrumento de procuracao/);
  if (/renuncia/.test(n)) especificas.push(/renuncia de (mandato|poderes|procuracao)/);
  // Uma preferência por vez: numa lista com os dois, "contrato social" não pode virar "Estatuto" (TRT1, TJ da TPU).
  if (/estatuto/.test(n)) especificas.push(/^estatuto/, /^contrato social/, /^ato constitutivo/);
  else if (/contrato|social/.test(n)) especificas.push(/^contrato social/, /^ato constitutivo/, /^estatuto/);
  return especificas;
}

/** O tipo de um anexo: o que o nome sugere, senão o padrão da tela (código 401), senão um genérico. */
export function tipoDoAnexo(nome: string, tipos: TiposDoTribunal): TipoDeDocumento | null {
  return escolherTipo(tipos.anexos, preferenciasDoAnexo(nome)) ?? tipos.anexoPadrao ?? escolherTipo(tipos.anexos, ANEXO_GENERICO);
}

/** O CNJ com a máscara (0000000-00.0000.0.00.0000), como a lista "Minhas petições" pede. */
export function cnjComMascara(cnj: string): string {
  const d = cnj.replace(/\D/g, "");
  return d.length === 20 ? d.replace(/(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})/, "$1-$2.$3.$4.$5.$6") : cnj;
}

/** A lista de tipos de documento do portal no formato do robô. */
export function tiposDoCatalogo(catalogo: unknown[]): TipoDeDocumento[] {
  return catalogo.map((t) => (objeto(t) ? comoTipo(objeto(t)!, objeto(t)!.descricao) : null)).filter(Boolean) as TipoDeDocumento[];
}

/** O tipo da petição ("Juntada de Petição de") pelo tipo da mala: renúncia e substabelecimento, se o catálogo tiver. */
export function preferenciasDaPeticao(tipoDaMala: string): (number | RegExp)[] {
  const t = semAcento(tipoDaMala);
  if (t.includes("renuncia")) return [RENUNCIA_DE_MANDATO, TIPO_PETICAO_OUTRAS];
  if (t.includes("subs")) return [/^substabelecimento/, TIPO_PETICAO_OUTRAS];
  return [TIPO_PETICAO_OUTRAS];
}

/**
 * O que o tipo da mala pede para a peça numa lista própria do tribunal: o tipo do próprio ato, antes do genérico.
 * No TRT3: "Apresentação de Renúncia de Procuração/Substabelecimento" e "Apresentação de Substabelecimento com/sem
 * Reserva de Poderes" (com ou sem, só se o modelo disser).
 */
function pecaDaMala(tipoDaMala: string): RegExp[] {
  const t = semAcento(tipoDaMala);
  if (t.includes("renuncia")) return [RENUNCIA_DE_MANDATO, /renuncia de (mandato|poderes|procuracao)/, /^apresentacao de renuncia de (mandato|poderes|procuracao)/];
  if (t.includes("subs")) {
    const variante = /sem reserva/.test(t) ? "sem" : /com reserva/.test(t) ? "com" : null;
    return [
      ...(variante ? [new RegExp(`^substabelecimento ${variante} reserva`), new RegExp(`^apresentacao de substabelecimento ${variante} reserva`)] : []),
      /^substabelecimento$/,
      /^apresentacao de substabelecimento$/,
    ];
  }
  return [];
}

/**
 * O tipo da peça principal. Na origem 3 a tela o amarra ao tipo da petição. Na 1 (TPU) e na 2 (lista do tribunal) a
 * tela não escolhe nada, quem escolhe é a pessoa: o mesmo nome do tipo da petição, o do ato (renúncia,
 * substabelecimento), "Petição" e, por último, "Manifestação" (o genérico da Justiça do Trabalho). Nunca pelo id:
 * ali os ids são do tribunal, e o 50 do catálogo pegaria um tipo qualquer.
 */
export function preferenciasDaPeca(origem: number, tipoDaPeticao: TipoDeDocumento, tipoDaMala = ""): (number | RegExp)[] {
  if (origem === ORIGEM_COMPLEMENTO) return [Number(tipoDaPeticao.id)];
  return [
    new RegExp(`^${semAcento(tipoDaPeticao.descricao).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
    ...pecaDaMala(tipoDaMala),
    /^peticao$/,
    /^peticao (intercorrente|simples|avulsa)/,
    /^peticao/,
    /^manifestacao$/,
    /^manifestacao/,
  ];
}

/** Quantos tipos a configuração do tribunal tem por "tipo" (1 peça, 2 anexo, 3 os dois) e funcionalidade: para o detalhe. */
export function contagemDosTiposDoTribunal(tribunal: Bruto): Record<string, number> {
  const contagem: Record<string, number> = {};
  for (const t of lista(tribunal.tribunalTipoDocumentos).map(objeto)) {
    if (!t) continue;
    const chave = `tipo ${String(t.tipo ?? "-")} · ${String(objeto(t.funcionalidade)?.codigo ?? "sem funcionalidade")}`;
    contagem[chave] = (contagem[chave] ?? 0) + 1;
  }
  return contagem;
}

/** Os nomes de uma lista de tipos, em ordem alfabética, para conferir quando nenhum serve (vai no detalhe do protocolo). */
export function nomesDosTipos(tipos: TipoDeDocumento[], limite = 400): string[] {
  return [...new Set(tipos.map((t) => t.descricao))].sort((a, b) => a.localeCompare(b, "pt-BR")).slice(0, limite);
}

export interface DadosDaPeticao {
  processo: Bruto;
  fase: FaseDaPeticao;
  idTipoDocumento: number | string;
  documentos: DocumentoDaPeticao[];
  formularios: { estrutura: string }[];
}

/** O objeto da petição nova, como inicializarDadosPeticao + prepararPeticao do portal montam. */
export function peticaoNova({ processo, fase, idTipoDocumento, documentos, formularios }: DadosDaPeticao): Bruto {
  const f = fase.bruta;
  const distribuicao = objeto(lista(fase.atual ? f.distribuicao : f.distribuicoes)[0]);
  const orgao = objeto(lista(distribuicao?.orgaoJulgador)[0]);
  const grau = objeto(f.grau);
  const tribunal = objeto(f.tribunal);
  const classe = objeto(lista(f.classe)[0]);
  const sigiloso = Number(processo.nivelSigilo ?? 0) > 0;
  const partes = lista(f.partes)
    .map(objeto)
    .filter((p): p is Bruto => Boolean(p))
    .map(parteDoPortal);
  return {
    id: null,
    numeroProcesso: processo.numeroProcesso,
    distribuidoEm: distribuidoEm(fase.dataDistribuicao),
    codigoClasseProcessual: classe ? classe.codigo : null,
    codOrgaoJulgadorCorporativo: orgao ? orgao.id : null,
    nomeOrgaoJulgadorCorporativo: orgao ? orgao.nome : null,
    peticaoAssuntos: assuntosDoPortal(f),
    peticaoDocumentos: documentos.map((documento) => ({ documento: { ...documento, sigiloso: sigiloso || documento.sigiloso } })),
    peticaoPartes: partes,
    sigiloso: sigiloso ? "sim" : "nao",
    siglaGrau: grau ? grau.sigla : null,
    siglaTribunal: tribunal?.sigla,
    jtrTribunal: tribunal?.jtr,
    tipo: "A",
    valorCausa: f.valorAcao,
    numeroGrau: grau ? String(grau.numero) : null,
    idTipoDocumento,
    idFonteDadosCodex: f.idFonteDadosCodex ?? null,
    idOrigemTramitacao: f.idOrigem ?? null,
    peticaoDadosComplementares: formularios.map((formulario) => ({ id: null, jsonEstrutura: formulario.estrutura, jsonValores: "{}" })),
  };
}

/** Situações de uma petição no portal. */
export const SITUACOES: Record<string, string> = {
  EE: "em elaboração",
  AJ: "aguardando juntada",
  J: "juntada",
  RT: "recusada pelo tribunal",
  AD: "AD",
  D: "D",
};

/** Uma petição da lista (minhas-peticoes ou GET /v1/peticoes): id, situação, número do recibo e o recado do tribunal. */
export interface PeticaoListada {
  id: string;
  situacao: string | null;
  numeroRecibo: string | null;
  mensagemTribunal: string | null;
}

export function peticaoListada(bruto: unknown): PeticaoListada | null {
  const p = objeto(bruto);
  if (!p || p.id === undefined || p.id === null) return null;
  const situacao = objeto(p.situacao)?.codigo ?? (typeof p.situacao === "string" ? p.situacao : typeof p.status === "string" ? p.status : null);
  return {
    id: String(p.id),
    situacao: typeof situacao === "string" ? situacao : null,
    numeroRecibo: p.numeroReciboCnj ? String(p.numeroReciboCnj) : p.nroProtocolo ? String(p.nroProtocolo) : null,
    mensagemTribunal: typeof p.mensagemTribunal === "string" && p.mensagemTribunal.trim() ? p.mensagemTribunal.trim().slice(0, 400) : null,
  };
}

/** As petições de uma página ({content: [...]}, {dadosResposta: {content}} ou lista simples). */
export function peticoesDaPagina(corpo: unknown): PeticaoListada[] {
  const c = objeto(corpo);
  const itens = Array.isArray(corpo) ? corpo : lista(c?.content).length ? lista(c?.content) : lista(objeto(c?.dadosResposta)?.content).length ? lista(objeto(c?.dadosResposta)?.content) : lista(c?.dadosResposta);
  return itens.map(peticaoListada).filter((p): p is PeticaoListada => Boolean(p));
}

/** O recibo (GET /v1/peticoes/{id}/recibo): o PDF vem em base64 ou num link; o número do protocolo vem junto. */
export function reciboDaResposta(corpo: unknown): { base64: string | null; url: string | null; numero: string | null } {
  const c = objeto(corpo) ?? {};
  const dados = objeto(c.dadosResposta) ?? c;
  const base64 = typeof dados.base64 === "string" && dados.base64.length > 100 ? dados.base64.replace(/^data:[^,]*,/, "") : null;
  const url = typeof dados.url === "string" && /^https:\/\//.test(dados.url) ? dados.url : null;
  const numero = dados.nroProtocolo ?? dados.numeroProtocolo ?? dados.numeroReciboCnj ?? null;
  return { base64, url, numero: numero === null || numero === undefined || numero === "" ? null : String(numero) };
}

/** A mensagem de erro do portal ({message} ou {mensagem}), curta e sem quebras. */
export function mensagemDoPortal(corpo: unknown, status: number): string {
  const c = objeto(corpo);
  const texto = [c?.message, c?.mensagem, objeto(c?.erro)?.mensagem, c?.error].find((v) => typeof v === "string" && v.trim());
  return `${status}${texto ? `: ${String(texto).replace(/\s+/g, " ").trim().slice(0, 300)}` : ""}`;
}
