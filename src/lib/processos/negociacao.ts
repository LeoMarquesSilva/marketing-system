import { ProcessosError } from "./errors";
import type { PoloParte } from "./types";

/**
 * Negociação de acordo nos processos trabalhistas (o cliente é a reclamada), na parte que não depende de banco:
 * status, o e-mail padrão de pretensão para acordo, o agrupamento por advogado do reclamante, o .eml de
 * rascunho e a leitura da planilha que o cliente devolve com o valor máximo.
 */

export type StatusNegociacao = "a_enviar" | "enviado" | "respondido" | "proposta_recebida" | "contraproposta" | "acordo_fechado" | "sem_interesse";

export const STATUS_NEGOCIACAO: { valor: StatusNegociacao; rotulo: string }[] = [
  { valor: "a_enviar", rotulo: "A enviar" },
  { valor: "enviado", rotulo: "Enviado" },
  { valor: "respondido", rotulo: "Respondido" },
  { valor: "proposta_recebida", rotulo: "Proposta recebida" },
  { valor: "contraproposta", rotulo: "Contraproposta" },
  { valor: "acordo_fechado", rotulo: "Acordo fechado" },
  { valor: "sem_interesse", rotulo: "Sem interesse" },
];

export function rotuloDoStatus(status: string): string {
  return STATUS_NEGOCIACAO.find((item) => item.valor === status)?.rotulo ?? status;
}

export function ehStatusNegociacao(valor: unknown): valor is StatusNegociacao {
  return STATUS_NEGOCIACAO.some((item) => item.valor === valor);
}

export interface Advogado {
  nome: string;
  oab: string | null;
  emails: string[];
  /**
   * Sugestões da leitura dos autos ainda não aprovadas que trazem este advogado (vazio: já está no cadastro).
   * Aprovar inclui o advogado nas partes do processo.
   */
  sugestaoIds?: string[];
}

export interface Negociacao {
  id: string | null;
  status: StatusNegociacao;
  enviadoEm: string | null;
  respondidoEm: string | null;
  propostaValor: number | null;
  propostaCondicoes: string | null;
  contrapropostaValor: number | null;
  contrapropostaCondicoes: string | null;
  acordoValor: number | null;
  acordoCondicoes: string | null;
  valorMaximoCliente: number | null;
  valorMaximoEm: string | null;
  observacoes: string | null;
  atualizadoPorNome: string | null;
  atualizadoEm: string | null;
  /** O processo está na esteira de acordos (a advogada o escolheu na Carteira ou na ficha). */
  emAcordos: boolean;
  incluidoEm: string | null;
  incluidoPorNome: string | null;
}

export function negociacaoNova(): Negociacao {
  return {
    id: null,
    status: "a_enviar",
    enviadoEm: null,
    respondidoEm: null,
    propostaValor: null,
    propostaCondicoes: null,
    contrapropostaValor: null,
    contrapropostaCondicoes: null,
    acordoValor: null,
    acordoCondicoes: null,
    valorMaximoCliente: null,
    valorMaximoEm: null,
    observacoes: null,
    atualizadoPorNome: null,
    atualizadoEm: null,
    emAcordos: false,
    incluidoEm: null,
    incluidoPorNome: null,
  };
}

/**
 * As etapas da esteira de acordos, na ordem: preparar e enviar o e-mail; esperar a resposta; negociar (resposta,
 * proposta, contraproposta); encerrado (acordo fechado ou sem interesse).
 */
export type EtapaDoAcordo = "preparar" | "aguardando" | "negociando" | "encerrado";

export const ETAPAS_DO_ACORDO: { valor: EtapaDoAcordo; rotulo: string; descricao: string }[] = [
  { valor: "preparar", rotulo: "Preparar e enviar", descricao: "Confira o advogado do reclamante, escolha os processos dele e envie o e-mail." },
  { valor: "aguardando", rotulo: "Aguardando resposta", descricao: "E-mail enviado: as respostas entram sozinhas (ou em Conferir respostas)." },
  { valor: "negociando", rotulo: "Em negociação", descricao: "O advogado respondeu: registre a proposta, a contraproposta e o valor máximo do cliente." },
  { valor: "encerrado", rotulo: "Encerrados", descricao: "Acordo fechado ou sem interesse." },
];

export function etapaDoAcordo(status: StatusNegociacao): EtapaDoAcordo {
  if (status === "a_enviar") return "preparar";
  if (status === "enviado") return "aguardando";
  if (status === "acordo_fechado" || status === "sem_interesse") return "encerrado";
  return "negociando";
}

export function rotuloDaEtapa(etapa: EtapaDoAcordo): string {
  return ETAPAS_DO_ACORDO.find((item) => item.valor === etapa)?.rotulo ?? etapa;
}

