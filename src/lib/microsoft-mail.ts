import "server-only";

/**
 * Envio de e-mail 1:1 (transacional) pela caixa do Microsoft 365, via Graph.
 * Usa o mesmo app do Entra da vistagem (MICROSOFT_TENANT_ID/CLIENT_ID/SECRET),
 * que precisa da permissão de aplicativo Mail.Send com consentimento do admin.
 * Sai da caixa da Controladoria (respostas chegam lá); MICROSOFT_MAIL_SENDER troca
 * a caixa sem mexer no código.
 * Campanhas de produto também podem sair por aqui, da caixa do próprio sócio, um e-mail por
 * pessoa e com intervalo (ver email-marketing-mailbox.ts); newsletters em volume seguem pelo Resend.
 */

const GRAPH = "https://graph.microsoft.com/v1.0";
const DEFAULT_SENDER = "controladoria@bismarchipires.com.br";

export class MicrosoftMailError extends Error {
  constructor(
    message: string,
    /** HTTP do Graph (403 = sem permissão na caixa, 429 = limite de envio por minuto). */
    readonly status?: number,
    readonly code?: string
  ) {
    super(message);
  }
}

export function microsoftMailConfigurado(): boolean {
  return Boolean(
    process.env.MICROSOFT_TENANT_ID?.trim() &&
      process.env.MICROSOFT_CLIENT_ID?.trim() &&
      process.env.MICROSOFT_CLIENT_SECRET?.trim()
  );
}

async function tokenGraph(): Promise<string> {
  const tenant = process.env.MICROSOFT_TENANT_ID?.trim();
  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const secret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  if (!tenant || !clientId || !secret) {
    throw new MicrosoftMailError("Credenciais do Microsoft Graph não configuradas (MICROSOFT_TENANT_ID/CLIENT_ID/CLIENT_SECRET).");
  }
  const resposta = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: secret,
      scope: "https://graph.microsoft.com/.default",
    }),
    cache: "no-store",
  });
  const corpo = (await resposta.json().catch(() => null)) as { access_token?: string; error_description?: string } | null;
  if (!resposta.ok || !corpo?.access_token) {
    throw new MicrosoftMailError(`Falha ao autenticar no Microsoft Graph: ${corpo?.error_description?.split("\r")[0] ?? resposta.status}`);
  }
  return corpo.access_token;
}

// O token do app vale ~1h: reaproveitar evita uma chamada de login por e-mail nos envios em sequência.
let tokenCache: { valor: string; expiraEm: number } | null = null;

export async function tokenGraphReaproveitado(): Promise<string> {
  if (tokenCache && tokenCache.expiraEm > Date.now()) return tokenCache.valor;
  const valor = await tokenGraph();
  tokenCache = { valor, expiraEm: Date.now() + 45 * 60 * 1000 };
  return valor;
}

const caixaPorEndereco = new Map<string, string>();

/**
 * O Graph só acha a caixa pelo endereço principal (UPN). Quem usa @bismarchipires como apelido de uma
 * caixa @bpplaw (ex.: daniel@bismarchipires.com.br → daniel@bpplaw.com.br) é procurado pelos apelidos.
 * O e-mail sai pelo endereço principal da caixa.
 */
