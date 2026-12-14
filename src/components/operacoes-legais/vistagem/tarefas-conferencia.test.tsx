import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgendamentoResumo } from "@/lib/vistagem/types";
import { CartoesTarefas, aguardandoOVios, corDoTextoDoEnvio, envioDaTarefa } from "./tarefas-conferencia";

function agendamento(campos: Partial<AgendamentoResumo> = {}): AgendamentoResumo {
  return {
    id: "a1",
    ordem: 1,
    etiqueta: "PROVIDENCIA",
    tarefa: "CIÊNCIA NF",
    tarefaId: "796",
    data: "2026-11-17",
    dataFatal: null,
    diasPrazo: null,
    contagemPrazo: null,
    origemPrazo: null,
    hora: null,
    horaFim: null,
    dataLimite: null,
    responsavel: "Ana Souza",
    revisor: null,
    observacao: null,
    viosTarefas: null,
    fluxoDatas: [],
    envioStatus: "nao_enviado",
    envioSimulado: null,
    viosTarefaId: null,
    envioErro: null,
    enviadoEm: null,
    ...campos,
  };
}

const cartoes = (item: AgendamentoResumo, extras: Partial<Parameters<typeof CartoesTarefas>[0]> = {}) =>
  renderToStaticMarkup(<CartoesTarefas agendamentos={[item]} comEnvio={false} fotos={{}} hoje="2026-11-09" {...extras} />);

describe("CartoesTarefas: o lápis", () => {
  const editar = { onEditar: () => undefined, podeEditar: (item: AgendamentoResumo) => item.envioStatus === "nao_enviado" };

  it("aparece na tarefa que ainda pode mudar", () => {
    expect(cartoes(agendamento(), editar)).toContain('aria-label="Editar data e responsáveis de CIÊNCIA NF"');
  });

  it("não aparece quando a mudança não chegaria ao VIOS", () => {
    expect(cartoes(agendamento({ envioStatus: "concluido" }), editar)).not.toContain("Editar data e responsáveis");
  });

  it("não aparece nas telas que não pedem (Agendadas do jurídico)", () => {
    expect(cartoes(agendamento())).not.toContain("Editar data e responsáveis");
  });
});

describe("CartoesTarefas: ajustes da conferência", () => {
  it("mostra quem ajustou e o que mudou", () => {
    const html = cartoes(
      agendamento({
        ajustes: [{ por: "Maria Heloiza", em: "2026-11-09T17:30:00.000Z", mudancas: [{ campo: "Responsável", de: "Ana Souza", para: "Carla Dias" }] }],
      })
    ).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(html).toContain("Ajustada na conferência por Maria Heloiza");
    expect(html).toContain("09/11/2026");
    expect(html).toContain("14:30");
    expect(html).toContain("Responsável: Ana Souza");
    expect(html).toContain("Carla Dias");
  });

  it("sem ajuste, o cartão não fala nisso", () => {
    expect(cartoes(agendamento({ ajustes: [] }))).not.toContain("Ajustada na conferência");
  });
});

describe("envio esperando a publicação chegar ao VIOS", () => {
  const ESPERA = "Aguardando a disponibilidade da publicação no VIOS. Próxima tentativa às 14:52; se não chegar até 10/11 às 17h, o robô agenda direto na pasta.";

  it("pendente com o aviso da fila: Aguardando o VIOS, em âmbar", () => {
    const item = { envioStatus: "pendente" as const, envioErro: ESPERA };
    expect(aguardandoOVios(item)).toBe(true);
    expect(envioDaTarefa(item)).toEqual({ rotulo: "Aguardando o VIOS", tom: "alerta" });
    expect(corDoTextoDoEnvio(item)).toBe("text-amber-800");
  });

  it("às 17h, a volta para a pasta tem rótulo próprio", () => {
    const item = { envioStatus: "pendente" as const, envioErro: "A publicação não chegou ao VIOS até 10/11/2026 às 17h: o robô vai agendar direto na pasta." };
    expect(envioDaTarefa(item)).toEqual({ rotulo: "Vai para a pasta", tom: "alerta" });
  });

  it("os outros casos seguem o status", () => {
    expect(envioDaTarefa({ envioStatus: "pendente", envioErro: null }).rotulo).toBe("Na fila do robô");
    expect(envioDaTarefa({ envioStatus: "erro", envioErro: ESPERA }).rotulo).toBe("Erro no robô");
    expect(corDoTextoDoEnvio({ envioStatus: "erro" })).toBe("text-red-700");
  });

  it("o cartão mostra o rótulo e o texto da espera", () => {
    const html = cartoes(agendamento({ envioStatus: "pendente", envioErro: ESPERA }), { comEnvio: true });
    expect(html).toContain("Aguardando o VIOS");
    expect(html).toContain("text-amber-800");
    expect(html).not.toContain("text-red-700\">Aguardando");
  });
});

