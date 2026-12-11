import { describe, expect, it } from "vitest";
import { alertasDaAudiencia, cidadeDoOrgao, conflitoDaPessoa, entraNaDistribuicao, geraAvisos, local, opcoesDeTroca, proximosDiasUteis, type Contexto } from "./agenda";
import type { Audiencia, PessoaPauta } from "./tipos";

function pessoa(id: string, nome: string, extra: Partial<PessoaPauta> = {}): PessoaPauta {
  return { id, nomeVios: nome, nomeCurto: nome.split(" ")[0]!, sigla: null, userId: null, email: null, whatsapp: null, cargo: null, fazAudiencia: true, coordenacao: false, ativo: true, ...extra };
}

let seq = 0;
function aud(p: Partial<Audiencia>): Audiencia {
  seq += 1;
  return {
    id: `a${seq}`,
    chave: `pje:TRT15:${seq}`,
    origem: "pje",
    tribunal: "TRT15",
    cnj: "0011111-22.2026.5.15.0001",
    inicio: "2026-11-19T13:20:00.000Z",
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
    lidaEm: "2026-11-18T12:00:00.000Z",
    ...p,
  };
}

const pessoas = new Map(
  [pessoa("carla", "Carla Nunes"), pessoa("vera", "Vera Souto"), pessoa("clara", "Clara Antunes"), pessoa("helena", "Helena Prado"), pessoa("marina", "Marina Assis", { fazAudiencia: false })].map(
    (p) => [p.id, p]
  )
);

describe("horário e dias úteis", () => {
  it("mostra no horário de Brasília", () => {
    expect(local("2026-11-19T11:40:00.000Z")).toEqual({ dia: "2026-11-19", hora: "08:40", minutos: 520 });
  });
  it("quarta antes do feriado de sexta vê quinta e segunda", () => {
    const util = (d: string) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) && d !== "2026-11-20";
    expect(proximosDiasUteis("2026-11-18", 2, util)).toEqual(["2026-11-19", "2026-11-23"]);
  });
  it("cidade do órgão", () => {
    expect(cidadeDoOrgao("CON1 - Campinas")).toBe("campinas");
    expect(cidadeDoOrgao("CEJUSC ARARAQUARA - JT Centro Judiciário")).toBe("araraquara");
    expect(cidadeDoOrgao("1ª Vara do Trabalho de Jundiaí")).toBe("jundiai");
  });
});

describe("conflitos", () => {
  it("presencial em Campinas às 9h e vídeo às 10:20: deslocamento", () => {
    const presencial = aud({ inicio: "2026-11-19T12:00:00.000Z", tipo: "inicial", modalidadeTribunal: "presencial", orgao: "CON1 - Campinas" });
    const video = aud({ inicio: "2026-11-19T13:20:00.000Z", tipo: "instrucao" });
    const ctx: Contexto = { pessoas, todas: [presencial, video] };
    expect(conflitoDaPessoa("carla", video, ctx.todas)).toMatchObject({ tipo: "deslocamento", com: { id: presencial.id } });
    expect(alertasDaAudiencia(video, ctx).map((a) => a.tipo)).toContain("deslocamento");
  });

  it("mesmo horário é choque; audiência cancelada não conta", () => {
    const a = aud({ inicio: "2026-11-19T13:15:00.000Z", tipo: "una", titularId: "helena" });
    const b = aud({ inicio: "2026-11-19T13:20:00.000Z" });
    const cancelada = aud({ inicio: "2026-11-19T13:20:00.000Z", titularId: "clara", situacao: "cancelada" });
    expect(conflitoDaPessoa("helena", b, [a, b, cancelada])).toMatchObject({ tipo: "choque" });
    expect(conflitoDaPessoa("clara", b, [a, b, cancelada])).toBeNull();
  });

  it("opções de troca: livre primeiro, choque por último, quem não faz audiência fica de fora", () => {
    const a = aud({ inicio: "2026-11-19T13:15:00.000Z", tipo: "una", titularId: "helena", backupId: null });
    const b = aud({ inicio: "2026-11-19T13:20:00.000Z" });
    const opcoes = opcoesDeTroca(b, "titular", { pessoas, todas: [a, b] });
    expect(opcoes.map((o) => [o.pessoa.id, o.estado])).toEqual([
      ["carla", "atual"],
      ["clara", "livre"],
      ["vera", "atencao"],
      ["helena", "choque"],
    ]);
  });

  it("na backup, o conflito de horário só avisa (01/12/2026)", () => {
    const a = aud({ inicio: "2026-11-19T13:15:00.000Z", tipo: "una", titularId: "helena", backupId: null });
    const b = aud({ inicio: "2026-11-19T13:20:00.000Z" });
    const helena = opcoesDeTroca(b, "backup", { pessoas, todas: [a, b] }).find((o) => o.pessoa.id === "helena");
    expect(helena).toMatchObject({ estado: "atencao" });
    expect(helena?.texto).toMatch(/^Em outra audiência no horário/);
  });
});