export async function resolverCaixa(endereco: string, token: string): Promise<string> {
  const chave = endereco.toLowerCase();
  const emCache = caixaPorEndereco.get(chave);
  if (emCache) return emCache;
  const direto = await fetch(`${GRAPH}/users/${encodeURIComponent(endereco)}?$select=userPrincipalName`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (direto.ok) {
    const corpo = (await direto.json()) as { userPrincipalName: string };
    caixaPorEndereco.set(chave, corpo.userPrincipalName);
    return corpo.userPrincipalName;
  }
  const filtro = `proxyAddresses/any(x:x eq 'smtp:${chave.replace(/'/g, "''")}')`;
  const busca = await fetch(
    `${GRAPH}/users?$filter=${encodeURIComponent(filtro).replace(/'/g, "%27")}&$select=userPrincipalName`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
  );
  const achados = busca.ok ? ((await busca.json()) as { value: { userPrincipalName: string }[] }).value : [];
  if (achados.length !== 1) {
    throw new MicrosoftMailError(`A caixa ${endereco} não foi encontrada no Microsoft 365.`, 404, "MailboxNotFound");
  }
  caixaPorEndereco.set(chave, achados[0].userPrincipalName);
  return achados[0].userPrincipalName;
}

const contaPorEndereco = new Map<string, string>();

/** O id da conta Microsoft de um e-mail, principal ou apelido (o chat do Teams pede o id, não o endereço). */
export async function idDaContaMicrosoft(endereco: string): Promise<string> {
  const chave = endereco.trim().toLowerCase();
  const emCache = contaPorEndereco.get(chave);
  if (emCache) return emCache;
  const token = await tokenGraphReaproveitado();
  const caixa = await resolverCaixa(chave, token);
  const resposta = await fetch(`${GRAPH}/users/${encodeURIComponent(caixa)}?$select=id`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  const id = resposta.ok ? ((await resposta.json()) as { id?: string }).id : undefined;
  if (!id) throw new MicrosoftMailError(`Não foi possível ler a conta ${endereco} no Microsoft 365.`, resposta.status);
  contaPorEndereco.set(chave, id);
  return id;
}

/** Imagem que vai dentro do corpo do e-mail (o HTML a mostra com `<img src="cid:contentId">`). */
export interface AnexoEmbutido {
  nome: string;
  tipo: string;
  /** Conteúdo em base64, sem o prefixo `data:`. */
  base64: string;
  contentId: string;
}

function anexoDoGraph(anexo: AnexoEmbutido) {
  return {
    "@odata.type": "#microsoft.graph.fileAttachment",
    name: anexo.nome,
    contentType: anexo.tipo,
    contentBytes: anexo.base64,
    contentId: anexo.contentId,
    isInline: true,
  };
}

export async function enviarEmailMicrosoft(params: {
  /** Um ou vários destinatários (todos em "Para"). */
  para: string | string[];
  /** Em cópia (Cc). */
  cc?: string[];
  assunto: string;
  html: string;
  /** Para onde vão as respostas (ex.: a pessoa do RH que enviou). Sem ele, voltam para o remetente. */
  responderPara?: string | null;
  /** Caixa que envia (ex.: o sócio de uma campanha de produto). Padrão: Controladoria. */
  remetente?: string | null;
  /** Guarda a cópia nos Itens Enviados do remetente (campanhas: sim, para ele ver o que saiu). */
  salvarEmEnviados?: boolean;
  /** Imagens no corpo (ex.: a assinatura), referidas no HTML por `cid:<contentId>`. */
  embutidos?: AnexoEmbutido[];
}): Promise<void> {
  const token = await tokenGraphReaproveitado();
  // O remetente da campanha pode vir pelo apelido @bismarchipires; o padrão (Controladoria) já funciona direto.
  const remetente = params.remetente?.trim()
    ? await resolverCaixa(params.remetente.trim(), token)
    : process.env.MICROSOFT_MAIL_SENDER?.trim() || DEFAULT_SENDER;
  const responderPara = params.responderPara?.trim();
  const resposta = await fetch(`${GRAPH}/users/${encodeURIComponent(remetente)}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        subject: params.assunto,
        body: { contentType: "HTML", content: params.html },
        toRecipients: (Array.isArray(params.para) ? params.para : [params.para]).map((address) => ({ emailAddress: { address } })),
        ...(params.cc?.length ? { ccRecipients: params.cc.map((address) => ({ emailAddress: { address } })) } : {}),
        ...(responderPara ? { replyTo: [{ emailAddress: { address: responderPara } }] } : {}),
        ...(params.embutidos?.length ? { attachments: params.embutidos.map(anexoDoGraph) } : {}),
      },
      saveToSentItems: params.salvarEmEnviados ?? false,
    }),
    cache: "no-store",
  });
  // O Graph responde 202 (aceito) sem corpo quando o envio entra na fila.
  if (resposta.status !== 202) {
    const corpo = (await resposta.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    const detalhe = corpo?.error ? `${corpo.error.code}: ${corpo.error.message}` : String(resposta.status);
    if (resposta.status === 401) tokenCache = null;
    throw new MicrosoftMailError(`O Microsoft 365 recusou o envio (${detalhe}).`, resposta.status, corpo?.error?.code);
  }
}

/* ------------------------------------------------------------------ leitura da caixa */

/** Uma mensagem da caixa, em texto simples (o que a conversa de uma negociação mostra). */
export interface MensagemDaCaixa {
  id: string;
  /**
   * Identificador do e-mail na internet (Message-ID): o mesmo em todas as cópias. Quem manda para a própria caixa
   * tem duas cópias (Itens Enviados e Caixa de Entrada), com ids diferentes e o mesmo Message-ID.
   */
  internetId: string | null;
  conversaId: string;
  assunto: string;
  de: string | null;
  para: string[];
  cc: string[];
  /** Quando saiu (enviada) ou chegou (recebida). */
  em: string;
  /** Só o que esta mensagem trouxe de novo (sem o histórico citado abaixo); sem isso, o corpo inteiro. */
  texto: string;
}

interface MensagemGraph {
  id: string;
  internetMessageId?: string;
  uniqueBody?: { content?: string };
  conversationId?: string;
  subject?: string;
  from?: { emailAddress?: { address?: string } };
  toRecipients?: { emailAddress?: { address?: string } }[];
  ccRecipients?: { emailAddress?: { address?: string } }[];
  sentDateTime?: string;
  receivedDateTime?: string;
  isDraft?: boolean;
  body?: { content?: string };
}

const enderecos = (lista: MensagemGraph["toRecipients"]) =>
  (lista ?? []).map((item) => item.emailAddress?.address?.trim().toLowerCase() ?? "").filter(Boolean);

function paraMensagem(item: MensagemGraph): MensagemDaCaixa {
  return {
    id: item.id,
    internetId: item.internetMessageId?.trim() || null,
    conversaId: item.conversationId ?? "",
    assunto: item.subject ?? "",
    de: item.from?.emailAddress?.address?.trim().toLowerCase() ?? null,
    para: enderecos(item.toRecipients),
    cc: enderecos(item.ccRecipients),
    em: item.receivedDateTime ?? item.sentDateTime ?? new Date().toISOString(),
    texto: (item.uniqueBody?.content?.trim() ? item.uniqueBody.content : item.body?.content ?? "").replace(/\r\n/g, "\n").trim(),
  };
}

const CAMPOS_DA_MENSAGEM =
  "id,internetMessageId,conversationId,subject,from,toRecipients,ccRecipients,sentDateTime,receivedDateTime,isDraft,body,uniqueBody";

async function lerDaCaixa(caminho: string): Promise<MensagemGraph[]> {
  const token = await tokenGraphReaproveitado();
  const resposta = await fetch(`${GRAPH}${caminho}`, {
    // Corpo em texto simples: a conversa mostra o que foi escrito, sem o HTML do Outlook.
    headers: { Authorization: `Bearer ${token}`, Prefer: 'outlook.body-content-type="text"' },
    cache: "no-store",
  });
  if (!resposta.ok) {
    const corpo = (await resposta.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (resposta.status === 401) tokenCache = null;
    throw new MicrosoftMailError(
      `O Microsoft 365 recusou a leitura da caixa (${corpo?.error ? `${corpo.error.code}: ${corpo.error.message}` : resposta.status}).`,
      resposta.status,
      corpo?.error?.code
    );
  }
  return ((await resposta.json()) as { value: MensagemGraph[] }).value ?? [];
}

/**
 * Mensagens dos Itens Enviados da caixa num intervalo (para achar a conversa de um e-mail mandado pelo sendMail,
 * que não devolve o id). Precisa da permissão de aplicativo Mail.Read.
 */
export async function enviadosDaCaixa(caixa: string, desde: Date, ate: Date): Promise<MensagemDaCaixa[]> {
  const token = await tokenGraphReaproveitado();
  const upn = await resolverCaixa(caixa, token);
  const filtro = `sentDateTime ge ${desde.toISOString()} and sentDateTime le ${ate.toISOString()}`;
  const itens = await lerDaCaixa(
    `/users/${encodeURIComponent(upn)}/mailFolders/sentitems/messages?$filter=${encodeURIComponent(filtro)}&$select=${CAMPOS_DA_MENSAGEM}&$top=50`
  );
  return itens.filter((item) => !item.isDraft).map(paraMensagem);
}

/** Todas as mensagens de uma conversa na caixa (enviadas e recebidas, em qualquer pasta), da mais antiga à mais nova. */
export async function mensagensDaConversa(caixa: string, conversaId: string): Promise<MensagemDaCaixa[]> {
  const token = await tokenGraphReaproveitado();
  const upn = await resolverCaixa(caixa, token);
  const filtro = `conversationId eq '${conversaId.replace(/'/g, "''")}'`;
  const itens = await lerDaCaixa(`/users/${encodeURIComponent(upn)}/messages?$filter=${encodeURIComponent(filtro)}&$select=${CAMPOS_DA_MENSAGEM}&$top=100`);
  return itens
    .filter((item) => !item.isDraft)
    .map(paraMensagem)
    .sort((a, b) => a.em.localeCompare(b.em));
}

/**
 * Responde uma mensagem da conversa pela caixa (fica na mesma conversa do Outlook, com o histórico citado abaixo do
 * texto). Os destinatários informados substituem os da mensagem original.
 */
export async function responderMensagem(params: { caixa: string; mensagemId: string; para: string[]; cc?: string[]; html: string; embutidos?: AnexoEmbutido[] }): Promise<void> {
  const token = await tokenGraphReaproveitado();
  const upn = await resolverCaixa(params.caixa, token);
  if (params.embutidos?.length) return responderComImagens({ ...params, upn, token, embutidos: params.embutidos });
  const resposta = await fetch(`${GRAPH}/users/${encodeURIComponent(upn)}/messages/${encodeURIComponent(params.mensagemId)}/reply`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        toRecipients: params.para.map((address) => ({ emailAddress: { address } })),
        ccRecipients: (params.cc ?? []).map((address) => ({ emailAddress: { address } })),
      },
      comment: params.html,
    }),
    cache: "no-store",
  });
  if (resposta.status !== 202) {
    const corpo = (await resposta.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (resposta.status === 401) tokenCache = null;
    throw new MicrosoftMailError(
      `O Microsoft 365 recusou a resposta (${corpo?.error ? `${corpo.error.code}: ${corpo.error.message}` : resposta.status}).`,
      resposta.status,
      corpo?.error?.code
    );
  }
}

