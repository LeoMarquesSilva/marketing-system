import { describe, expect, it } from "vitest";
import { pendenteNoVios } from "./agenda";
import { motivosDaConferencia, quemConferiu, ultimaAtualizacao } from "./check";
import type { Audiencia } from "./tipos";

let seq = 0;
function aud(p: Partial<Audiencia>): Audiencia {
  seq += 1;
  return {
    id: `a${seq}`,
    chave: `pje:TRT15:${seq}`,
    origem: "pje",
    tribunal: "TRT15",
    cnj: "0011111-22.2026.5.15.0001",
    inicio: "2026-12-03T13:20:00.000Z",
    fim: null,
    tipo: "instrucao",
    tipoDescricao: null,
    ritoSumarissimo: false,
    modalidadeTribunal: "video",
    modalidadeEquipe: null,
    orgao: "CON1 - Jundiaí",
    sala: null,
    juizoDigital: null,
    situacao: "designada",
    linkSala: "https://x.zoom.us/j/1",
    linkFonte: "pje",
    linkFonteData: null,
    linkAnterior: null,
    cliente: null,
    grupoCliente: "Grupo Exemplo",
    ciProcesso: null,
    reclamanteIniciais: null,
    parteContraria: null,
    titularId: "carla",
    backupId: "vera",
    substituiId: null,
    mudancas: [],
    mudancaConferidaEm: null,
    viosInicio: null,
    viosSituacao: null,
    viosTarefaCi: null,
    viosConferidoEm: null,
    djenConferidoEm: null,
    djenData: null,
    djenInicio: null,
    djenModalidade: null,
    correspondente: null,
    observacao: null,
    exCliente: false,
    naoComparecer: false, periciaTipo: null,
    lidaEm: "2026-11-30T12:00:00.000Z",
    ...p,
  };
}

const COPIA = "2026-11-30T14:40:00.000Z";

describe("motivos da fila A conferir", () => {
  it("designada sem tarefa no VIOS depois da conferência é falta no VIOS", () => {
    expect(motivosDaConferencia(aud({ viosConferidoEm: COPIA }))).toEqual(["falta"]);
  });

  it("tarefa com outro horário é data diferente; somada à mudança do PJe, a falta de data vem antes", () => {
    const a = aud({ viosConferidoEm: COPIA, viosTarefaCi: "900001", viosSituacao: "aberta", viosInicio: "2026-12-04T13:20:00.000Z", mudancas: ["horario"] });
    expect(motivosDaConferencia(a)).toEqual(["horario", "mudou"]);
  });

  it("cancelada no PJe com a tarefa aberta no VIOS é 'aberta', não 'cancelada'", () => {
    const a = aud({ situacao: "cancelada", viosConferidoEm: COPIA, viosTarefaCi: "900002", viosSituacao: "aberta" });
    expect(motivosDaConferencia(a)).toEqual(["aberta"]);
  });

  it("cancelada no PJe sem conferência é 'cancelada'", () => {
    expect(motivosDaConferencia(aud({ situacao: "cancelada" }))).toEqual(["cancelada"]);
  });

  it("conferida depois da cópia do VIOS sai da fila", () => {
    const a = aud({ viosConferidoEm: COPIA, mudancaConferidaEm: "2026-11-30T15:00:00.000Z" });
    expect(motivosDaConferencia(a)).toEqual([]);
  });

  it("concorda com o 'pendente no VIOS' da Distribuição", () => {
    const casos = [
      aud({}),
      aud({ viosConferidoEm: COPIA }),
      aud({ viosConferidoEm: COPIA, viosTarefaCi: "1", viosSituacao: "aberta", viosInicio: "2026-12-03T13:20:00.000Z" }),
      aud({ mudancas: ["link"] }),
      aud({ situacao: "cancelada", mudancaConferidaEm: COPIA }),
      aud({ situacao: "realizada", mudancas: ["horario"] }),
    ];
    for (const a of casos) expect(motivosDaConferencia(a).length > 0).toBe(pendenteNoVios(a));
  });
});

describe("quem conferiu", () => {
  it("separa a pessoa da rotina", () => {
    expect(quemConferiu("Maria Souza")).toEqual({ automatica: false, texto: "Maria Souza" });
    expect(quemConferiu("sistema: conferido no VIOS")).toEqual({ automatica: true, texto: "o VIOS passou a bater" });
    expect(quemConferiu("sistema: redesignada")).toEqual({ automatica: true, texto: "redesignada no tribunal" });
    expect(quemConferiu("sistema: substituída pela audiência 7f0c2a")).toEqual({ automatica: true, texto: "trocada pela audiência nova do tribunal" });
    expect(quemConferiu("sistema: Ex-Cliente no VIOS")).toEqual({ automatica: true, texto: "Ex-Cliente no VIOS" });
    expect(quemConferiu(null)).toBeNull();
    expect(quemConferiu("  ")).toBeNull();
  });
});

describe("última atualização", () => {
  it("pega a leitura mais recente que deu certo", () => {
    const leituras = [
      { iniciadaEm: "2026-11-30T14:46:00.000Z", terminadaEm: "2026-11-30T14:48:00.000Z", erro: null },
      { iniciadaEm: "2026-11-30T14:50:00.000Z", terminadaEm: null, erro: "503" },
      { iniciadaEm: "2026-11-30T11:00:00.000Z", terminadaEm: null, erro: null },
    ];
    expect(ultimaAtualizacao(leituras)).toBe("2026-11-30T14:48:00.000Z");
    expect(ultimaAtualizacao([])).toBeNull();
  });
});
