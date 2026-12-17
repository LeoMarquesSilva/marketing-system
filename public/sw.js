/*
 * Service worker do ORQESTRAI: um só para o site todo (escopo "/").
 *
 * 1. App instalável (PWA): se a navegação falha por falta de internet, mostra a
 *    página offline. Nada de cache de API nem de páginas com dados: o sistema é
 *    todo logado e em tempo real. O único arquivo guardado é /offline.html.
 * 2. Avisos de lead do WhatsApp: recebe o push que a Edge Function
 *    evolution-webhook manda quando chega mensagem de lead.
 * 3. Vistagem devolvida: o push que a Edge Function avisos-navegador manda para
 *    quem vistou (src/components/operacoes-legais/vistagem/devolucoes-avisos.tsx).
 *
 * Service worker não toca áudio: com uma aba do sistema aberta, quem toca o som é
 * a página (src/components/layout/whatsapp-lead-notifications.tsx). Sem aba
 * aberta, o próprio aviso do sistema operacional faz o barulho.
 *
 * Navegadores que registraram o nome antigo (/whatsapp-push-sw.js) caem aqui
 * pelo importScripts daquele arquivo até a página registrar /sw.js.
 */

const OFFLINE_CACHE = "orqestrai-offline-v1";
const OFFLINE_URL = "/offline.html";
const ICON = "/pwa/icon-192.png";
const BADGE = "/ORQESTRAI/identidade-visual/logos/orquestrai-symbol-dark.png";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(OFFLINE_CACHE);
        await cache.add(new Request(OFFLINE_URL, { cache: "reload" }));
      } catch {
        // Sem a página offline o service worker instala igual: o push não pode parar.
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const nomes = await caches.keys();
      await Promise.all(
        nomes
          .filter((nome) => nome.startsWith("orqestrai-") && nome !== OFFLINE_CACHE)
          .map((nome) => caches.delete(nome))
      );
      // A navegação começa junto com o service worker, sem esperar ele acordar.
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
    })()
  );
});

/** Só navegações (abrir/recarregar página). Resto (API, arquivos) vai direto à rede. */
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET") return;

  event.respondWith(
    (async () => {
      try {
        const preload = await event.preloadResponse;
        if (preload) return preload;
        return await fetch(request);
      } catch {
        const offline = await caches.match(OFFLINE_URL);
        return (
          offline ||
          new Response("Sem conexão com a internet. Confira a rede e tente de novo.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      }
    })()
  );
});

/** Manda um recado à aba e espera ela dizer que cuidou dele (aba sem resposta em 1 s: não cuidou). */
function askClient(client, message) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 1000);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(Boolean(event.data && event.data.played));
    };
    client.postMessage(message, [channel.port2]);
  });
}

/** Pede à aba que toque o som (aba sem clique ainda não toca). */
function askToChime(client, data) {
  return askClient(client, { ...data, type: "whatsapp-lead" });
}

const VISTAGEM_DEVOLVIDA = "vistagem-devolucao";

/**
 * Vistagem devolvida: com o ORQESTRAI em foco, o cartão aparece dentro dele; senão, notificação do computador. As
 * outras abas abertas só atualizam o sino.
 */
async function avisarVistagemDevolvida(data) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const focused = windows.find((client) => client.focused);
  for (const client of windows) if (client !== focused) client.postMessage(data);
  if (focused && (await askClient(focused, data))) return;
  await self.registration.showNotification(data.title || "Vistagem devolvida para você", {
    body: data.body || "",
    icon: ICON,
    badge: BADGE,
    tag: data.tag || VISTAGEM_DEVOLVIDA,
    renotify: true,
    data: { type: VISTAGEM_DEVOLVIDA, url: data.url },
  });
}

/** Clique no aviso: a aba aberta vai para a tela; aba que não responde é levada até lá; sem aba, abre uma. */
async function abrirAviso(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const client = windows.find((c) => c.focused) || windows.find((c) => c.visibilityState === "visible") || windows[0];
  if (client) {
    try {
      await client.focus();
      if (await askClient(client, { type: "abrir-aviso", url })) return;
      if (await client.navigate(url)) return;
    } catch {
      // Aba que o service worker não controla: abre outra.
    }
  }
  await self.clients.openWindow(url);
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Mensagem no WhatsApp", body: event.data ? event.data.text() : "" };
  }

  if (data.type === VISTAGEM_DEVOLVIDA) {
    event.waitUntil(avisarVistagemDevolvida(data));
    return;
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Uma aba só toca o som: com várias abertas, não toca várias vezes.
      const focused = windows.find((client) => client.focused);
      const target =
        focused || windows.find((client) => client.visibilityState === "visible") || windows[0];
      const played = target ? await askToChime(target, data) : false;

      // Aba em foco: a página já tocou o som e mostrou o aviso dela.
      if (played && focused) return;

      await self.registration.showNotification(data.title || "Mensagem no WhatsApp", {
        body: data.body || "",
        icon: ICON,
        badge: BADGE,
        tag: data.conversationId ? `whatsapp-${data.conversationId}` : "whatsapp-lead",
        renotify: true,
        // O som já tocou pela página; sem aba, fica o som do sistema.
        silent: played,
        data: { url: data.url || "/trafego-pago" },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const dados = event.notification.data || {};
  if (dados.type === VISTAGEM_DEVOLVIDA && dados.url) {
    event.waitUntil(abrirAviso(dados.url));
    return;
  }
  const url = (event.notification.data && event.notification.data.url) || "/trafego-pago";

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const client = windows.find((c) => c.focused) || windows[0];
      if (client) {
        await client.focus();
        client.postMessage({ type: "whatsapp-open", url });
        return;
      }
      await self.clients.openWindow(url);
    })()
  );
});
