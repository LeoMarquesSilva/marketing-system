import { describe, expect, it, vi } from "vitest";
import { ehChaveInterna, lerPedido, topicoDoAviso } from "../../../supabase/functions/_shared/avisos-navegador-domain";

vi.mock("server-only", () => ({}));
const { lerInscricao } = await import("./navegador-server");

const PESSOA = "11111111-1111-4111-8111-111111111111";
const AVISO = { type: "vistagem-devolucao", title: "Vistagem devolvida para você", body: "motivo", url: "/operacoes-legais/vistagem/juridico?publicacao=1", tag: "vistagem-1" };

describe("pedido de aviso no navegador", () => {
  it("aceita o aviso com uma tela do próprio site", () => {
    expect(lerPedido({ userIds: [PESSOA, PESSOA, "x"], aviso: AVISO })).toEqual({ ok: true, pedido: { userIds: [PESSOA], aviso: AVISO, validadeSegundos: 86400 } });
  });

  it.each(["https://outro.site/x", "//outro.site", "/\\outro.site", "javascript:alert(1)", ""])("recusa endereço de fora: %s", (url) => {
    expect(lerPedido({ userIds: [PESSOA], aviso: { ...AVISO, url } }).ok).toBe(false);
  });

  it("recusa sem destinatário, com gente demais e sem corpo", () => {
    const muitos = Array.from({ length: 51 }, (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`);
    expect(lerPedido({ userIds: ["x"], aviso: AVISO }).ok).toBe(false);
    expect(lerPedido({ userIds: muitos, aviso: AVISO }).ok).toBe(false);
    expect(lerPedido(null).ok).toBe(false);
  });

  it("só a chave interna serve: nem a pública, nem a de uma pessoa logada", () => {
    const chave = (role: string) => `x.${Buffer.from(JSON.stringify({ role, ref: "projeto" })).toString("base64url")}.y`;
    expect(ehChaveInterna(chave("service_role"))).toBe(true);
    for (const outra of [chave("anon"), chave("authenticated"), "", "abc", "a.b.c"]) expect(ehChaveInterna(outra)).toBe(false);
  });

  it("o tópico cabe no limite do serviço de push", () => {
    expect(topicoDoAviso(`vistagem-${PESSOA}`)).toBe(PESSOA.replace(/-/g, ""));
  });
});

describe("inscrição do navegador", () => {
  const keys = { p256dh: "a".repeat(87), auth: "b".repeat(22) };
  it.each(["https://fcm.googleapis.com/fcm/send/x", "https://wns2-sn3p.notify.windows.com/w/?token=x", "https://updates.push.services.mozilla.com/wpush/v2/x"])("aceita %s", (endpoint) => {
    expect(lerInscricao({ endpoint, keys })).toEqual({ endpoint, ...keys });
  });
  it.each(["https://interno.exemplo.com/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.exemplo.com/x", "nada"])("recusa %s", (endpoint) => {
    expect(lerInscricao({ endpoint, keys })).toBeNull();
  });
  it("recusa sem as chaves", () => expect(lerInscricao({ endpoint: "https://fcm.googleapis.com/x" })).toBeNull());
});