async function graphJson<T>(token: string, caminho: string, init: RequestInit, acao: string): Promise<T> {
  const resposta = await fetch(`${GRAPH}${caminho}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
  if (!resposta.ok) {
    const corpo = (await resposta.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (resposta.status === 401) tokenCache = null;
    throw new MicrosoftMailError(`O Microsoft 365 recusou ${acao} (${corpo?.error ? `${corpo.error.code}: ${corpo.error.message}` : resposta.status}).`, resposta.status, corpo?.error?.code);
  }
  return resposta.status === 202 || resposta.status === 204 ? (undefined as T) : ((await resposta.json()) as T);
}

/**
 * Resposta com imagem no corpo (a assinatura): o /reply não leva anexo, então cria o rascunho da resposta (que já
 * traz o histórico citado), põe o texto acima do histórico, anexa a imagem e envia.
 */
async function responderComImagens(params: {
  upn: string;
  token: string;
  mensagemId: string;
  para: string[];
  cc?: string[];
  html: string;
  embutidos: AnexoEmbutido[];
}): Promise<void> {
  const base = `/users/${encodeURIComponent(params.upn)}/messages`;
  const rascunho = await graphJson<{ id: string; body?: { content?: string } }>(
    params.token,
    `${base}/${encodeURIComponent(params.mensagemId)}/createReply`,
    { method: "POST", body: "{}" },
    "a resposta"
  );
  try {
    const historico = rascunho.body?.content ?? "";
    // O texto entra logo depois do <body> do rascunho, acima do histórico citado.
    const corpo = /<body[^>]*>/i.test(historico) ? historico.replace(/<body[^>]*>/i, (tag) => `${tag}${params.html}`) : `${params.html}${historico}`;
    await graphJson(
      params.token,
      `${base}/${encodeURIComponent(rascunho.id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          body: { contentType: "HTML", content: corpo },
          toRecipients: params.para.map((address) => ({ emailAddress: { address } })),
          ccRecipients: (params.cc ?? []).map((address) => ({ emailAddress: { address } })),
        }),
      },
      "a resposta"
    );
    for (const anexo of params.embutidos) {
      await graphJson(params.token, `${base}/${encodeURIComponent(rascunho.id)}/attachments`, { method: "POST", body: JSON.stringify(anexoDoGraph(anexo)) }, "a imagem da resposta");
    }
    await graphJson(params.token, `${base}/${encodeURIComponent(rascunho.id)}/send`, { method: "POST" }, "a resposta");
  } catch (erro) {
    // Não deixa o rascunho pela metade na caixa.
    await fetch(`${GRAPH}${base}/${encodeURIComponent(rascunho.id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${params.token}` }, cache: "no-store" }).catch(() => null);
    throw erro;
  }
}

