import { describe, expect, it } from "vitest";
import { cnjDoTexto, ehPrevia, instanteDoGraph, previaDoCliente, processoDaPrevia, reclamanteDoAssunto, type EventoDaAgenda } from "./previas";
import type { Audiencia } from "./tipos";

const evento = (subject: string, inicio = "2026-11-30T14:00:00.0000000", extra: Partial<EventoDaAgenda> = {}): EventoDaAgenda => ({
  iCalUId: "x",
  subject,
  start: { dateTime: inicio, timeZone: "UTC" },
  end: { dateTime: inicio.replace("T14:00", "T14:30"), timeZone: "UTC" },
  organizer: { emailAddress: { address: "agenda@supermercadosexemplo.com.br" } },
  ...extra,
});

type Aud = Pick<Audiencia, "cnj" | "inicio" | "tipo" | "origem" | "situacao" | "reclamanteIniciais" | "cliente" | "grupoCliente">;
const aud = (p: Partial<Aud>): Aud => ({
  cnj: "0002222-33.2026.5.15.0001",
  inicio: "2026-12-01T14:20:00.000Z",
  tipo: "instrucao",
  origem: "pje",
  situacao: "designada",
  reclamanteIniciais: "M. S. A.",
  cliente: "Supermercados Exemplo Ltda",
  grupoCliente: "Grupo Supermercados Exemplo",
  ...p,
});

describe("prévias da agenda do Outlook", () => {
  it("reconhece a prévia pelo assunto; lembrete de agendar e cancelada não", () => {
    expect(ehPrevia("Alinhamento Audiência de Instrução - Reclamante: Maria Souza Alves")).toBe(true);
    expect(ehPrevia("PRÉVIA ALINHAMENTO XYZ - 0001111-22.2026.5.15.0001")).toBe(true);
    expect(ehPrevia("Alinhamento prévia defesa Trabalhista - ABC - 0004444-55.2026.5.15.0001")).toBe(true);
    expect(ehPrevia("AGENDAR PRÉVIA - FULANO")).toBe(false);
    expect(ehPrevia("Cancelado: Alinhamento Audiência de Instrução")).toBe(false);
    expect(ehPrevia("Comitê de Receita")).toBe(false);
  });

  it("lê o CNJ, o reclamante e o horário do Graph", () => {
    expect(cnjDoTexto("PRÉVIA - 0001111-22.2026.5.15.0001")).toBe("0001111-22.2026.5.15.0001");
    expect(cnjDoTexto("sem número")).toBeNull();
    expect(reclamanteDoAssunto("Alinhamento Audiência de Instrução - Reclamante: Joao Carlos Pereira - Subsidiária X (Y)")).toBe("Joao Carlos Pereira");
    expect(reclamanteDoAssunto("Alinhamento Audiência de Instrução - Reclamante: Maria Souza Alves")).toBe("Maria Souza Alves");
    expect(instanteDoGraph({ dateTime: "2026-11-30T14:00:00.0000000", timeZone: "UTC" })).toBe("2026-11-30T14:00:00.000Z");
  });

  it("liga ao processo pelas iniciais do reclamante, na audiência mais próxima depois da prévia", () => {
    const certa = aud({});
    const longe = aud({ cnj: "0099999-11.2025.5.15.0034", inicio: "2027-02-01T14:00:00.000Z" });
    const outra = aud({ cnj: "0003333-44.2026.5.15.0001", reclamanteIniciais: "J. C. P." });
    const ligacao = processoDaPrevia(evento("Alinhamento Audiência de Instrução - Reclamante: Maria Souza Alves"), [longe, outra, certa]);
    expect(ligacao).toEqual({ cnj: certa.cnj, audiencia: certa });
  });

  it("pelo CNJ do assunto, mesmo sem audiência na pauta", () => {
    expect(processoDaPrevia(evento("PRÉVIA - 0001111-22.2026.5.15.0001"), [])).toEqual({ cnj: "0001111-22.2026.5.15.0001", audiencia: null });
  });

  it("iniciais repetidas: desempata pelo cliente do organizador; sem desempate, não liga", () => {
    const doCliente = aud({});
    const deOutro = aud({ cnj: "0077777-11.2025.5.02.0001", cliente: "Outra Empresa SA", grupoCliente: "Grupo Outra" });
    const assunto = "Alinhamento Audiência de Instrução - Reclamante: Maria Souza Alves";
    expect(processoDaPrevia(evento(assunto), [doCliente, deOutro])?.cnj).toBe(doCliente.cnj);
    const semDominio = evento(assunto, undefined, { organizer: { emailAddress: { address: "fulano@gmail.com" } } });
    expect(processoDaPrevia(semDominio, [doCliente, deOutro])).toBeNull();
  });

  it("não liga a prévia, perícia de outro reclamante, audiência cancelada ou que já passou", () => {
    const assunto = "Alinhamento Audiência de Instrução - Reclamante: Maria Souza Alves";
    expect(processoDaPrevia(evento(assunto), [aud({ situacao: "cancelada" })])).toBeNull();
    expect(processoDaPrevia(evento(assunto), [aud({ inicio: "2026-11-20T14:00:00.000Z" })])).toBeNull();
    expect(processoDaPrevia(evento(assunto), [aud({ origem: "outlook", tipo: "previa" })])).toBeNull();
    expect(processoDaPrevia(evento("Alinhamento Audiência de Instrução"), [aud({})])).toBeNull();
  });
});

describe("só as prévias de quem marca as reuniões de alinhamento (01/12/2026)", () => {
  const de = (endereco: string) => ({ organizer: { emailAddress: { address: endereco } } });
  it("o domínio do cliente entra; o da equipe e o de outros clientes, não", () => {
    expect(previaDoCliente(de("fulana.exemplo@supermercadospaguemenos.com.br"))).toBe(true);
    expect(previaDoCliente(de("FULANA@SuperMercadosPagueMenos.com.br"))).toBe(true);
    expect(previaDoCliente(de("advogada@bpplaw.com.br"))).toBe(false);
    expect(previaDoCliente(de("advogada@bismarchipires.com.br"))).toBe(false);
    expect(previaDoCliente(de("alguem@supermercadospaguemenos.com.br.exemplo.com"))).toBe(false);
    expect(previaDoCliente({ organizer: null })).toBe(false);
    expect(previaDoCliente(de("pessoa@outro.com.br"), ["outro.com.br"])).toBe(true);
  });
});