export interface EventoNegociacao {
  id: string;
  tipo: string;
  descricao: string;
  valor: number | null;
  para: string[];
  cc: string[];
  remetente: string | null;
  assunto: string | null;
  /** Texto do e-mail (enviado ou recebido). */
  corpo: string | null;
  autor: string | null;
  quando: string;
  /** E-mail da conversa no Microsoft 365: a caixa dela, o id da mensagem (para responder) e quando saiu ou chegou. */
  caixa: string | null;
  mensagemId: string | null;
  mensagemEm: string | null;
}

/** Os e-mails da negociação, do mais antigo ao mais novo (a conversa, como no Outlook). */
export function conversaDosEventos(eventos: EventoNegociacao[]): EventoNegociacao[] {
  return eventos
    .filter((evento) => evento.tipo === "email_enviado" || evento.tipo === "email_recebido" || evento.tipo === "email_rascunho")
    .sort((a, b) => (a.mensagemEm ?? a.quando).localeCompare(b.mensagemEm ?? b.quando));
}

/** "Assunto" → "RE: Assunto" (sem repetir o RE). */
export function assuntoDeResposta(assunto: string | null | undefined): string {
  const limpo = (assunto ?? "").trim();
  return /^(re|res|resp)\s*:/i.test(limpo) ? limpo : `RE: ${limpo}`;
}

/**
 * Para quem vai a resposta a um e-mail da conversa: o autor dele e quem estava em "Para" (sem a própria caixa); em
 * cópia, o Cc dele mais a cópia padrão, sem repetir quem já está em "Para".
 */
export function destinatariosDaResposta(evento: Pick<EventoNegociacao, "tipo" | "remetente" | "para" | "cc">, caixa: string | null, ccPadrao: string[] = []): { para: string[]; cc: string[] } {
  const propria = (caixa ?? "").trim().toLowerCase();
  const limpar = (lista: (string | null | undefined)[]) => [...new Set(lista.map((item) => (item ?? "").trim().toLowerCase()).filter((item) => item && item !== propria))];
  const para = evento.tipo === "email_recebido" ? limpar([evento.remetente, ...evento.para]) : limpar(evento.para);
  const cc = limpar([...evento.cc, ...ccPadrao]).filter((item) => !para.includes(item));
  return { para, cc };
}

/** O Cc do e-mail com a cópia obrigatória (a equipe, de Envio) junto, sem repetir e sem quem já está em Para. */
export function comCopiaObrigatoria(para: string[], cc: string[], sempre: string[]): string[] {
  const destino = new Set(para.map((item) => item.toLowerCase()));
  return [...new Set([...sempre, ...cc].map((item) => item.trim().toLowerCase()).filter(Boolean))].filter((item) => !destino.has(item));
}

/** Uma linha do painel: o processo, o reclamante, os advogados dele, o risco e a negociação. */
export interface LinhaNegociacao {
  processoId: string;
  ci: string | null;
  cnj: string | null;
  cliente: string | null;
  grupoCliente: string | null;
  reclamante: string | null;
  advogadoResponsavel: string | null;
  fase: string | null;
  advogados: Advogado[];
  riscoValor: number | null;
  riscoReflexos: number | null;
  riscoTotal: number | null;
  negociacao: Negociacao;
  /** Dados do processo para negociar (a capa): ação, vara, comarca, distribuição, valor da ação, situação. */
  capa?: CapaDaNegociacao;
}

export interface CapaDaNegociacao {
  acao: string | null;
  situacao: string | null;
  orgaoJulgador: string | null;
  comarca: string | null;
  cidade: string | null;
  uf: string | null;
  dataDistribuicao: string | null;
  dataCitacao: string | null;
  valorAcao: number | null;
}

/* ------------------------------------------------------------ e-mail */

/** "Empresa Exemplo Comércio Ltda" → "EMPRESA EXEMPLO COMÉRCIO LTDA." */
export function nomeDaEmpresa(cliente: string | null | undefined): string {
  const nome = (cliente ?? "").replace(/\s+/g, " ").trim().toLocaleUpperCase("pt-BR");
  if (!nome) return "";
  // Tipo societário abreviado leva ponto, como no papel timbrado ("LTDA.", "S.A.").
  return /\b(LTDA|EIRELI|EPP|ME|S\/A|S\.A|CIA)$/.test(nome) ? `${nome}.` : nome;
}

/** "a, b e c". */
export function listaPorExtenso(itens: string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/** Saudação pela hora em Brasília: bom dia até 12h, boa tarde até 18h, boa noite depois. */
export function saudacaoPelaHora(agora: Date = new Date()): string {
  const hora = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(agora));
  return hora < 12 ? "bom dia" : hora < 18 ? "boa tarde" : "boa noite";
}

export interface EmailDeAcordo {
  assunto: string;
  texto: string;
}