/** O e-mail como no Outlook: o HTML do corpo, com as imagens embutidas (assinaturas) trocadas por `data:`. */
export async function mensagemCompleta(caixa: string, mensagemId: string): Promise<{ html: string; assunto: string; de: string | null; em: string }> {
  const token = await tokenGraphReaproveitado();
  const upn = await resolverCaixa(caixa, token);
  const caminho = `/users/${encodeURIComponent(upn)}/messages/${encodeURIComponent(mensagemId)}`;
  const mensagem = await graphJson<MensagemGraph & { body?: { content?: string; contentType?: string } }>(
    token,
    `${caminho}?$select=subject,from,sentDateTime,receivedDateTime,body`,
    { method: "GET", headers: { Prefer: 'outlook.body-content-type="html"' } },
    "a leitura do e-mail"
  );
  let html = mensagem.body?.content ?? "";
  if (/cid:/i.test(html)) {
    const imagens = await anexosEmbutidos(token, caminho, null).catch((erro: unknown) => {
      console.error("[microsoft-mail] imagens do e-mail:", erro instanceof Error ? erro.message : erro);
      return [];
    });
    for (const imagem of imagens) html = trocarCid(html, imagem.contentId, `data:${imagem.tipo};base64,${imagem.base64}`);
  }
  return { html, assunto: mensagem.subject ?? "", de: mensagem.from?.emailAddress?.address?.toLowerCase() ?? null, em: mensagem.receivedDateTime ?? mensagem.sentDateTime ?? "" };
}