describe("CartoesTarefas: prazo apertado", () => {
  // 4001306-33 (11/11/2026): vistado à noite com o Enviar em 10/11; validado no dia seguinte, o robô lança hoje.
  const prazo = (extra: Partial<AgendamentoResumo> = {}) =>
    agendamento({ etiqueta: "PRAZO", tarefa: "MANIFESTAÇÃO - FLUXO D5", tarefaId: "612", data: "2026-11-10", dataFatal: "2026-11-16", revisor: "Lucas Sebinel Miranda", ...extra });
  const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("a régua mostra o Enviar de hoje e o cartão diz por quê", () => {
    const html = texto(cartoes(prazo({ enviarHoje: "2026-11-11" }), { hoje: "2026-11-11" }));
    expect(html).toContain("Vistado com o Enviar em 10/11/2026, que já passou");
    expect(html).toContain("(11/11/2026)");
    expect(html).toContain("Não precisa editar.");
  });

  it("com o Enviar vistado ainda valendo, nada muda", () => {
    expect(cartoes(prazo({ data: "2026-11-12", enviarHoje: null }), { hoje: "2026-11-11" })).not.toContain("que já passou");
  });
});

describe("CartoesTarefas: Ciência dos Agendamentos vistada noutro dia (pedido de 13/11/2026)", () => {
  // 1002399-97 (13/11/2026): vistada às 21h35 de 12/11; a Giovanna trocava a data para 13/11 no lápis.
  const ciencia = (extra: Partial<AgendamentoResumo> = {}) =>
    agendamento({ etiqueta: "PROVIDENCIA", tarefa: "1. CIÊNCIA DOS AGENDAMENTOS", tarefaId: "321", data: "2026-11-12", dataFatal: null, ...extra });
  const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("mostra a data do envio e diz que não precisa editar", () => {
    const html = texto(cartoes(ciencia({ enviarHoje: "2026-11-13" }), { hoje: "2026-11-13" }));
    expect(html).toContain("Data no VIOS 13/11/2026");
    expect(html).toContain("Vistada para 12/11/2026, que já passou: vai em 13/11/2026, o dia do envio. Não precisa editar.");
  });

  it("conferida num domingo: vai no próximo dia útil (pedido de 07/12/2026)", () => {
    const html = texto(cartoes(ciencia({ data: "2026-12-04", enviarHoje: "2026-12-07" }), { hoje: "2026-12-06" }));
    expect(html).toContain("Data no VIOS 07/12/2026");
    expect(html).toContain("Vistada para 04/12/2026, que já passou: vai em 07/12/2026, o próximo dia útil. Não precisa editar.");
  });

  it("com a data ainda valendo, mostra a gravada, sem aviso", () => {
    const html = texto(cartoes(ciencia({ data: "2026-11-13", enviarHoje: null }), { hoje: "2026-11-13" }));
    expect(html).toContain("Data no VIOS 13/11/2026");
    expect(html).not.toContain("que já passou");
  });
});

describe("CartoesTarefas: como a fatal foi escolhida, em selo (pedidos de 11/11 e 18/11/2026)", () => {
  const prazo = (extra: Partial<AgendamentoResumo> = {}) =>
    agendamento({ etiqueta: "PRAZO", tarefa: "APRESENTAR/IMPUGNAR CÁLCULOS", tarefaId: "500", data: "2027-01-22", dataFatal: "2027-01-27", revisor: "Lucas Sebinel Miranda", ...extra });
  const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("botão de dias: o selo diz qual botão, e os dias ficam embaixo da régua", () => {
    const html = texto(cartoes(prazo({ diasPrazo: 30, contagemPrazo: "uteis", origemPrazo: "atalho" })));
    expect(html).toContain("Fatal: Botão 30 dias úteis");
    expect(html).toContain("30 dias úteis após a publicação");
  });

  it("calendário: o selo diz calendário, sem dias", () => {
    const html = texto(cartoes(prazo({ origemPrazo: "calendario" })));
    expect(html).toContain("Fatal: Calendário");
    expect(html).not.toContain("após a publicação");
  });

  it("as outras origens têm o seu selo", () => {
    expect(texto(cartoes(prazo({ diasPrazo: 15, contagemPrazo: "uteis", origemPrazo: "tarefa" })))).toContain("Fatal: Prazo legal da tarefa (15 dias úteis)");
    expect(texto(cartoes(prazo({ diasPrazo: 30, contagemPrazo: "uteis", origemPrazo: "publicacao" })))).toContain("Fatal: Dias lidos na publicação (30 dias úteis)");
    expect(texto(cartoes(prazo({ diasPrazo: 30, contagemPrazo: "uteis", origemPrazo: "sugestao_ia" })))).toContain("Fatal: Sugestão da IA (30 dias úteis)");
  });

  it("vistada antes da origem existir: diz que não ficou registrado", () => {
    const html = texto(cartoes(prazo({ diasPrazo: 30, contagemPrazo: "uteis" })));
    expect(html).toContain("30 dias úteis após a publicação");
    expect(html).toContain("Fatal: não registrado se foi botão ou calendário");
  });

  it("fatal mudada na conferência: mantém o que o vistador usou e marca a mudança", () => {
    const html = texto(
      cartoes(
        prazo({
          origemPrazo: "atalho",
          ajustes: [{ por: "Giovanna Pereira de Souza", em: "2026-11-17T16:29:55.298Z", mudancas: [{ campo: "Data fatal", de: "25/01/2027", para: "27/01/2027" }] }],
        })
      )
    );
    expect(html).toContain("Fatal: Botões de dias");
    expect(html).toContain("Mudada na conferência");
  });

  it("fora do Prazo com fatal, não há selo", () => {
    expect(texto(cartoes(agendamento()))).not.toContain("Fatal:");
    expect(texto(cartoes(prazo({ dataFatal: null, origemPrazo: "calendario" })))).not.toContain("Fatal:");
  });
});