/**
 * O e-mail padrão de pretensão para acordo. Com um processo, o texto da equipe; com vários do mesmo advogado,
 * os números em lista ("Procs. nº A, B e C") e o pedido da pretensão de cada processo. O nome da empresa vem do
 * cliente do processo; a assinatura, de quem envia.
 */
export function montarEmailDeAcordo(params: { empresa: string; processos: string[]; saudacao?: string; assinatura?: string | null }): EmailDeAcordo {
  const empresa = nomeDaEmpresa(params.empresa);
  if (!empresa) throw new ProcessosError("O processo não tem o cliente no cadastro: o e-mail precisa do nome da empresa.", 400);
  const numeros = [...new Set(params.processos.map((item) => item.trim()).filter(Boolean))];
  if (!numeros.length) throw new ProcessosError("Escolha ao menos um processo para o e-mail.", 400);
  const varios = numeros.length > 1;
  const saudacao = (params.saudacao ?? "boa tarde").trim();
  const assunto = `Pretensão para acordo - ${varios ? "Procs." : "Proc."} nº ${listaPorExtenso(numeros)} - ${empresa}`;
  const corpo = [
    `Prezados, ${saudacao}.`,
    "",
    varios
      ? `Na qualidade de advogada da empresa ${empresa}, entro em contato para verificar eventual interesse na composição amigável nos processos nº ${listaPorExtenso(numeros)}.`
      : `Na qualidade de advogada da empresa ${empresa}, entro em contato para verificar eventual interesse na composição amigável no processo nº ${numeros[0]}.`,
    "",
    varios
      ? "Em caso positivo, solicito, por gentileza, o encaminhamento da pretensão de acordo de cada processo, indicando o valor e as condições de pagamento pretendidas, para que possamos submetê-las à análise da empresa."
      : "Em caso positivo, solicito, por gentileza, o encaminhamento da pretensão de acordo, indicando o valor e as condições de pagamento pretendidas, para que possamos submetê-la à análise da empresa.",
    "",
    "Aguardo retorno.",
    "",
    "Atenciosamente,",
    ...(params.assinatura?.trim() ? [params.assinatura.trim()] : []),
  ];
  return { assunto, texto: corpo.join("\n") };
}

function escaparHtml(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Texto simples → HTML do corpo (parágrafos e quebras), para o Outlook mostrar como foi escrito. */
export function textoParaHtml(texto: string): string {
  const paragrafos = texto.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return `<div style="font-family: Calibri, Arial, sans-serif; font-size: 11pt;">${paragrafos.map((paragrafo) => `<p>${escaparHtml(paragrafo).replace(/\n/g, "<br>")}</p>`).join("")}</div>`;
}

/** Imagem da assinatura cadastrada em Envio (o Graph não entrega a assinatura do Outlook). */
export interface ImagemDaAssinatura {
  nome: string;
  tipo: string;
  /** Conteúdo em base64, sem o prefixo `data:`. */
  base64: string;
}

/** O HTML do e-mail refere a imagem da assinatura por este Content-ID. */
export const CID_DA_ASSINATURA = "assinatura-acordo";
export const TIPOS_DA_IMAGEM_DA_ASSINATURA = ["image/png", "image/jpeg", "image/gif"];
/** Tamanho máximo da imagem da assinatura (bytes). */
export const IMAGEM_DA_ASSINATURA_MAXIMA = 300 * 1024;

/** Imagem embutida no e-mail (referida no HTML por `cid:<contentId>`). */
export interface ImagemEmbutida extends ImagemDaAssinatura {
  contentId: string;
}

/**
 * A assinatura que vai no fim do e-mail: o bloco HTML (com as imagens por cid:) e as imagens. Vem do Outlook (a
 * assinatura do último e-mail enviado pela caixa) ou, sem ela, da imagem escolhida em Envio.
 */
export interface AssinaturaDoEmail {
  origem: "outlook" | "imagem";
  html: string;
  imagens: ImagemEmbutida[];
  /** Outlook: quando saiu o e-mail de onde a assinatura foi tirada. */
  mensagemEm: string | null;
}

/** A imagem escolhida em Envio como assinatura. */
export function assinaturaDaImagem(imagem: ImagemDaAssinatura | null | undefined): AssinaturaDoEmail | null {
  if (!imagem) return null;
  return {
    origem: "imagem",
    html: `<p><img src="cid:${CID_DA_ASSINATURA}" alt="Assinatura" style="max-width: 600px; height: auto;"></p>`,
    imagens: [{ ...imagem, contentId: CID_DA_ASSINATURA }],
    mensagemEm: null,
  };
}

/** Corpo do e-mail: o texto e, no fim, a assinatura (quando houver). */
export function htmlDoEmail(texto: string, assinatura?: AssinaturaDoEmail | null): string {
  const corpo = textoParaHtml(texto);
  return assinatura?.html ? `${corpo}<div>${assinatura.html}</div>` : corpo;
}

/** O HTML da assinatura com as imagens em data: (para a prévia na tela). */
export function htmlComImagens(assinatura: Pick<AssinaturaDoEmail, "html" | "imagens">): string {
  let html = assinatura.html;
  for (const imagem of assinatura.imagens) html = html.split(`cid:${imagem.contentId}`).join(`data:${imagem.tipo};base64,${imagem.base64}`);
  return html;
}

/** Tira do HTML o que não vai num e-mail: scripts, estilos de página, eventos (on…) e links javascript:. */
export function limparHtml(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|iframe|object|embed|form|meta|link)[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, "$1=$2#$2");
}