/** Os últimos e-mails enviados pela caixa, com o corpo em HTML (para achar a assinatura do Outlook). */
export async function enviadosRecentesEmHtml(caixa: string, quantos = 15): Promise<{ id: string; html: string; em: string }[]> {
  const token = await tokenGraphReaproveitado();
  const upn = await resolverCaixa(caixa, token);
  const lista = await graphJson<{ value: { id: string; body?: { content?: string }; sentDateTime?: string; isDraft?: boolean }[] }>(
    token,
    `/users/${encodeURIComponent(upn)}/mailFolders/sentitems/messages?$select=id,body,sentDateTime,isDraft&$orderby=sentDateTime desc&$top=${quantos}`,
    { method: "GET", headers: { Prefer: 'outlook.body-content-type="html"' } },
    "a leitura dos e-mails enviados"
  );
  return lista.value.filter((item) => !item.isDraft).map((item) => ({ id: item.id, html: item.body?.content ?? "", em: item.sentDateTime ?? "" }));
}

/** As imagens embutidas de uma mensagem (pelos cids que o HTML usa), em base64. */
export async function imagensEmbutidasDaMensagem(
  caixa: string,
  mensagemId: string,
  cids: string[]
): Promise<{ contentId: string; nome: string; tipo: string; base64: string; tamanho: number }[]> {
  if (!cids.length) return [];
  const token = await tokenGraphReaproveitado();
  const upn = await resolverCaixa(caixa, token);
  return anexosEmbutidos(token, `/users/${encodeURIComponent(upn)}/messages/${encodeURIComponent(mensagemId)}`, cids);
}

