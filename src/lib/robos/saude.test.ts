import { describe, expect, it } from "vitest";
import { duracao, horarioDoAviso, mensagemDosEventos, proximoEstado, verificacaoDaResposta, type RoboVigiado } from "./saude";

const cadastro: RoboVigiado = {
  servico: "rpa-abertura-pasta-e-cadastro",
  nome: "Abertura de pasta e cadastro",
  falhas: 0,
  foraDesde: null,
  ultimoErro: null,
  avisadoEm: null,
};

// 04/12/2026 10:11 e 10:16 em Brasília (UTC-3).
const t1 = new Date("2026-12-04T13:11:00Z");
const t2 = new Date("2026-12-04T13:16:00Z");
const t3 = new Date("2026-12-04T13:21:00Z");
const volta = new Date("2026-12-04T17:47:00Z");

describe("verificacaoDaResposta", () => {
  it("502, 503 e 504 do proxy: fora do ar; qualquer outra resposta vem do robô", () => {
    expect(verificacaoDaResposta(502)).toEqual({ ok: false, erro: "HTTP 502" });
    expect(verificacaoDaResposta(503)).toEqual({ ok: false, erro: "HTTP 503" });
    expect(verificacaoDaResposta(504)).toEqual({ ok: false, erro: "HTTP 504" });
    for (const status of [200, 401, 404, 500]) expect(verificacaoDaResposta(status)).toEqual({ ok: true });
  });
});

describe("proximoEstado", () => {
  it("uma falha só (um Deploy, por exemplo) não avisa; a segunda seguida avisa, com o horário da primeira", () => {
    const primeira = proximoEstado(cadastro, { ok: false, erro: "HTTP 502" }, t1);
    expect(primeira.evento).toBeNull();
    expect(primeira.estado).toEqual({ falhas: 1, foraDesde: t1.toISOString(), ultimoErro: "HTTP 502", avisadoEm: null });

    const segunda = proximoEstado({ ...cadastro, ...primeira.estado }, { ok: false, erro: "HTTP 502" }, t2);
    expect(segunda.evento).toEqual({ tipo: "caiu", servico: cadastro.servico, nome: cadastro.nome, foraDesde: t1.toISOString(), erro: "HTTP 502" });
    expect(segunda.estado).toMatchObject({ falhas: 2, foraDesde: t1.toISOString(), avisadoEm: t2.toISOString() });

    // Continua fora: não repete o aviso.
    const terceira = proximoEstado({ ...cadastro, ...segunda.estado }, { ok: false, erro: "sem resposta em 8 s" }, t3);
    expect(terceira.evento).toBeNull();
    expect(terceira.estado).toMatchObject({ falhas: 3, foraDesde: t1.toISOString(), ultimoErro: "sem resposta em 8 s", avisadoEm: t2.toISOString() });
  });

  it("volta depois do aviso: avisa que voltou e zera o estado", () => {
    const fora = { ...cadastro, falhas: 3, foraDesde: t1.toISOString(), ultimoErro: "HTTP 502", avisadoEm: t2.toISOString() };
    const { estado, evento } = proximoEstado(fora, { ok: true }, volta);
    expect(evento).toEqual({ tipo: "voltou", servico: cadastro.servico, nome: cadastro.nome, foraDesde: t1.toISOString(), voltouEm: volta.toISOString() });
    expect(estado).toEqual({ falhas: 0, foraDesde: null, ultimoErro: null, avisadoEm: null });
  });

  it("volta antes do aviso (falhou uma vez só): nada a avisar", () => {
    const umaFalha = { ...cadastro, falhas: 1, foraDesde: t1.toISOString(), ultimoErro: "HTTP 502" };
    const { estado, evento } = proximoEstado(umaFalha, { ok: true }, t2);
    expect(evento).toBeNull();
    expect(estado.falhas).toBe(0);
  });
});

describe("mensagem", () => {
  it("horário: só a hora no mesmo dia, com a data em outro dia (Brasília)", () => {
    expect(horarioDoAviso(t1.toISOString(), t2)).toBe("10:11");
    expect(horarioDoAviso("2026-12-04T00:55:00Z", t2)).toBe("03/12 às 21:55");
  });

  it("duração", () => {
    expect(duracao(t1.toISOString(), t2.toISOString())).toBe("5 min");
    expect(duracao(t1.toISOString(), volta.toISOString())).toBe("4h36");
    expect(duracao("2026-12-02T10:00:00Z", "2026-12-04T13:00:00Z")).toBe("2 dias e 3h");
    expect(duracao("2026-12-03T10:00:00Z", "2026-12-04T10:00:00Z")).toBe("1 dia");
  });

  it("caiu: quem, desde quando, o que ficou parado e como religar", () => {
    const texto = mensagemDosEventos([{ tipo: "caiu", servico: cadastro.servico, nome: cadastro.nome, foraDesde: t1.toISOString(), erro: "HTTP 502" }], t2);
    expect(texto).toBe(
      [
        "🔴 *Robô fora do ar*",
        "• Abertura de pasta e cadastro: sem responder desde 10:11 (HTTP 502)",
        "",
        "Os pedidos desse robô ficam parados na fila até ele voltar. Para religar: Easypanel › rpa-abertura-pasta-e-cadastro › More › Force Rebuild.",
      ].join("\n")
    );
  });

  it("dois caem e um volta na mesma rodada: uma mensagem só, no plural", () => {
    const texto = mensagemDosEventos(
      [
        { tipo: "caiu", servico: "rpa-agendamento", nome: "Tarefas no VIOS", foraDesde: t1.toISOString(), erro: "HTTP 502" },
        { tipo: "caiu", servico: "fenix-revisor-de-peca", nome: "Fênix", foraDesde: t1.toISOString(), erro: "sem conexão" },
        { tipo: "voltou", servico: cadastro.servico, nome: cadastro.nome, foraDesde: t1.toISOString(), voltouEm: volta.toISOString() },
      ],
      volta
    );
    expect(texto).toContain("🔴 *Robôs fora do ar*");
    expect(texto).toContain("Os pedidos desses robôs ficam parados na fila até eles voltarem. Para religar: Easypanel › rpa-agendamento, fenix-revisor-de-peca › More › Force Rebuild.");
    expect(texto).toContain("✅ *Robô de volta*\n• Abertura de pasta e cadastro: no ar de novo às 14:47 (ficou fora 4h36)");
  });

  it("sem evento, sem mensagem", () => {
    expect(mensagemDosEventos([], t1)).toBeNull();
  });
});