/** Onde começa o e-mail citado (resposta ou encaminhamento): a assinatura de quem escreveu fica antes disso. */
const INICIO_DA_CITACAO = [
  /<div\b[^>]*\bid\s*=\s*["']?(x_)?divRplyFwdMsg/i,
  /<div\b[^>]*\bid\s*=\s*["']?(x_)?appendonsend/i,
  /<div\b[^>]*\bid\s*=\s*["']?(x_)?mail-editor-reference-message-container/i,
  /<hr\b[^>]*\b(id\s*=\s*["']?stopSpelling|tabindex)/i,
  /<blockquote\b/i,
  /<div\b[^>]*class\s*=\s*["'][^"']*(gmail_quote|OutlookMessageHeader)/i,
  /<div\b[^>]*style\s*=\s*["'][^"']*border-top\s*:\s*solid\s*#?E1E1E1/i,
];

/** O que a pessoa escreveu, sem o e-mail citado embaixo. */
function semCitacao(html: string): string {
  const posicoes = INICIO_DA_CITACAO.map((padrao) => html.search(padrao)).filter((posicao) => posicao > 0);
  return posicoes.length ? html.slice(0, Math.min(...posicoes)) : html;
}

/** O elemento inteiro (com o que tem dentro) que começa em `inicio`, contando as tags do mesmo nome. */
function elementoInteiro(html: string, inicio: number, nome: string): string | null {
  const tag = new RegExp(`<\\/?${nome}\\b[^>]*>`, "gi");
  tag.lastIndex = inicio;
  let nivel = 0;
  for (let achado = tag.exec(html); achado; achado = tag.exec(html)) {
    nivel += achado[0].startsWith("</") ? -1 : 1;
    if (nivel === 0) return html.slice(inicio, achado.index + achado[0].length);
  }
  return null;
}

/** Imagem que é da assinatura pelo nome: "signature"/"assinatura" no cid, no alt, no title, no id ou no nome do arquivo. */
const IMAGEM_DE_ASSINATURA = /<img\b[^>]*(signature|assinatura)[^>]*>/gi;
const FECHO = /\b(atenciosamente|att\.?|abra[cç]os|cordialmente|obrigad[oa]|sauda[cç][oõ]es|regards|best)\s*[,.!]?\s*(<|$)/gi;

/**
 * A assinatura num e-mail enviado pelo Outlook, só no que a pessoa escreveu (sem o e-mail citado):
 * 1. o bloco que o Outlook marca como assinatura (`id="Signature"` do Outlook novo e da web; `_MailAutoSig` do clássico);
 * 2. as imagens de assinatura pelo nome ("signature"/"assinatura");
 * 3. as imagens depois do fecho ("Atenciosamente", "Att"…).
 * Devolve o HTML limpo e os cids das imagens embutidas que ele usa.
 */
export function extrairAssinaturaDoHtml(html: string): { html: string; cids: string[] } | null {
  const escrito = semCitacao(html);
  let bloco: string | null = null;

  const marcado = escrito.search(/<div\b[^>]*\bid\s*=\s*["']?(x_)?Signature["'\s>]/i);
  if (marcado >= 0) bloco = elementoInteiro(escrito, marcado, "div");

  if (!bloco) {
    const classico = escrito.search(/<a\b[^>]*\bname\s*=\s*["']?_MailAutoSig/i);
    if (classico >= 0) {
      const paragrafo = escrito.lastIndexOf("<p", classico);
      bloco = escrito.slice(paragrafo >= 0 ? paragrafo : classico).replace(/<\/(body|html)>[\s\S]*$/i, "");
    }
  }

  if (!bloco) {
    const pelasImagens = [...escrito.matchAll(IMAGEM_DE_ASSINATURA)].map((item) => item[0]);
    if (pelasImagens.length) bloco = `<p>${pelasImagens.join("<br>")}</p>`;
  }

  if (!bloco) {
    const fechos = [...escrito.matchAll(FECHO)];
    const depois = fechos.length ? escrito.slice((fechos[fechos.length - 1].index ?? 0) + fechos[fechos.length - 1][0].length) : "";
    const imagens = [...depois.matchAll(/<img\b[^>]*>/gi)].map((item) => item[0]).slice(-4);
    if (imagens.length) bloco = `<p>${imagens.join("<br>")}</p>`;
  }

  if (!bloco) return null;
  const limpo = limparHtml(bloco);
  const cids = [...new Set([...limpo.matchAll(/cid:([^"'\s>)]+)/gi)].map((item) => item[1]))];
  const temImagem = /<img\b/i.test(limpo);
  if (!limpo.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim() && !temImagem) return null;
  return { html: limpo, cids };
}

/** O que a busca da assinatura viu num e-mail (para explicar quando não acha). */
export function resumoDoHtmlParaAssinatura(html: string): { imagens: number; embutidas: number; marcada: boolean } {
  const escrito = semCitacao(html);
  return {
    imagens: (escrito.match(/<img\b/gi) ?? []).length,
    embutidas: (escrito.match(/src\s*=\s*["']cid:/gi) ?? []).length,
    marcada: /\bid\s*=\s*["']?(x_)?Signature\b|_MailAutoSig/i.test(escrito),
  };
}

/** Confere a imagem da assinatura enviada pela tela ({ nome, tipo, base64 }); null tira a imagem. */
export function conferirImagemDaAssinatura(valor: unknown): ImagemDaAssinatura | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (typeof valor !== "object" || Array.isArray(valor)) throw new ProcessosError("Imagem da assinatura inválida.", 400);
  const item = valor as Record<string, unknown>;
  const tipo = typeof item.tipo === "string" ? item.tipo.toLowerCase() : "";
  const base64 = typeof item.base64 === "string" ? item.base64.replace(/^data:[^,]*,/, "").replace(/\s/g, "") : "";
  if (!TIPOS_DA_IMAGEM_DA_ASSINATURA.includes(tipo)) throw new ProcessosError("A imagem da assinatura precisa ser PNG, JPG ou GIF.", 400);
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new ProcessosError("Imagem da assinatura inválida.", 400);
  if (Math.floor((base64.length * 3) / 4) > IMAGEM_DA_ASSINATURA_MAXIMA) throw new ProcessosError("A imagem da assinatura passa de 300 KB: use uma menor.", 400);
  const nome = (typeof item.nome === "string" && item.nome.trim() ? item.nome.trim() : "assinatura").slice(0, 120);
  return { nome, tipo, base64 };
}

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

/** "a@x.com; b@y.com, c@z.com" → lista (aceita também uma lista pronta). */
export function separarEmails(lista: unknown): string[] {
  const brutos = Array.isArray(lista) ? lista : typeof lista === "string" ? lista.split(/[;,\s]+/) : [];
  return [...new Set(brutos.map((item) => String(item).trim().toLowerCase()).filter(Boolean))];
}

/** E-mails válidos, sem repetir, em minúsculas. Erro se algum não serve; com `opcional`, a lista pode vir vazia (Cc). */
export function conferirDestinatarios(lista: unknown, opcoes: { opcional?: boolean; rotulo?: string } = {}): string[] {
  const emails = separarEmails(lista);
  const invalidos = emails.filter((item) => !EMAIL.test(item));
  if (invalidos.length) throw new ProcessosError(`E-mail inválido${opcoes.rotulo ? ` em ${opcoes.rotulo}` : ""}: ${invalidos.join(", ")}.`, 400);
  if (!emails.length && !opcoes.opcional) throw new ProcessosError("Informe ao menos um destinatário.", 400);
  if (emails.length > 20) throw new ProcessosError(`No máximo 20 e-mails${opcoes.rotulo ? ` em ${opcoes.rotulo}` : " por campo"}.`, 400);
  return emails;
}

/** UTF-8 em base64, no servidor e no navegador. */
function base64Utf8(texto: string): string {
  let binario = "";
  for (const byte of new TextEncoder().encode(texto)) binario += String.fromCharCode(byte);
  return btoa(binario);
}

/** Cabeçalho MIME com acento (RFC 2047, UTF-8 em base64). */
function cabecalhoMime(texto: string): string {
  return /^[\x20-\x7e]*$/.test(texto) ? texto : `=?UTF-8?B?${base64Utf8(texto)}?=`;
}

function quebrarBase64(texto: string): string {
  return (texto.match(/.{1,76}/g) ?? []).join("\r\n");
}

/**
 * Rascunho em .eml: o Outlook abre como mensagem não enviada (X-Unsent), com destinatários, título e texto, para a
 * pessoa conferir e enviar da própria caixa.
 */
export function gerarEml(params: { para: string[]; cc?: string[]; assunto: string; texto: string; de?: string | null; assinatura?: AssinaturaDoEmail | null }): string {
  const html = htmlDoEmail(params.texto, params.assinatura);
  const fronteira = "=_orqestrai_acordo";
  const relacionada = "=_orqestrai_acordo_html";
  const imagens = params.assinatura?.imagens ?? [];
  // Com as imagens da assinatura, o HTML vai junto com elas (multipart/related), referidas por cid:.
  const parteHtml = imagens.length
    ? [
        `Content-Type: multipart/related; boundary="${relacionada}"`,
        "",
        `--${relacionada}`,
        "Content-Type: text/html; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        quebrarBase64(base64Utf8(html)),
        ...imagens.flatMap((imagem) => [
          `--${relacionada}`,
          `Content-Type: ${imagem.tipo}; name="${imagem.nome.replace(/"/g, "")}"`,
          "Content-Transfer-Encoding: base64",
          `Content-ID: <${imagem.contentId}>`,
          `Content-Disposition: inline; filename="${imagem.nome.replace(/"/g, "")}"`,
          "",
          quebrarBase64(imagem.base64),
        ]),
        `--${relacionada}--`,
      ]
    : ["Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", quebrarBase64(base64Utf8(html))];
  const linhas = [
    ...(params.de ? [`From: ${params.de}`] : []),
    `To: ${params.para.join(", ")}`,
    ...(params.cc?.length ? [`Cc: ${params.cc.join(", ")}`] : []),
    `Subject: ${cabecalhoMime(params.assunto)}`,
    "X-Unsent: 1",
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${fronteira}"`,
    "",
    `--${fronteira}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    quebrarBase64(base64Utf8(params.texto)),
    `--${fronteira}`,
    ...parteHtml,
    `--${fronteira}--`,
    "",
  ];
  return linhas.join("\r\n");
}

/**
 * As mensagens da conversa juntando as cópias do mesmo e-mail (mesmo Message-ID): quem manda para a própria caixa
 * tem uma cópia nos Itens Enviados e outra na Caixa de Entrada, com ids diferentes.
 */
export function copiasDaMesmaMensagem<T extends { id: string; internetId: string | null }>(mensagens: T[]): T[][] {
  const grupos = new Map<string, T[]>();
  for (const mensagem of mensagens) {
    const chave = mensagem.internetId ?? `id:${mensagem.id}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), mensagem]);
  }
  return [...grupos.values()];
}

/** O texto do e-mail sem os marcadores das imagens ("[signature_123]", "[cid:image001.png@…]"). */
export function textoSemImagens(texto: string): string {
  return texto
    .replace(/\[(?:cid:)?(?:signature|image|imagem|logo)[^\]\n]{0,120}\]/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e"]);

/** Nome em caixa alta (como vem da peça) fica em caixa de título; o resto fica como está. */
export function nomeLegivel(nome: string): string {
  if (nome !== nome.toLocaleUpperCase("pt-BR")) return nome;
  return nome
    .toLocaleLowerCase("pt-BR")
    .split(/\s+/)
    .map((parte, indice) => (indice && MINUSCULAS.has(parte) ? parte : parte.charAt(0).toLocaleUpperCase("pt-BR") + parte.slice(1)))
    .join(" ");
}

/** Um endereço que já apareceu nos e-mails (para sugerir em Para e Cc, como o Outlook). */
export interface Contato {
  email: string;
  nome: string | null;
}

/**
 * Os endereços para sugerir: os dos e-mails já trocados (os mais recentes e mais usados primeiro) e os dos
 * advogados do cadastro, com o nome quando se sabe. A caixa que envia fica de fora.
 */
export function contatosUsados(
  emails: { para: string[]; cc: string[]; remetente: string | null; quando: string }[],
  advogados: { nome: string; emails: string[] }[],
  excluir: (string | null | undefined)[] = []
): Contato[] {
  const fora = new Set(excluir.filter(Boolean).map((item) => String(item).toLowerCase()));
  const placar = new Map<string, { usos: number; ultimo: string }>();
  for (const email of emails) {
    for (const endereco of [...email.para, ...email.cc, ...(email.remetente ? [email.remetente] : [])]) {
      const chave = endereco.trim().toLowerCase();
      if (!chave || fora.has(chave)) continue;
      const atual = placar.get(chave) ?? { usos: 0, ultimo: "" };
      placar.set(chave, { usos: atual.usos + 1, ultimo: email.quando > atual.ultimo ? email.quando : atual.ultimo });
    }
  }
  const nomes = new Map<string, string>();
  for (const advogado of advogados) for (const email of advogado.emails) if (!nomes.has(email.toLowerCase())) nomes.set(email.toLowerCase(), advogado.nome);
  const usados = [...placar.entries()].sort((a, b) => b[1].ultimo.localeCompare(a[1].ultimo) || b[1].usos - a[1].usos).map(([email]) => email);
  const lista = [...new Set([...usados, ...[...nomes.keys()].filter((email) => !fora.has(email))])];
  return lista.map((email) => ({ email, nome: nomes.has(email) ? nomeLegivel(nomes.get(email) as string) : null }));
}

/* ------------------------------------------------- agrupamento por advogado */

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Chave do advogado: a OAB (só dígitos e UF) ou, sem ela, o nome sem acento nem caixa. */
export function chaveDoAdvogado(advogado: Pick<Advogado, "nome" | "oab">): string {
  const oab = (advogado.oab ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (/\d{3,}/.test(oab)) return `oab:${oab.replace(/^OAB/, "")}`;
  return `nome:${semAcento(advogado.nome).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
}

/** Um advogado que a leitura dos autos sugeriu num processo (sugestão "parte nova" ainda pendente). */
export interface SugestaoDeAdvogado {
  sugestaoId: string;
  polo: PoloParte | null;
  advogado: Advogado;
}

/** Os do cadastro primeiro; o sugerido do polo do reclamante entra se não for um que o cadastro já tem. */
export function juntarAdvogados(doCadastro: Advogado[], sugeridos: SugestaoDeAdvogado[], poloReclamante: PoloParte): Advogado[] {
  const lista = doCadastro.map((item) => ({ ...item }));
  for (const sugerido of sugeridos) {
    if (sugerido.polo && sugerido.polo !== poloReclamante) continue;
    const chave = chaveDoAdvogado(sugerido.advogado);
    const existente = lista.find((item) => chaveDoAdvogado(item) === chave);
    if (!existente) {
      lista.push({ ...sugerido.advogado, emails: [...sugerido.advogado.emails], sugestaoIds: [sugerido.sugestaoId] });
      continue;
    }
    // Já está no cadastro: só completa e-mail que falta (a sugestão continua lá para aprovar).
    if (!existente.sugestaoIds?.length) continue;
    existente.emails = [...new Set([...existente.emails, ...sugerido.advogado.emails])];
    existente.sugestaoIds = [...new Set([...existente.sugestaoIds, sugerido.sugestaoId])];
  }
  return lista;
}

export interface GrupoDeAdvogado {
  /** Chave estável do grupo (as chaves dos advogados, em ordem). */
  chave: string;
  empresa: string;
  advogados: Advogado[];
  /** Todos os e-mails dos advogados do grupo. */
  emails: string[];
  linhas: LinhaNegociacao[];
}

/**
 * Junta os processos em que o mesmo advogado do reclamante aparece (também por tabela: A num processo e A com B em
 * outro ficam juntos), separados pela empresa do e-mail. Processo sem advogado fica num grupo só dele.
 */
export function agruparPorAdvogado(linhas: LinhaNegociacao[]): GrupoDeAdvogado[] {
  const pai = new Map<string, string>();
  const achar = (chave: string): string => {
    let atual = chave;
    while (pai.get(atual) !== atual) {
      const proximo = pai.get(atual) as string;
      pai.set(atual, pai.get(proximo) as string);
      atual = proximo;
    }
    return atual;
  };
  const unir = (a: string, b: string) => {
    const [x, y] = [achar(a), achar(b)];
    if (x !== y) pai.set(y, x);
  };
  const empresaDa = (linha: LinhaNegociacao) => nomeDaEmpresa(linha.cliente);
  const chavesDa = (linha: LinhaNegociacao) => {
    const advogados = linha.advogados.map((advogado) => `${empresaDa(linha)}|${chaveDoAdvogado(advogado)}`);
    return advogados.length ? advogados : [`${empresaDa(linha)}|processo:${linha.processoId}`];
  };
  for (const linha of linhas) {
    const chaves = chavesDa(linha);
    for (const chave of chaves) if (!pai.has(chave)) pai.set(chave, chave);
    for (const chave of chaves.slice(1)) unir(chaves[0], chave);
  }
  const grupos = new Map<string, GrupoDeAdvogado>();
  for (const linha of linhas) {
    const raiz = achar(chavesDa(linha)[0]);
    let grupo = grupos.get(raiz);
    if (!grupo) {
      grupo = { chave: "", empresa: empresaDa(linha), advogados: [], emails: [], linhas: [] };
      grupos.set(raiz, grupo);
    }
    grupo.linhas.push(linha);
    for (const advogado of linha.advogados) {
      const existente = grupo.advogados.find((item) => chaveDoAdvogado(item) === chaveDoAdvogado(advogado));
      if (existente) {
        existente.emails = [...new Set([...existente.emails, ...advogado.emails])];
        // No cadastro em algum processo e sugerido em outro: as sugestões pendentes continuam para aprovar.
        const sugestoes = [...new Set([...(existente.sugestaoIds ?? []), ...(advogado.sugestaoIds ?? [])])];
        if (sugestoes.length) existente.sugestaoIds = sugestoes;
      } else grupo.advogados.push({ ...advogado, emails: [...advogado.emails], ...(advogado.sugestaoIds?.length ? { sugestaoIds: [...advogado.sugestaoIds] } : {}) });
    }
  }
  for (const grupo of grupos.values()) {
    grupo.advogados.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    grupo.emails = [...new Set(grupo.advogados.flatMap((advogado) => advogado.emails))];
    grupo.chave = grupo.advogados.length ? grupo.advogados.map(chaveDoAdvogado).join("+") : `processo:${grupo.linhas[0].processoId}`;
    grupo.linhas.sort((a, b) => (a.cnj ?? "").localeCompare(b.cnj ?? ""));
  }
  // Grupos com mais processos primeiro; sem advogado por último.
  return [...grupos.values()].sort((a, b) => Number(!a.advogados.length) - Number(!b.advogados.length) || b.linhas.length - a.linhas.length || (a.advogados[0]?.nome ?? "").localeCompare(b.advogados[0]?.nome ?? "", "pt-BR"));
}

/* ------------------------------------------------------------ status */

/**
 * O status depois de enviar o e-mail: quem estava "a enviar" passa a "enviado"; a negociação que já andou
 * (respondido, proposta…) não volta atrás por um novo envio.
 */
export function statusAposEnvio(atual: StatusNegociacao): StatusNegociacao {
  return atual === "a_enviar" ? "enviado" : atual;
}

/* ------------------------------------------------------------ planilha */

/** Só os dígitos do número do processo, para casar a planilha com o cadastro. */
export function digitosDoCnj(cnj: unknown): string {
  return String(cnj ?? "").replace(/\D/g, "");
}

function normalizarCabecalho(texto: string): string {
  return semAcento(texto).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export interface LinhaImportada {
  cnj: string;
  valorMaximo: number | null;
  observacao: string | null;
}

/** Valor de célula do Excel: número, "R$ 12.345,67", "12345.67". Nulo quando vazio; NaN quando não é número. */
export function valorDaCelula(bruto: unknown): number | null {
  if (bruto === null || bruto === undefined || bruto === "") return null;
  if (typeof bruto === "number") return Number.isFinite(bruto) ? Math.round(bruto * 100) / 100 : NaN;
  const limpo = String(bruto).replace(/[R$\s]/g, "");
  if (!limpo || limpo === "-") return null;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return /^-?\d+(\.\d+)?$/.test(normal) ? Math.round(Number(normal) * 100) / 100 : NaN;
}

/**
 * Linhas da planilha devolvida pelo cliente → valor máximo por processo. Acha as colunas pelo cabeçalho
 * ("Processo"/"CNJ" e "Valor máximo…"), em qualquer posição; linhas sem número de processo são ignoradas.
 */
export function lerPlanilhaDeValores(linhas: unknown[][]): { itens: LinhaImportada[]; avisos: string[] } {
  const avisos: string[] = [];
  // O cabeçalho é a linha com a coluna do processo e a do valor máximo em células diferentes (a legenda do topo cita
  // as duas numa frase só e não conta).
  const ehCnj = (celula: string) => celula.length <= 40 && /^(n )?(processo|cnj)|numero (do )?processo/.test(celula);
  const ehValor = (celula: string) => celula.length <= 40 && /valor maximo|maximo/.test(celula);
  const indiceCabecalho = linhas.findIndex((linha) => {
    const celulas = linha.map((celula) => normalizarCabecalho(String(celula ?? "")));
    const cnj = celulas.findIndex(ehCnj);
    const valor = celulas.findIndex(ehValor);
    return cnj >= 0 && valor >= 0 && cnj !== valor;
  });
  if (indiceCabecalho < 0) throw new ProcessosError("A planilha precisa das colunas \"Processo\" (ou \"CNJ\") e \"Valor máximo para acordo\".", 400);
  const cabecalho = linhas[indiceCabecalho].map((celula) => normalizarCabecalho(String(celula ?? "")));
  const colunaCnj = cabecalho.findIndex(ehCnj);
  const colunaValor = cabecalho.findIndex(ehValor);
  const colunaObs = cabecalho.findIndex((celula) => /observ/.test(celula));
  const itens: LinhaImportada[] = [];
  linhas.slice(indiceCabecalho + 1).forEach((linha, indice) => {
    const cnj = digitosDoCnj(linha[colunaCnj]);
    if (cnj.length !== 20) {
      if (String(linha[colunaCnj] ?? "").trim()) avisos.push(`Linha ${indiceCabecalho + indice + 2}: número de processo inválido.`);
      return;
    }
    const valor = valorDaCelula(linha[colunaValor]);
    if (valor !== null && (!Number.isFinite(valor) || valor < 0)) {
      avisos.push(`Linha ${indiceCabecalho + indice + 2}: valor máximo inválido.`);
      return;
    }
    const observacao = colunaObs >= 0 ? String(linha[colunaObs] ?? "").trim() || null : null;
    if (valor === null && !observacao) return;
    itens.push({ cnj, valorMaximo: valor, observacao: observacao ? observacao.slice(0, 2000) : null });
  });
  return { itens, avisos };
}