/** Troca `cid:<id>` no HTML (com ou sem os sinais < >, sem diferença de caixa) pelo endereço da imagem. */
function trocarCid(html: string, contentId: string, endereco: string): string {
  const escapado = contentId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.replace(new RegExp(`cid:<?${escapado}>?`, "gi"), endereco);
}

/**
 * As imagens embutidas (anexos inline) de uma mensagem, com o Content-ID. A lista de anexos só aceita as
 * propriedades comuns a todo anexo (contentId é só do anexo de arquivo, e o Graph recusa pedi-lo na lista):
 * lista id, tipo e tamanho, e busca cada imagem. Com `cids`, só as que o HTML usa.
 */
async function anexosEmbutidos(
  token: string,
  caminhoDaMensagem: string,
  cids: string[] | null
): Promise<{ contentId: string; nome: string; tipo: string; base64: string; tamanho: number }[]> {
  const lista = await graphJson<{ value: { id: string; name?: string; contentType?: string; size?: number; isInline?: boolean }[] }>(
    token,
    `${caminhoDaMensagem}/attachments?$select=id,name,contentType,size,isInline`,
    { method: "GET" },
    "a leitura das imagens do e-mail"
  );
  const procurados = cids ? new Set(cids.map((cid) => cid.replace(/^<|>$/g, "").toLowerCase())) : null;
  const candidatos = lista.value
    .filter((item) => item.isInline || (item.contentType ?? "").toLowerCase().startsWith("image/"))
    .filter((item) => !item.size || item.size <= 2 * 1024 * 1024)
    .slice(0, 15);
  const imagens: { contentId: string; nome: string; tipo: string; base64: string; tamanho: number }[] = [];
  for (const item of candidatos) {
    const anexo = await graphJson<{ contentId?: string; contentType?: string; contentBytes?: string; size?: number; name?: string }>(
      token,
      `${caminhoDaMensagem}/attachments/${encodeURIComponent(item.id)}`,
      { method: "GET" },
      "a leitura da imagem do e-mail"
    );
    const cid = (anexo.contentId ?? "").replace(/^<|>$/g, "");
    if (!anexo.contentBytes || !cid) continue;
    if (procurados && !procurados.has(cid.toLowerCase())) continue;
    imagens.push({ contentId: cid, nome: anexo.name ?? item.name ?? cid, tipo: anexo.contentType ?? item.contentType ?? "image/png", base64: anexo.contentBytes, tamanho: anexo.size ?? item.size ?? 0 });
  }
  return imagens;
}
