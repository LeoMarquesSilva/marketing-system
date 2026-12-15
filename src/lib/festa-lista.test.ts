import { describe, expect, it } from "vitest";
import {
  buildLista,
  dietaryGroups,
  filterParties,
  isListaLinkOpen,
  isListaToken,
  listaDietaryOf,
  listaParties,
  parseListaLink,
  type ListaRow,
} from "./festa-lista";
import { buildListaWorkbook, listaFileName } from "./festa-lista-excel";

const NOW = "2026-12-15T17:32:00.000Z";

/** Convite como vem do banco, com tudo o que NÃO pode sair. */
function row(extra: Partial<ListaRow> & { name: string }): ListaRow {
  const full = {
    guest_type: "cliente",
    confirmation_status: "confirmado",
    company: null,
    notes: "Incluído por Felipe Camargo em 11/12/2026. Cargo: Empresário. OBSERVACAO-INTERNA",
    plus_one: false,
    plus_one_name: null,
    transport: null,
    dietary_info: null,
    dietary_restrictions: null,
    id: "11111111-2222-3333-4444-555555555555",
    phone: "(19) 99999-1234",
    email: "pessoa@empresa.com.br",
    invite_token: "TOKENDOCONVITE16",
    sender_user_id: "99999999-8888-7777-6666-555555555555",
    sender_name: "Responsavel Interno",
    hr_employee_id: "77777777-8888-7777-6666-555555555555",
    ...extra,
  };
  return full as ListaRow;
}

const ROWS: ListaRow[] = [
  row({
    name: "Daniel Garcia",
    guest_type: "parceiro",
    dietary_info: { guest: { restrictions: ["religiosa"], notes: "Não come carne suína" }, plusOne: null },
    dietary_restrictions: "Restrição religiosa (Não come carne suína)",
  }),
  row({ name: "Ana Souza", company: "Grupo Alfa", plus_one: true, plus_one_name: "Bruno Lima", dietary_info: { guest: { restrictions: ["nenhuma"], notes: null }, plusOne: { restrictions: ["gluten"], notes: null } } }),
  row({ name: "Carlos Dias", company: "Grupo Beta", plus_one: true, plus_one_name: null }),
  row({ name: "Marina Reis", guest_type: "colaborador", transport: "ida_volta", department: "Trabalhista", registrationDietary: { restrictions: ["alergia"], notes: "camarão" }, notes: "Cadastro do escritório · Trabalhista" }),
  row({ name: "Paulo Nunes", guest_type: "colaborador", transport: "so_ida", plus_one: true, plus_one_name: "Rita Nunes", notes: "Cadastro do escritório · Cível" }),
  row({ name: "Consultora da Casa", guest_type: "colaborador", transport: "so_volta", notes: "Consultoria Estratégica (consultor, sem ficha no RH)" }),
  row({ name: "Tia do Sócio", guest_type: "convidado_externo", notes: "Familiar de sócio · Família do Gustavo (tia)" }),
  row({ name: "Recusou Presença", confirmation_status: "recusado" }),
  row({ name: "Ainda Sem Resposta", confirmation_status: "sem_resposta", plus_one: true, plus_one_name: "Outra Pessoa" }),
];

