import { describe, expect, it } from "vitest";
import {
  CAMPO,
  acoesPermitidas,
  ciDoLink,
  daCentral,
  diaDaCentral,
  lerFormulario,
  linkDoVios,
  observacaoComModelo,
  paraCentral,
  statusDaCentral,
  TEXTO_MODELO,
  tipoDaCentral,
} from "./regras";
import type { AtorPastas, Solicitacao } from "./tipos";

const cadastro: AtorPastas = { nome: "Natalia Borges Breve", userId: "u-natalia", trata: true, admin: false };
const juridico: AtorPastas = { nome: "Caroline Simel Abdalla", userId: "u-carol", trata: false, admin: false };
const outro: AtorPastas = { nome: "Renato Rossetti Vallim de Castro", userId: "u-renato", trata: false, admin: false };

const pedido = { status: "pendente", assumidoPor: null, solicitante: "Caroline Simel Abdalla", solicitanteUserId: "u-carol" } as const;

describe("acoesPermitidas", () => {
  it("o cadastro assume, conclui, devolve, edita e cancela o pendente", () => {
    expect(acoesPermitidas(pedido, cadastro)).toEqual(["assumir", "concluir", "devolver", "editar", "cancelar"]);
  });

  it("quem assumiu pode soltar; outro do cadastro pode pegar para si", () => {
    expect(acoesPermitidas({ ...pedido, assumidoPor: "NATÁLIA BORGES BREVE" }, cadastro)).toContain("soltar");
    expect(acoesPermitidas({ ...pedido, assumidoPor: "Maria Julia Pereira" }, cadastro)).toContain("assumir");
  });

  it("quem pediu edita só enquanto ninguém assumiu, e cancela o próprio pedido", () => {
    expect(acoesPermitidas(pedido, juridico)).toEqual(["editar", "cancelar"]);
    expect(acoesPermitidas({ ...pedido, assumidoPor: "Maria Julia Pereira" }, juridico)).toEqual(["cancelar"]);
    // Pedido importado da lista, só com o nome de quem criou.
    expect(acoesPermitidas({ ...pedido, solicitanteUserId: null }, juridico)).toEqual(["editar", "cancelar"]);
  });

  it("o pedido de outra pessoa não tem ação para o jurídico", () => {
    expect(acoesPermitidas(pedido, outro)).toEqual([]);
    expect(acoesPermitidas({ ...pedido, status: "corrigir" }, outro)).toEqual([]);
  });

  it("o devolvido volta com a correção de quem pediu; a conferência e a reabertura são do cadastro", () => {
    expect(acoesPermitidas({ ...pedido, status: "corrigir" }, juridico)).toEqual(["corrigir", "cancelar"]);
    expect(acoesPermitidas({ ...pedido, status: "conferir" }, juridico)).toEqual([]);
    expect(acoesPermitidas({ ...pedido, status: "conferir" }, cadastro)).toEqual(["conferir", "voltar"]);
    expect(acoesPermitidas({ ...pedido, status: "cumprido" }, cadastro)).toEqual(["reabrir"]);
    expect(acoesPermitidas({ ...pedido, status: "cancelado" }, juridico)).toEqual([]);
  });
});

describe("lerFormulario", () => {
  const completo = {
    tipo: "abertura_agendamentos",
    processo: " 0012559-98.2026.5.15.0045 ",
    departamento: "TRABALHISTA",
    area: "TRABALHISTA",
    tipoAcao: "Reclamação Trabalhista",
    cliente: "ABITI COMERCIO DE VESTUARIO LTDA",
    demandaRisco: true,
    descricao: "Fluxo de defesa com base na data da audiência UNA",
    observacao: "Fluxo de defesa e compromisso de audiência UNA: 27/01/2027 09:00\r\n",
    enviar: { responsavel: "Pamela Klava Senna Patricio", data: "2026-12-01" },
    revisar: { responsavel: "", data: "" },
    protocolo: { responsavel: "Caroline Simel Abdalla", data: "2026-12-03" },
  };

  it("aceita o formulário completo e limpa espaços", () => {
    const { dados, erros } = lerFormulario(completo);
    expect(erros).toEqual({});
    expect(dados.processo).toBe("0012559-98.2026.5.15.0045");
    expect(dados.observacao).toBe("Fluxo de defesa e compromisso de audiência UNA: 27/01/2027 09:00");
    expect(dados.revisar).toEqual({ responsavel: null, data: null });
    expect(dados.protocolo).toEqual({ responsavel: "Caroline Simel Abdalla", data: "2026-12-03" });
    expect(dados.demandaRisco).toBe(true);
  });

  it("aponta os obrigatórios do Power Apps", () => {
    const { erros } = lerFormulario({ tipo: "x", enviar: { data: "2026-02-30" } });
    expect(Object.keys(erros).sort()).toEqual(
      ["area", "cliente", "departamento", "descricao", "enviar", "enviarData", "observacao", "processo", "tipo", "tipoAcao"].sort()
    );
  });

  it("recusa texto maior que a coluna da lista", () => {
    expect(lerFormulario({ ...completo, descricao: "x".repeat(256) }).erros.descricao).toMatch(/255/);
  });
});

