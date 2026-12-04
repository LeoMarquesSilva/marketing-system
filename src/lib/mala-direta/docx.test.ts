import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  camposDoModelo,
  camposDoXml,
  dataPorExtenso,
  formatarDataWord,
  preencherModelo,
  preencherXml,
  textoFixoDoModelo,
  textoFixoDoXml,
  trocarNoModelo,
  trocarTextoNoParagrafo,
} from "./docx";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

/** Campo complexo do Word como o da macro de hoje: begin · instrText · separate · resultado · end. */
function campo(instrucao: string, resultado: string, negrito = false): string {
  const rPr = negrito ? "<w:rPr><w:b/></w:rPr>" : "";
  return (
    `<w:r>${rPr}<w:fldChar w:fldCharType="begin"/></w:r>` +
    `<w:r>${rPr}<w:instrText xml:space="preserve"> ${instrucao} </w:instrText></w:r>` +
    `<w:r>${rPr}<w:fldChar w:fldCharType="separate"/></w:r>` +
    `<w:r>${rPr}<w:t>${resultado}</w:t></w:r>` +
    `<w:r>${rPr}<w:fldChar w:fldCharType="end"/></w:r>`
  );
}

function texto(xml: string): string {
  return [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
}

async function docx(corpo: string, extras: Record<string, string> = {}): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("word/document.xml", `<w:document ${W}><w:body>${corpo}</w:body></w:document>`);
  zip.file("word/settings.xml", `<w:settings ${W}><w:mailMerge><w:mainDocumentType w:val="formLetters"/></w:mailMerge></w:settings>`);
  for (const [nome, xml] of Object.entries(extras)) zip.file(nome, xml);
  return zip.generateAsync({ type: "uint8array" });
}

describe("datas", () => {
  it("escreve a data como o campo do Word", () => {
    expect(dataPorExtenso("2026-12-02")).toBe("2 de dezembro de 2026");
    expect(formatarDataWord("2026-03-09", "dd/MM/yyyy")).toBe("09/03/2026");
    expect(formatarDataWord("2026-03-09", "d 'de' MMM")).toBe("9 de mar");
  });
});

describe("trocarTextoNoParagrafo", () => {
  it("troca um texto partido em vários pedaços de formatação", () => {
    const p = `<w:p><w:r><w:t>Cliente: {{CLI</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>ENTE}} fim</w:t></w:r></w:p>`;
    const saida = trocarTextoNoParagrafo(p, /\{\{CLIENTE\}\}/, () => "ACME & Cia");
    expect(texto(saida)).toBe("Cliente: ACME &amp; Cia fim");
    expect(saida).toContain("<w:b/>");
  });
});

describe("preencherXml", () => {
  it("preenche o MERGEFIELD, o campo de data e o {{CAMPO}}", () => {
    const xml = `<w:p>${campo("MERGEFIELD N_CNJ", "«N_CNJ»", true)}<w:r><w:t xml:space="preserve"> de {{cliente}}, </w:t></w:r>${campo(`TIME \\@ "d 'de' MMMM 'de' yyyy"`, "1 de janeiro de 2020")}</w:p>`;
    const saida = preencherXml(xml, { N_CNJ: "0001234-56.2024.8.26.0100", CLIENTE: "Fulano" }, "2026-12-02");
    expect(texto(saida)).toBe("0001234-56.2024.8.26.0100 de Fulano, 2 de dezembro de 2026");
    expect(saida).not.toContain("fldChar");
    // O número do processo mantém o negrito do campo.
    expect(saida).toMatch(/<w:r><w:rPr><w:b\/><\/w:rPr><w:t xml:space="preserve">0001234/);
  });

  it("deixa como está o campo que não conhece", () => {
    const xml = `<w:p>${campo("MERGEFIELD OUTRO", "«OUTRO»")}<w:r><w:t>{{NADA}}</w:t></w:r></w:p>`;
    const saida = preencherXml(xml, { N_CNJ: "x" }, "2026-12-02");
    expect(saida).toContain("MERGEFIELD OUTRO");
    expect(texto(saida)).toContain("{{NADA}}");
  });

  it("acha os campos usados", () => {
    const xml = `<w:p>${campo("MERGEFIELD N_CNJ", "x")}<w:r><w:t>{{</w:t></w:r><w:r><w:t>ANEXOS}}</w:t></w:r></w:p>`;
    expect(camposDoXml(xml).sort()).toEqual(["ANEXOS", "N_CNJ"]);
  });
});