describe("alertas", () => {
  it("sem titular, cedo, sem link e mudança no PJe", () => {
    const a = aud({ inicio: "2026-11-19T11:40:00.000Z", titularId: null, linkSala: null, mudancas: ["tipo"] });
    const tipos = alertasDaAudiencia(a, { pessoas, todas: [a] }).map((x) => [x.tipo, x.grave]);
    expect(tipos).toEqual([
      ["sem_titular", true],
      ["mudou", true],
      ["cedo", false],
      ["sem_link", false],
    ]);
  });
  it("mudança conferida some; cancelada pede conferência até ser conferida", () => {
    const conferida = aud({ mudancas: ["horario"], mudancaConferidaEm: "2026-11-18T12:00:00Z" });
    expect(alertasDaAudiencia(conferida, { pessoas, todas: [conferida] })).toEqual([]);
    const cancelada = aud({ situacao: "cancelada" });
    expect(alertasDaAudiencia(cancelada, { pessoas, todas: [cancelada] })[0]).toMatchObject({ tipo: "cancelada", grave: true });
  });
  it("VIOS com outro horário e híbrida sem escolha da equipe", () => {
    const a = aud({ viosInicio: "2026-11-19T14:20:00.000Z", modalidadeTribunal: "hibrida", linkSala: null });
    const tipos = alertasDaAudiencia(a, { pessoas, todas: [a] }).map((x) => x.tipo);
    expect(tipos).toEqual(["vios_diverge", "a_completar"]);
  });
});

describe("Ex-Cliente", () => {
  it("fica fora da distribuição e dos avisos: sem alerta de titular, sem choque e sem WhatsApp/Outlook", () => {
    const ex = aud({ exCliente: true, titularId: null, linkSala: null });
    expect(entraNaDistribuicao(ex)).toBe(false);
    expect(geraAvisos(ex)).toBe(false);
    expect(alertasDaAudiencia(ex, { pessoas, todas: [ex] }).map((x) => x.tipo)).not.toContain("sem_titular");
    const comTitular = aud({ exCliente: true, titularId: "carla", inicio: "2026-11-19T13:00:00.000Z" });
    const outra = aud({ titularId: "carla", inicio: "2026-11-19T13:00:00.000Z" });
    expect(conflitoDaPessoa("carla", outra, [outra, comTitular])).toBeNull();
    const ativa = aud({ titularId: "carla", inicio: "2026-11-19T13:00:00.000Z" });
    expect(conflitoDaPessoa("carla", outra, [outra, ativa])).toMatchObject({ tipo: "choque" });
  });
  it("cliente ativo continua na distribuição e nos avisos", () => {
    const a = aud({ exCliente: false });
    expect(entraNaDistribuicao(a)).toBe(true);
    expect(geraAvisos(a)).toBe(true);
  });
});

describe("Não compareceremos (BP)", () => {
  it("fica fora da distribuição e dos avisos, e não prende a agenda de ninguém", () => {
    const nao = aud({ naoComparecer: true, titularId: "carla", inicio: "2026-11-19T13:00:00.000Z" });
    expect(entraNaDistribuicao(nao)).toBe(false);
    expect(geraAvisos(nao)).toBe(false);
    const outra = aud({ titularId: "carla", inicio: "2026-11-19T13:00:00.000Z" });
    expect(conflitoDaPessoa("carla", outra, [outra, nao])).toBeNull();
  });
  it("prévia não leva o alerta de antes das 10h", () => {
    const previa = aud({ tipo: "previa", origem: "outlook", inicio: "2026-11-19T11:00:00.000Z" });
    expect(alertasDaAudiencia(previa, { pessoas, todas: [previa] }).map((x) => x.tipo)).not.toContain("cedo");
  });
});

