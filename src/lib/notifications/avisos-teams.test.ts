import { describe, expect, it } from "vitest";
import { chatPrivado, lerConfiguracaoDoTeams, lerResultados, mensagemDoTeams } from "./avisos-teams";

describe("configuração do Teams", () => {
  const certa = { chamada: "https://n8n.exemplo/webhook/x", remetente: "conta@escritorio.com.br" };

  it("sem a linha, ou com ela errada, fica desligado", () => {
    for (const valor of [null, undefined, {}, true, { chamada: certa.chamada }, { ...certa, chamada: "http://sem-cadeado" }, { ...certa, remetente: "nome" }])
      expect(lerConfiguracaoDoTeams(valor)).toBeNull();
  });

  it("lista de teste errada desliga, nunca vira 'todos'; lista vazia não manda para ninguém", () => {
    expect(lerConfiguracaoDoTeams({ ...certa, somentePara: "u1" })).toBeNull();
    expect(lerConfiguracaoDoTeams({ ...certa, somentePara: [1] })).toBeNull();
    expect(lerConfiguracaoDoTeams({ ...certa, somentePara: [] })?.somentePara).toEqual([]);
    expect(lerConfiguracaoDoTeams({ ...certa, somentePara: ["u1"] })?.somentePara).toEqual(["u1"]);
    expect(lerConfiguracaoDoTeams(certa)?.somentePara).toBeNull();
  });
});

describe("mensagem", () => {
  it("leva o título, as linhas, o link completo e a nota de automático; o motivo digitado não vira HTML", () => {
    const html = mensagemDoTeams({
      title: "Vistagem devolvida para você",
      body: "0007949-31.2024.8.26.0068\nData <b>errada</b> & prazo\nDevolvida por Giovanna na Conferência",
      url: "/operacoes-legais/vistagem/juridico?publicacao=p1",
    });
    expect(html).toBe(
      "<p><strong>Vistagem devolvida para você</strong></p>" +
        "<p><strong>0007949-31.2024.8.26.0068</strong><br>Data &lt;b&gt;errada&lt;/b&gt; &amp; prazo<br>Devolvida por Giovanna na Conferência</p>" +
        '<p><a href="https://www.orqestrai.com.br/operacoes-legais/vistagem/juridico?publicacao=p1">Abrir no ORQESTRAI</a></p>' +
        "<p><em>Aviso automático do ORQESTRAI.</em></p>"
    );
  });

  it("o chat é só das duas contas", () => {
    const chat = chatPrivado("a", "b");
    expect(chat.chatType).toBe("oneOnOne");
    expect(chat.members.map((membro) => membro["user@odata.bind"])).toEqual(["https://graph.microsoft.com/v1.0/users('a')", "https://graph.microsoft.com/v1.0/users('b')"]);
  });
});

it("do resultado, só vale item com id certo; sem ok explícito é falha", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  expect(lerResultados("x")).toEqual([]);
  expect(lerResultados([{ id: "1", ok: true }, null, { id, ok: true, erro: "sobra" }])).toEqual([{ id, ok: true, erro: null }]);
  expect(lerResultados([{ id, ok: "sim" }])).toEqual([{ id, ok: false, erro: "O Teams recusou sem dizer por quê." }]);
  expect(lerResultados([{ id, ok: false, erro: " 403 " }])[0].erro).toBe("403");
});
