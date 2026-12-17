import "server-only";

import { createClient } from "@supabase/supabase-js";

/** O que aparece no canto da tela do computador. O clique abre `url` (uma tela do próprio ORQESTRAI). */
export interface AvisoNoNavegador {
  type: string;
  title: string;
  body: string;
  url: string;
  /** Avisos com a mesma marca se substituem na tela. */
  tag: string;
}

export interface ResultadoDoAviso {
  enviados: number;
  /** `users.id` de quem recebeu em ao menos um navegador. */
  avisadas: string[];
  erro?: string;
}

const LIMITE_MS = 10_000;

/**
 * Manda aviso no navegador das pessoas (`users.id`), pela função `avisos-navegador` do Supabase, que guarda as chaves
 * do Web Push. Nunca lança: o aviso não pode derrubar o que a pessoa acabou de fazer. Quem não ativou os avisos no
 * navegador simplesmente não recebe.
 */
export async function avisarNoNavegador(userIds: string[], aviso: AvisoNoNavegador, validadeSegundos = 24 * 60 * 60): Promise<ResultadoDoAviso> {
  const vazio = (erro?: string): ResultadoDoAviso => ({ enviados: 0, avisadas: [], ...(erro ? { erro } : {}) });
  if (!userIds.length) return vazio();
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !chave) return vazio("Supabase sem configuração.");
  try {
    const resposta = await fetch(`${base}/functions/v1/avisos-navegador`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}`, apikey: chave },
      body: JSON.stringify({ userIds, aviso, validadeSegundos }),
      cache: "no-store",
      signal: AbortSignal.timeout(LIMITE_MS),
    });
    const corpo = (await resposta.json().catch(() => null)) as { enviados?: number; avisadas?: string[]; error?: string } | null;
    if (!resposta.ok) throw new Error(corpo?.error ?? `HTTP ${resposta.status}`);
    return { enviados: corpo?.enviados ?? 0, avisadas: corpo?.avisadas ?? [] };
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    console.error("[avisos no navegador]", mensagem);
    return vazio(mensagem);
  }
}

/** Serviços de push dos navegadores. Só eles: o endereço vem do navegador da pessoa e o servidor manda para lá. */
const SERVICOS_DE_PUSH = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];

export interface InscricaoDoNavegador {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Lê a inscrição que o navegador mandou; null quando não é de um serviço de push conhecido. */
export function lerInscricao(corpo: unknown): InscricaoDoNavegador | null {
  const dados = (corpo && typeof corpo === "object" ? corpo : {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const { endpoint, keys } = dados;
  if (typeof endpoint !== "string" || endpoint.length > 2000) return null;
  if (typeof keys?.p256dh !== "string" || typeof keys.auth !== "string" || keys.p256dh.length > 200 || keys.auth.length > 100) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !SERVICOS_DE_PUSH.some((servico) => servico.test(url.hostname))) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

/**
 * Guarda o navegador de quem está logado. Computador usado por duas pessoas: vale a última que entrou (o navegador é
 * um só). Vai pelo servidor porque a regra da tabela só deixa a tela gravar a inscrição de quem recebe aviso de lead.
 */
export async function inscreverNavegador(userId: string, inscricao: InscricaoDoNavegador, navegador: string | null): Promise<void> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { error } = await db.from("whatsapp_push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint: inscricao.endpoint,
      p256dh: inscricao.p256dh,
      auth: inscricao.auth,
      user_agent: navegador?.slice(0, 300) ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" }
  );
  if (error) throw new Error(`Gravar o navegador: ${error.message}`);
}