describe("lista da organizadora: o que sai", () => {
  const lista = buildLista(ROWS, NOW);
  const json = JSON.stringify(lista);

  it("não leva telefone, e-mail, observações, código do convite, ids nem responsável", () => {
    for (const secret of ["99999-1234", "@empresa.com.br", "OBSERVACAO-INTERNA", "Felipe Camargo", "TOKENDOCONVITE16", "11111111-2222", "99999999-8888", "77777777-8888", "Responsavel Interno", "Gustavo", "ficha no RH"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("não leva quem recusou nem quem não respondeu (nem o acompanhante deles)", () => {
    expect(json).not.toMatch(/Recusou|Ainda Sem|Outra Pessoa|recusado|sem_resposta/);
  });

  it("cada pessoa sai só com os campos combinados", () => {
    const allowed = ["category", "companionOf", "dietary", "group", "name", "nameMissing", "outbound", "returning"];
    for (const person of lista.people) {
      expect(Object.keys(person).sort()).toEqual(allowed);
      expect(Object.keys(person.dietary).sort()).toEqual(["status", "text"]);
    }
    expect(Object.keys(lista).sort()).toEqual(["bus", "categories", "companions", "guests", "people", "total", "updatedAt"]);
  });

  it("diz o que a pessoa não come, sem o motivo religioso", () => {
    expect(lista.people.find((person) => person.name === "Daniel Garcia")?.dietary).toEqual({ status: "informada", text: "Não come carne suína" });
    expect(json).not.toMatch(/relig/i);
  });

  it("conta cada pessoa uma vez, com o acompanhante logo depois de quem o leva", () => {
    expect(lista).toMatchObject({ total: 10, guests: 7, companions: 3, updatedAt: NOW });
    expect(lista.people.slice(0, 2).map((person) => person.name)).toEqual(["Ana Souza", "Bruno Lima"]);
    expect(lista.people[1]).toMatchObject({ companionOf: "Ana Souza", nameMissing: false, category: "clientes" });
    expect(lista.categories.reduce((sum, item) => sum + item.total, 0)).toBe(lista.total);
    expect(Object.fromEntries(lista.categories.map((item) => [item.key, item.total]))).toEqual({ equipe: 3, clientes: 4, consultores: 2, familia: 1 });
  });

  it("acompanhante sem nome aparece como aguardando nome", () => {
    const missing = "1 acompanhante (aguardando nome)";
    expect(lista.people.find((person) => person.companionOf === "Carlos Dias")).toMatchObject({ name: missing, nameMissing: true });
    for (const typed of ["Acompanhante", "  esposa ", "CARLOS DIAS", "a definir"]) {
      const single = buildLista([row({ name: "Carlos Dias", plus_one: true, plus_one_name: typed })], NOW);
      expect(single.people[1].name).toBe(missing);
    }
  });

  it("conta o micro-ônibus como na planilha de transporte (o acompanhante segue quem o leva)", () => {
    expect(lista.bus).toEqual({ outbound: 3, returning: 2 });
  });

  it("equipe sai com a área e a restrição da ficha cadastral", () => {
    expect(lista.people.find((person) => person.name === "Marina Reis")).toMatchObject({ group: "Trabalhista", dietary: { text: "Alergia alimentar (camarão)" } });
  });
});

describe("restrição alimentar para a cozinha", () => {
  it("nunca conta a religião, mesmo escrita no detalhe", () => {
    for (const notes of ["Sou judeu, não como porco", "Comida kosher", "halal", "Adventista", "Por motivos religiosos", "Minha fé não permite", "muçulmana", "cristão", "Não como carne na Quaresma"]) {
      for (const restrictions of [["religiosa"], ["outra"], ["religiosa", "outra"]]) {
        expect(listaDietaryOf({ restrictions, notes })).toEqual({ status: "informada", text: "Restrição a detalhar com o escritório" });
      }
      expect(listaDietaryOf({ restrictions: ["vegetariano", "religiosa"], notes }).text).toBe("Vegetariano (detalhar com o escritório)");
    }
  });

  it("não leva nome de doença, só o que muda o preparo", () => {
    for (const notes of ["Diabetes", "Sou diabética", "Hipertensão", "Fiz cirurgia bariátrica", "Gestante"]) {
      expect(listaDietaryOf({ restrictions: ["outra"], notes }).text).toBe("Restrição a detalhar com o escritório");
    }
    expect(listaDietaryOf({ restrictions: ["outra"], notes: "Celíaco" }).text).toBe("Celíaco");
  });

  it("mantém os detalhes de comida", () => {
    expect(listaDietaryOf({ restrictions: ["alergia", "lactose"], notes: "amendoim e cristais de sal" }).text).toBe("Sem lactose, Alergia alimentar (amendoim e cristais de sal)");
    expect(listaDietaryOf({ restrictions: ["outra"], notes: "não come frutos do mar" }).text).toBe("Não come frutos do mar");
    expect(listaDietaryOf({ restrictions: ["alergia"], notes: null }).text).toBe("Alergia alimentar (detalhar com o escritório)");
    expect(listaDietaryOf({ restrictions: ["vegano"], notes: null }).text).toBe("Vegano");
  });

  it("separa quem não tem restrição de quem não informou", () => {
    expect(listaDietaryOf({ restrictions: ["nenhuma"], notes: null }).status).toBe("nenhuma");
    expect(listaDietaryOf(null).status).toBe("nao_informada");
    expect(listaDietaryOf({ restrictions: [] }).status).toBe("nao_informada");
  });

  it("limpa a resposta antiga, gravada só em texto", () => {
    const people = buildLista([row({ name: "Ana", plus_one: true, plus_one_name: "Beto Lima", dietary_restrictions: "Vegano, Restrição religiosa (não come porco) · Convidado: Restrição religiosa (não come carne suína)" })], NOW).people;
    expect(people.map((person) => person.dietary.text)).toEqual(["Vegano (não come porco)", "Não come carne suína"]);
    const only = buildLista([row({ name: "Ana", dietary_restrictions: "Restrição religiosa" })], NOW).people[0];
    expect(only.dietary.text).toBe("Restrição a detalhar com o escritório");
    expect(buildLista([row({ name: "Ana", dietary_restrictions: "Nenhuma" })], NOW).people[0].dietary.status).toBe("nenhuma");
  });
});

describe("busca, filtro e visões", () => {
  const parties = listaParties(buildLista(ROWS, NOW).people);

  it("acha pelo nome do acompanhante ou pela empresa, sem acento e em qualquer ordem", () => {
    expect(filterParties(parties, "lima bruno", null).map((party) => party.guest.name)).toEqual(["Ana Souza"]);
    expect(filterParties(parties, "grupo beta", null).map((party) => party.guest.name)).toEqual(["Carlos Dias"]);
    expect(filterParties(parties, "socio", null).map((party) => party.guest.name)).toEqual(["Tia do Sócio"]);
    expect(filterParties(parties, "", "consultores").map((party) => party.guest.name)).toEqual(["Consultora da Casa", "Daniel Garcia"]);
    expect(filterParties(parties, "ana", "equipe")).toEqual([]);
  });

  it("agrupa as pessoas por restrição", () => {
    expect(dietaryGroups(buildLista(ROWS, NOW).people).map((group) => [group.text, group.people.map((person) => person.name)])).toEqual([
      ["Alergia alimentar (camarão)", ["Marina Reis"]],
      ["Não come carne suína", ["Daniel Garcia"]],
      ["Sem glúten", ["Bruno Lima"]],
    ]);
  });
});

describe("link da organizadora", () => {
  const token = "a".repeat(43);

  it("só aceita código longo", () => {
    expect(isListaToken(token)).toBe(true);
    for (const bad of ["", "exemplo", "dYCBd-lK1RXo0Nbh", `${"a".repeat(40)}/x`, null]) expect(isListaToken(bad)).toBe(false);
  });

  it("desligado, vencido ou mal configurado não abre", () => {
    const now = new Date(NOW);
    expect(isListaLinkOpen(parseListaLink({ token, active: true }), now)).toBe(true);
    expect(isListaLinkOpen(parseListaLink({ token, active: true, expiresAt: "2026-12-19T03:00:00Z" }), now)).toBe(true);
    for (const value of [null, undefined, "texto", {}, { token }, { token, active: false }, { token, active: "true" }, { token: "curto", active: true }, { token, active: true, expiresAt: "2026-12-15T17:00:00Z" }, { token, active: true, expiresAt: "ontem" }]) {
      expect(isListaLinkOpen(parseListaLink(value), now)).toBe(false);
    }
  });
});

describe("Excel da lista", () => {
  const book = buildListaWorkbook(buildLista([...ROWS, row({ name: '=HYPERLINK("http://x")' })], NOW));

  it("tem a lista, as restrições e o embarque, sem fórmula vinda de nome digitado", () => {
    expect(book.SheetNames).toEqual(["Confirmados", "Restrições alimentares", "Micro-ônibus ida", "Micro-ônibus volta"]);
    for (const sheet of Object.values(book.Sheets)) {
      for (const [ref, cell] of Object.entries(sheet)) if (!ref.startsWith("!")) expect(cell.f).toBeUndefined();
    }
    expect(book.Sheets["Micro-ônibus ida"]["B5"].v).toBe("Marina Reis");
    expect(JSON.stringify(book)).not.toMatch(/relig|99999-1234|@empresa|OBSERVACAO/i);
  });

  it("leva o dia e a hora no nome do arquivo", () => {
    expect(listaFileName(NOW)).toBe("Festa 10 anos - confirmados (15-12 14h32).xlsx");
  });
});