describe("observacaoComModelo", () => {
  it("põe o modelo na observação vazia e troca um modelo pelo outro", () => {
    const dd = observacaoComModelo("", "Due Diligence Prospect");
    expect(dd).toBe(TEXTO_MODELO["Due Diligence Prospect"]);
    expect(observacaoComModelo(dd, "Proposta / Contrato Honorários")).toBe(TEXTO_MODELO["Proposta / Contrato Honorários"]);
    expect(observacaoComModelo(dd, "Reclamação Trabalhista")).toBe("");
  });

  it("nunca escreve por cima do que a pessoa digitou", () => {
    expect(observacaoComModelo("Agendar defesa", "Due Diligence Prospect")).toBe("Agendar defesa");
  });
});

describe("link do VIOS", () => {
  it("aceita o link colado ou só o CI", () => {
    expect(linkDoVios("61674", "abertura")).toBe("https://bp.vios.com.br/index.php?pag=sys/processos/processos-vis.php&processos_id=61674");
    expect(linkDoVios("61681", "servico")).toBe("https://bp.vios.com.br/index.php?pag=sys/processos/pastas-vis.php&processos_id=61681");
    expect(linkDoVios("https://bp.vios.com.br/index.php?pag=sys%2Fprocessos%2Fpxe.php&pxe_id=950179", "abertura")).toContain("pxe_id=950179");
    expect(linkDoVios("bp.vios.com.br/index.php?pag=sys/processos/processos-vis.php&processos_id=1", "abertura")).toMatch(/^https:\/\/bp\.vios/);
  });

  it("recusa o que não é do VIOS", () => {
    expect(linkDoVios("https://bpplaw2.sharepoint.com/x", "abertura")).toBeNull();
    expect(linkDoVios("pasta aberta", "abertura")).toBeNull();
  });

  it("acha o CI da pasta ou da tarefa", () => {
    expect(ciDoLink("https://bp.vios.com.br/index.php?pag=sys%2Fprocessos%2Fprocessos-vis.php&processos_id=61676")).toEqual({ tipo: "pasta", ci: "61676" });
    expect(ciDoLink("https://bp.vios.com.br/?pag=sys%2Fprocessos%2Fpxe.php&pxe_id=935498")).toEqual({ tipo: "tarefa", ci: "935498" });
    expect(ciDoLink(null)).toBeNull();
  });
});