describe("preencherModelo", () => {
  it("preenche corpo e rodapé e tira a fonte de dados da mala direta do Word", async () => {
    const modelo = await docx(`<w:p>${campo("MERGEFIELD N_CNJ", "«N_CNJ»")}</w:p>`, {
      "word/footer1.xml": `<w:ftr ${W}><w:p><w:r><w:t>{{GRUPO}}</w:t></w:r></w:p></w:ftr>`,
    });
    expect((await camposDoModelo(modelo)).sort()).toEqual(["GRUPO", "N_CNJ"]);
    const saida = await JSZip.loadAsync(await preencherModelo(modelo, { N_CNJ: "1", GRUPO: "Pague Menos" }, "2026-12-02"));
    expect(texto(await saida.file("word/document.xml")!.async("string"))).toBe("1");
    expect(texto(await saida.file("word/footer1.xml")!.async("string"))).toBe("Pague Menos");
    expect(await saida.file("word/settings.xml")!.async("string")).not.toContain("mailMerge");
  });

  it("troca o exemplo do modelo por um campo", async () => {
    const modelo = await docx(`<w:p><w:r><w:t>neste ato representada por Indústria </w:t></w:r><w:r><w:t>Lipos LTDA, vem</w:t></w:r></w:p>`);
    const { bytes, feitas } = await trocarNoModelo(modelo, [{ de: "Indústria Lipos LTDA", para: "{{CLIENTE}}" }]);
    expect(feitas).toBe(1);
    expect(await camposDoModelo(bytes)).toEqual(["CLIENTE"]);
  });

  it("recusa o que não é .docx", async () => {
    await expect(camposDoModelo(new TextEncoder().encode("não é zip"))).rejects.toThrow(/docx/);
  });
});

describe("texto fixo do modelo (conferência do cadastro)", () => {
  it("tira os campos do Word e marca o {{CAMPO}}, um parágrafo por linha", () => {
    const xml =
      `<w:p><w:r><w:t>Processo nº. </w:t></w:r>${campo("MERGEFIELD N_CNJ", "«N_CNJ»")}</w:p>` +
      `<w:p><w:r><w:t xml:space="preserve">ex procurador de </w:t></w:r><w:r><w:t>{{</w:t></w:r><w:r><w:t>cliente}}</w:t></w:r><w:r><w:t>, nos autos</w:t></w:r></w:p>` +
      `<w:p><w:fldSimple w:instr=" PAGE "><w:r><w:t>3</w:t></w:r></w:fldSimple></w:p>` +
      `<w:p><w:r><w:t>Campinas/SP, </w:t></w:r>${campo(`TIME \\@ "d 'de' MMMM 'de' yyyy"`, "4 de dezembro de 2026")}<w:r><w:t>.</w:t></w:r></w:p>`;
    expect(textoFixoDoXml(xml)).toBe("Processo nº.\nex procurador de «CLIENTE», nos autos\nCampinas/SP, .");
  });

  it("lê o corpo do .docx", async () => {
    const modelo = await docx(`<w:p><w:r><w:t>de Everel Do Brasil Ltda (DOC1)</w:t></w:r></w:p>`);
    expect(await textoFixoDoModelo(modelo)).toBe("de Everel Do Brasil Ltda (DOC1)");
  });
});
