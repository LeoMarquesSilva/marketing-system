/**
 * Aviso no navegador (Web Push) para pessoas do ORQESTRAI. Parte sem imports do Deno, para o vitest
 * (src/lib/notifications/avisos-navegador-domain.test.ts). Quem chama é só o servidor do ORQESTRAI.
 */

export interface AvisoNoNavegador {
  /** Tipo do aviso: o service worker (public/sw.js) e a página decidem o que fazer por ele. */
  type: string;
  title: string;
  body: string;
  /** Tela que abre no clique (caminho do próprio ORQESTRAI). */
  url: string;
  /** Avisos com a mesma marca se substituem na tela, em vez de empilhar. */
  tag: string;
}

export interface PedidoDeAviso {
  userIds: string[];
  aviso: AvisoNoNavegador;
  /** Por quanto tempo o aviso espera o computador ligar (segundos). */
  validadeSegundos: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAXIMO_DE_PESSOAS = 50;
const UM_DIA = 24 * 60 * 60;

/**
 * A chave recebida se diz a interna do projeto (service_role)? Só lê o papel: a assinatura é conferida pelo Supabase
 * antes de a função rodar (verify_jwt) e de novo pelo banco, que é lido com esta mesma chave. Comparar com a variável
 * SUPABASE_SERVICE_ROLE_KEY não serve: dentro da função ela não é igual à que o ORQESTRAI usa (visto em 17/12/2026).
 */
export function ehChaveInterna(chave: string): boolean {
  const corpo = chave.split(".")[1];
  if (!corpo) return false;
  try {
    const base64 = corpo.replace(/-/g, "+").replace(/_/g, "/");
    const dados = JSON.parse(atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4))) as { role?: unknown };
    return dados.role === "service_role";
  } catch {
    return false;
  }
}

function texto(valor: unknown, limite: number): string {
  return typeof valor === "string" ? valor.trim().slice(0, limite) : "";
}

/** Confere o pedido; o endereço tem que ser uma tela do próprio site (nunca um site de fora). */
export function lerPedido(corpo: unknown): { ok: true; pedido: PedidoDeAviso } | { ok: false; erro: string } {
  const dados = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const aviso = (dados.aviso && typeof dados.aviso === "object" ? dados.aviso : {}) as Record<string, unknown>;
  const userIds = Array.isArray(dados.userIds) ? [...new Set(dados.userIds.filter((id): id is string => typeof id === "string" && UUID.test(id)))] : [];
  if (!userIds.length) return { ok: false, erro: "Informe quem recebe (userIds)." };
  if (userIds.length > MAXIMO_DE_PESSOAS) return { ok: false, erro: `No máximo ${MAXIMO_DE_PESSOAS} pessoas por aviso.` };
  const type = texto(aviso.type, 60);
  const title = texto(aviso.title, 120);
  const url = texto(aviso.url, 500);
  if (!type || !title) return { ok: false, erro: "Informe o tipo e o título do aviso." };
  if (!/^\/(?![/\\])/.test(url)) return { ok: false, erro: "O endereço tem que ser uma tela do ORQESTRAI." };
  const validade = Number(dados.validadeSegundos);
  return {
    ok: true,
    pedido: {
      userIds,
      aviso: { type, title, body: texto(aviso.body, 300), url, tag: texto(aviso.tag, 80) || type },
      validadeSegundos: Number.isFinite(validade) && validade > 0 ? Math.min(Math.round(validade), 7 * UM_DIA) : UM_DIA,
    },
  };
}

/** "Topic" do Web Push: com o computador desligado, fica só o último aviso de cada marca (até 32 letras e números). */
export function topicoDoAviso(tag: string): string {
  return tag.replace(/[^A-Za-z0-9]/g, "").slice(-32);
}
