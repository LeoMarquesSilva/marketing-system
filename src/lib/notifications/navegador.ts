import { APP_SERVICE_WORKER_URL } from "@/lib/pwa";
import { fetchWhatsappPushPublicKey, sameApplicationServerKey, urlBase64ToUint8Array } from "@/lib/whatsapp-lead-push";

/**
 * Avisos no canto da tela do computador (Web Push) para qualquer pessoa do ORQESTRAI. Usa o service worker do site e a
 * mesma chave dos avisos de lead: o navegador só aceita uma inscrição por site.
 */

const INSCRITO_KEY = "orqestrai:avisos-navegador";
/** A inscrição é confirmada no servidor uma vez por dia (cada confirmação é uma função na Vercel). */
const CONFIRMAR_MS = 24 * 60 * 60 * 1000;

/** O serviço de avisos do navegador pode não responder (rede que bloqueia): o botão não pode ficar preso. */
const LIMITE_MS = 30_000;

function comLimite<T>(promessa: Promise<T>): Promise<T> {
  return new Promise((resolver, recusar) => {
    const timer = window.setTimeout(() => recusar(new Error("O navegador demorou para ativar os avisos.")), LIMITE_MS);
    promessa.then(resolver, recusar).finally(() => window.clearTimeout(timer));
  });
}

export function suportaAvisosNoNavegador(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function confirmadaHaPouco(userId: string, endpoint: string): boolean {
  try {
    const guardada = JSON.parse(localStorage.getItem(INSCRITO_KEY) ?? "null") as { userId?: string; endpoint?: string; em?: number } | null;
    return guardada?.userId === userId && guardada.endpoint === endpoint && Date.now() - Number(guardada.em) < CONFIRMAR_MS;
  } catch {
    return false;
  }
}

/** Inscreve este navegador no nome de quem está logado (ou confirma a inscrição que já existe). */
export async function inscreverEsteNavegador(userId: string): Promise<void> {
  await navigator.serviceWorker.register(APP_SERVICE_WORKER_URL, { scope: "/" });
  const registro = await navigator.serviceWorker.ready;
  let inscricao = await registro.pushManager.getSubscription();
  if (inscricao && confirmadaHaPouco(userId, inscricao.endpoint)) return;

  const publica = await fetchWhatsappPushPublicKey();
  if (!publica) throw new Error("Avisos no navegador sem chave.");
  const chave = urlBase64ToUint8Array(publica);
  if (inscricao && !sameApplicationServerKey(inscricao.options.applicationServerKey, chave)) {
    await inscricao.unsubscribe();
    inscricao = null;
  }
  inscricao ??= await comLimite(registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }));

  const resposta = await fetch("/api/notificacoes/navegador", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(inscricao.toJSON()),
  });
  if (!resposta.ok) throw new Error(`Gravar o navegador: HTTP ${resposta.status}`);
  try {
    localStorage.setItem(INSCRITO_KEY, JSON.stringify({ userId, endpoint: inscricao.endpoint, em: Date.now() }));
  } catch {
    // Sem armazenamento, confirma de novo na próxima visita.
  }
}