describe("lista do SharePoint", () => {
  it("traduz status e tipo, inclusive os antigos", () => {
    expect(statusDaCentral("Iniciado")).toBe("conferir");
    expect(statusDaCentral("Jurídico - Corrigir")).toBe("corrigir");
    expect(statusDaCentral("Revisado")).toBe("cumprido");
    expect(statusDaCentral(undefined)).toBe("pendente");
    expect(tipoDaCentral("Abertura de Pasta Com Agendamentos")).toBe("abertura_agendamentos");
    expect(tipoDaCentral("Serviço")).toBe("servico");
    expect(tipoDaCentral(undefined)).toBeNull();
  });

  it("lê as datas à meia-noite de Brasília", () => {
    expect(diaDaCentral("2026-11-30T03:00:00Z")).toBe("2026-11-30");
    expect(diaDaCentral("2026-11-16T02:00:00Z")).toBe("2026-11-15");
    expect(diaDaCentral(null)).toBeNull();
  });

  const pessoas: Record<string, { nome: string; email: string }> = {
    "12": { nome: "Samuel Willian Silva", email: "samuel@bismarchipires.com.br" },
    "426": { nome: "Natalia Borges Breve", email: "natalia@bismarchipires.com.br" },
    "482": { nome: "Gabriella Borim Assumpção", email: "gabriella@bismarchipires.com.br" },
  };
  const pessoa = (id: unknown) => pessoas[String(id)] ?? null;

  it("lê o item da lista (o 65104, agravo do fluxo de protocolo)", () => {
    const item = daCentral(
      {
        id: "65104",
        [CAMPO.processo]: "4181545-27.2026.8.26.0000",
        [CAMPO.descricao]: "AGRAVO DE INSTRUMENTO - CI 935620",
        [CAMPO.observacao]: "VERIFICAR ABERT/PASTA ATUALIZAÇÃO \r\n\r\nOBS, DO PROTOCOLO: protocolo de agravo feito pelo jurídico",
        [CAMPO.status]: "Iniciado",
        [CAMPO.tipo]: "Abertura de Pasta",
        [CAMPO.cliente]: "DISEP - DISTRIBUIDORA DE ALIMENTOS E RACAO LTDA",
        [CAMPO.risco]: false,
        [CAMPO.enviar]: "482",
        [CAMPO.dataEnviar]: "2026-11-26T03:00:00Z",
        [CAMPO.agendadoPor]: "426",
        [CAMPO.link]: "https://bp.vios.com.br/index.php?pag=sys/processos/processos-vis.php&processos_id=61674",
        [CAMPO.autor]: "12",
        [CAMPO.editor]: "426",
        Created: "2026-11-27T16:22:14Z",
        Modified: "2026-11-27T20:12:37Z",
        Attachments: false,
      },
      pessoa
    );
    expect(item).toMatchObject({
      sharepointId: "65104",
      tipo: "abertura",
      status: "conferir",
      sharepointStatus: "Iniciado",
      solicitante: "Samuel Willian Silva",
      assumidoPor: "Natalia Borges Breve",
      enviar: { responsavel: "Gabriella Borim Assumpção", data: "2026-11-26" },
      revisar: { responsavel: null, data: null },
      departamento: null,
      editor: "Natalia Borges Breve",
    });
    expect(item?.observacao).toBe("VERIFICAR ABERT/PASTA ATUALIZAÇÃO \n\nOBS, DO PROTOCOLO: protocolo de agravo feito pelo jurídico");
  });

  it("ignora o agendamento comum (sem o tipo de abertura)", () => {
    expect(daCentral({ id: "1", [CAMPO.status]: "Pendente" }, pessoa)).toBeNull();
  });

  const base = {
    tipo: "abertura_agendamentos",
    processo: "0012559-98.2026.5.15.0045",
    departamento: "TRABALHISTA",
    area: "TRABALHISTA",
    tipoAcao: "Reclamação Trabalhista",
    cliente: "ABITI COMERCIO DE VESTUARIO LTDA",
    demandaRisco: false,
    descricao: "Fluxo de defesa",
    observacao: "Defesa e audiência UNA",
    enviar: { responsavel: "Gabriella Borim Assumpção", data: "2026-12-01" },
    revisar: { responsavel: "Fulano Sem Cadastro", data: "2026-12-02" },
    protocolo: { responsavel: null, data: null },
    status: "pendente",
    sharepointStatus: null,
    sharepointId: null,
    assumidoPor: null,
    linkVios: null,
    inconsistencia: null,
    inconsistenciaMotivo: null,
    canceladoMotivo: null,
    canceladoPor: null,
  } satisfies Partial<Solicitacao>;
  const lookupId = (nome: string | null) => Object.entries(pessoas).find(([, p]) => p.nome === nome)?.[0] ?? null;

  it("monta o item novo, sem a pessoa que o site não conhece", () => {
    const campos = paraCentral(base, { lookupId, tiposDeAcao: new Set(["Reclamação Trabalhista"]), agora: "2026-11-30T18:00:00.000Z" });
    expect(campos).toMatchObject({
      [CAMPO.status]: "Pendente",
      [CAMPO.tipo]: "Abertura de Pasta Com Agendamentos",
      [CAMPO.enviar]: "482",
      [CAMPO.dataEnviar]: "2026-12-01T03:00:00Z",
      [CAMPO.dataRevisar]: "2026-12-02T03:00:00Z",
      [CAMPO.tipoAcao]: "Reclamação Trabalhista",
      [CAMPO.dataAtual]: "2026-11-30T18:00:00.000Z",
    });
    expect(campos).not.toHaveProperty(CAMPO.revisar);
    expect(campos).not.toHaveProperty(CAMPO.agendadoPor);
  });

  it("devolve o andamento sem trocar um status antigo que já equivale", () => {
    const concluido = { ...base, sharepointId: "65132", status: "conferir" as const, sharepointStatus: "Pendente", assumidoPor: "Natalia Borges Breve", linkVios: "https://bp.vios.com.br/x?processos_id=1" };
    const campos = paraCentral(concluido, { lookupId, tiposDeAcao: null, agora: "x" });
    expect(campos).toMatchObject({ [CAMPO.status]: "Iniciado", [CAMPO.agendadoPor]: "426", [CAMPO.link]: concluido.linkVios });
    expect(campos).not.toHaveProperty(CAMPO.dataAtual);
    const revisado = paraCentral({ ...concluido, status: "cumprido", sharepointStatus: "Revisado" }, { lookupId, tiposDeAcao: null, agora: "x" });
    expect(revisado).not.toHaveProperty(CAMPO.status);
  });

  it("deixa fora o tipo de ação que a coluna não aceita e anota o cancelamento", () => {
    const campos = paraCentral(
      { ...base, tipoAcao: "Ação inventada", status: "cancelado", canceladoMotivo: "Pedido em dobro", canceladoPor: "Natalia Borges Breve" },
      { lookupId, tiposDeAcao: new Set(["Reclamação Trabalhista"]), agora: "x" }
    );
    expect(campos).not.toHaveProperty(CAMPO.tipoAcao);
    expect(campos[CAMPO.revisaoObservacao]).toBe("Cancelado no ORQESTRAI por Natalia Borges Breve: Pedido em dobro");
  });
});
