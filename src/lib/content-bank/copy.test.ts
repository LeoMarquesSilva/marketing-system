import { describe, expect, it } from "vitest";
import { checkCaption, checkTeamMessage, creditLine, ensureLinksBlock, stripDashes } from "./copy";

const LEGENDA_OK = `🕑 Tempo de leitura: 2 minutos

Falha em airbag: a concessionária também pode responder?

A 4ª Turma do STJ reconheceu que montadora e concessionária respondem solidariamente pelas lesões causadas ao condutor.

Na prática, quem vende o veículo integra a cadeia de fornecimento.

Ficou com alguma dúvida? Clique no link da bio e fale com nossa equipe.

Por: Dr. Giovani Pina de Freitas | BP - Cível

.
.
.

Hashtags:

#bismarchipires #direitocivel #consumidor #stj #responsabilidade #airbag #empresas #campinas #sp`;

const MENSAGEM_OK = `🚨 Novo post carrossel publicado! 🚨

Já está no ar o conteúdo sobre a responsabilidade da concessionária por falha em airbag.

O post aborda a decisão do STJ que reconheceu a responsabilidade solidária de montadora e concessionária pelas lesões causadas ao condutor, além do ponto em que o tribunal reduziu o valor da indenização e do que isso sinaliza para toda a cadeia de fornecimento.

Conteúdo elaborado pelo Dr. Giovani Pina de Freitas | BP - Cível.

Curtam, comentem e compartilhem para ampliarmos o alcance do conteúdo.

Instagram: [INSERIR LINK]
LinkedIn: [INSERIR LINK]`;

describe("conferência da legenda", () => {
  it("aprova uma legenda de carrossel jurídico no padrão do guia", () => {
    expect(checkCaption(LEGENDA_OK, "carrossel_juridico").every((check) => check.ok)).toBe(true);
  });

  it("aponta travessão, hashtag maiúscula, expressão evitada e tempo de leitura fora do carrossel", () => {
    const ruim = LEGENDA_OK.replace("Na prática", "Mais do que isso — na prática").replace("#airbag", "#Airbag");
    const checks = checkCaption(ruim, "imagem_unica_juridica");
    const falhas = checks.filter((check) => !check.ok).map((check) => check.label);
    expect(falhas.some((label) => label.includes("travessão"))).toBe(true);
    expect(falhas.some((label) => label.includes("maiúscula"))).toBe(true);
    expect(falhas.some((label) => label.includes("mais do que"))).toBe(true);
    expect(falhas.some((label) => label.includes("Sem tempo de leitura"))).toBe(true);
  });
});

describe("conferência da mensagem do grupo", () => {
  it("aprova a mensagem no padrão do guia", () => {
    expect(checkTeamMessage(MENSAGEM_OK, "carrossel_juridico").every((check) => check.ok)).toBe(true);
  });

  it("em Reels, pede 'Vídeo apresentado por'", () => {
    const checks = checkTeamMessage(MENSAGEM_OK, "reels_juridico");
    expect(checks.find((check) => check.label.startsWith("Reels"))?.ok).toBe(false);
  });

  it("aponta hashtag e falta dos links no fim", () => {
    const sem = MENSAGEM_OK.replace("Instagram: [INSERIR LINK]\nLinkedIn: [INSERIR LINK]", "#bismarchipires");
    const falhas = checkTeamMessage(sem, "carrossel_juridico").filter((check) => !check.ok).map((check) => check.label);
    expect(falhas).toContain("Sem hashtags");
    expect(falhas).toContain("Instagram e LinkedIn no fim");
  });
});

describe("autoria e ajustes", () => {
  it("usa Dr./Dra. só para advogado com gênero no RH e nome completo", () => {
    expect(creditLine([{ name: "Giovani Pina de Freitas", gender: "M", position: "Advogado Pleno", oab: null }], "Cível")).toBe(
      "Por: Dr. Giovani Pina de Freitas | BP - Cível",
    );
    expect(creditLine([{ name: "Manoela Brisghello Angotti", gender: "F", position: "Estagiária", oab: null }], "Trabalhista")).toBe(
      "Por: Manoela Brisghello Angotti | BP - Trabalhista",
    );
  });

  it("garante as linhas dos links no fim e tira travessões", () => {
    expect(ensureLinksBlock("Texto.\n\nCurtam e compartilhem.")).toBe(
      "Texto.\n\nCurtam e compartilhem.\n\nInstagram: [INSERIR LINK]\nLinkedIn: [INSERIR LINK]",
    );
    expect(stripDashes("Prova admissível — não incontestável")).toBe("Prova admissível, não incontestável");
  });
});

describe("autoria só em conteúdo jurídico", () => {
  const corpo = "Sociedades de assessores de investimentos foram tema de uma nova conversa.\n\nNosso sócio Dr. Wagner Armani participou do podcast.";
  const fim = "\n\n.\n.\n.\n\nHashtags:\n\n#bismarchipires #wagnerarmani #direitoempresarial #societario #mercadodecapitais #investimentos #podcastjuridico #campinas #sp";

  it('post sobre a pessoa (artigo, podcast) não leva linha "Por:"', () => {
    const semPor = checkCaption(`${corpo}${fim}`, "artigo");
    expect(semPor.find((check) => check.label.startsWith('Sem linha "Por:"'))?.ok).toBe(true);
    const comPor = checkCaption(`${corpo}\n\nPor: Dr. Wagner José Penereiro Armani | BP - Societário e Contratos${fim}`, "artigo");
    expect(comPor.find((check) => check.label.startsWith('Sem linha "Por:"'))?.ok).toBe(false);
  });

  it('mensagem de artigo ou participação não leva "Conteúdo elaborado"', () => {
    const mensagem =
      "🚨 Novo post publicado! 🚨\n\nJá está no ar o conteúdo sobre a participação do Dr. Wagner Armani no podcast Direito Empresarial Café com Leite.\n\nConteúdo elaborado pelo Dr. Wagner José Penereiro Armani | BP - Societário e Contratos.\n\nCurtam, comentem e compartilhem.\n\nInstagram: [INSERIR LINK]\nLinkedIn: [INSERIR LINK]";
    expect(checkTeamMessage(mensagem, "artigo").find((check) => check.label.startsWith('Sem "Conteúdo elaborado"'))?.ok).toBe(false);
    expect(checkTeamMessage(mensagem, "carrossel_juridico").some((check) => check.label.startsWith('Sem "Conteúdo elaborado"'))).toBe(false);
  });
});

describe("papel da pessoa no texto", () => {
  it("tira o nível do cargo do RH e respeita o gênero", async () => {
    const { publicRole } = await import("./copy");
    expect(publicRole("Sócio de Área", "M")).toBe("sócio");
    expect(publicRole("Sócio Patrimonial", "F")).toBe("sócia");
    expect(publicRole("Advogado Pleno", "F")).toBe("advogada");
    expect(publicRole("Estagiário", "M")).toBe("estagiário");
    expect(publicRole("Analista Financeiro", "M")).toBeNull();
  });
});