describe("mesma vara e mesmo juiz: em sequência, não é conflito (10/12/2026)", () => {
  const juiza = "PAULA ARAUJO OLIVEIRA LEVY";
  const tipos = (a: Audiencia, ctx: Contexto) => alertasDaAudiencia(a, ctx).map((x) => x.tipo);

  it("UNA 14:20 e 15:00 com a mesma juíza (0011360-42 e a da Vanessa): dá para escolher, sem alerta de conflito", () => {
    const das15 = aud({ inicio: "2026-12-15T18:00:00.000Z", tipo: "una", modalidadeTribunal: "presencial", sala: juiza, titularId: "vera", backupId: null });
    const das1420 = aud({ inicio: "2026-12-15T17:20:00.000Z", tipo: "una", modalidadeTribunal: "presencial", sala: "Paula Araújo  Oliveira Levy", titularId: "carla", backupId: null });
    const ctx: Contexto = { pessoas, todas: [das15, das1420] };
    expect(conflitoDaPessoa("vera", das1420, ctx.todas)).toMatchObject({ tipo: "sequencia", com: { id: das15.id } });
    expect(opcoesDeTroca(das1420, "titular", ctx).find((o) => o.pessoa.id === "vera")).toMatchObject({ estado: "atencao", texto: "Mesmo juiz · UNA das 15:00 (Jundiai), em sequência" });
    const trocada = { ...das1420, titularId: "vera" };
    const depois: Contexto = { pessoas, todas: [das15, trocada] };
    expect(tipos(trocada, depois)).not.toContain("choque");
    expect(tipos(das15, depois)).not.toContain("choque");
    expect(tipos(trocada, depois)).not.toContain("deslocamento");
  });

  it("mesma vara com outro juiz no horário segue sendo conflito", () => {
    const outroJuiz = aud({ inicio: "2026-12-16T17:30:00.000Z", tipo: "instrucao", sala: "MARCELO CARLOS FERREIRA", titularId: "vera" });
    const nova = aud({ inicio: "2026-12-16T17:15:00.000Z", tipo: "inicial", sala: juiza, backupId: null });
    const ctx: Contexto = { pessoas, todas: [outroJuiz, nova] };
    expect(conflitoDaPessoa("vera", nova, ctx.todas)).toMatchObject({ tipo: "choque" });
    expect(opcoesDeTroca(nova, "titular", ctx).find((o) => o.pessoa.id === "vera")?.estado).toBe("choque");
  });

  it("sem o juiz (sala vazia), a vara sozinha não libera", () => {
    const a = aud({ inicio: "2026-12-15T18:00:00.000Z", tipo: "una", titularId: "vera", sala: null });
    const b = aud({ inicio: "2026-12-15T17:20:00.000Z", tipo: "una", sala: juiza });
    expect(conflitoDaPessoa("vera", b, [a, b])).toMatchObject({ tipo: "choque" });
  });

  it("um choque com outra vara vale mais que a sequência", () => {
    const mesmaJuiza = aud({ inicio: "2026-12-15T18:00:00.000Z", tipo: "una", sala: juiza, titularId: "vera" });
    const outraVara = aud({ inicio: "2026-12-15T17:40:00.000Z", tipo: "una", orgao: "CON1 - Campinas", sala: "GUSTAVO ZABEU VASEN", titularId: "vera" });
    const nova = aud({ inicio: "2026-12-15T17:20:00.000Z", tipo: "una", sala: juiza });
    expect(conflitoDaPessoa("vera", nova, [mesmaJuiza, outraVara, nova])).toMatchObject({ tipo: "choque", com: { id: outraVara.id } });
  });

  it("backup na audiência seguinte do mesmo juiz não vira 'backup ocupada'; com outro juiz, vira", () => {
    const daVera = aud({ inicio: "2026-12-15T18:00:00.000Z", tipo: "una", sala: juiza, titularId: "vera", backupId: null });
    const comBackup = aud({ inicio: "2026-12-15T17:20:00.000Z", tipo: "una", sala: juiza, titularId: "carla", backupId: "vera" });
    expect(tipos(comBackup, { pessoas, todas: [daVera, comBackup] })).not.toContain("backup_ocupado");
    const outroJuiz = { ...daVera, sala: "MARCELO CARLOS FERREIRA" };
    expect(tipos(comBackup, { pessoas, todas: [outroJuiz, comBackup] })).toContain("backup_ocupado");
  });
});
