import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { ehChaveInterna, lerPedido, topicoDoAviso } from "../_shared/avisos-navegador-domain.ts";

/**
 * Manda aviso no navegador (Web Push) para pessoas do ORQESTRAI. Quem chama é o servidor do ORQESTRAI
 * (src/lib/notifications/navegador-server.ts), com a chave interna do projeto: ninguém de fora manda aviso por aqui.
 * Publicar com verify_jwt ligado (o Supabase confere a assinatura da chave antes de rodar).
 *
 * Usa as mesmas chaves e a mesma tabela de navegadores dos avisos de lead do WhatsApp (evolution-webhook), porque o
 * navegador só aceita uma inscrição por site. Fica numa função à parte para não mexer na que recebe o WhatsApp.
 */

const VAPID_SUBJECT = "https://bismarchipires.com.br";

interface WebPush {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: { TTL: number; urgency: string; topic?: string }
  ): Promise<{ statusCode: number }>;
}

interface Navegador {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

let webPush: Promise<WebPush | null> | null = null;

function carregarWebPush(): Promise<WebPush | null> {
  webPush ??= (async () => {
    const publica = Deno.env.get("WHATSAPP_PUSH_VAPID_PUBLIC_KEY")?.trim();
    const privada = Deno.env.get("WHATSAPP_PUSH_VAPID_PRIVATE_KEY")?.trim();
    if (!publica || !privada) return null;
    const modulo = await import("npm:web-push@3.6.7");
    const biblioteca = (modulo.default ?? modulo) as WebPush;
    biblioteca.setVapidDetails(VAPID_SUBJECT, publica, privada);
    return biblioteca;
  })().catch((erro) => {
    console.error("[avisos-navegador] web-push indisponível:", erro);
    webPush = null;
    return null;
  });
  return webPush;
}

function responder(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return responder({ error: "Método não permitido." }, 405);
  const chave = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!ehChaveInterna(chave)) return responder({ error: "Não autorizado." }, 401);

  const lido = lerPedido(await req.json().catch(() => null));
  if (!lido.ok) return responder({ error: lido.erro }, 400);
  const { userIds, aviso, validadeSegundos } = lido.pedido;

  const biblioteca = await carregarWebPush();
  if (!biblioteca) return responder({ error: "Avisos no navegador sem configuração." }, 503);

  // Com a chave recebida, não com a da função: chave falsa não lê navegador nenhum.
  const db = createClient(Deno.env.get("SUPABASE_URL")!, chave, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await db.from("whatsapp_push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", userIds);
  if (error) {
    console.error("[avisos-navegador] ler navegadores:", error.message);
    return responder({ error: "Não foi possível ler os navegadores." }, 500);
  }

  const avisadas = new Set<string>();
  let enviados = 0;
  await Promise.all(
    ((data ?? []) as Navegador[]).map(async (navegador) => {
      try {
        await biblioteca.sendNotification(
          { endpoint: navegador.endpoint, keys: { p256dh: navegador.p256dh, auth: navegador.auth } },
          JSON.stringify(aviso),
          { TTL: validadeSegundos, urgency: "high", topic: topicoDoAviso(aviso.tag) }
        );
        enviados += 1;
        avisadas.add(navegador.user_id);
        await db.from("whatsapp_push_subscriptions").update({ last_sent_at: new Date().toISOString(), last_error: null }).eq("id", navegador.id);
      } catch (erro) {
        const status = (erro as { statusCode?: number }).statusCode;
        // 404/410: a pessoa tirou a permissão ou apagou o perfil do navegador.
        if (status === 404 || status === 410) {
          await db.from("whatsapp_push_subscriptions").delete().eq("id", navegador.id);
          return;
        }
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        console.error("[avisos-navegador] falha no envio:", status ?? "", mensagem);
        await db
          .from("whatsapp_push_subscriptions")
          .update({ last_error: `${status ?? ""} ${mensagem}`.trim().slice(0, 500) })
          .eq("id", navegador.id);
      }
    })
  );
  return responder({ ok: true, enviados, avisadas: [...avisadas] });
});
