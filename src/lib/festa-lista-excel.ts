import type { CellObject, CellStyle, WorkBook, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import { LISTA_CATEGORY_LABEL, dietaryGroups, listaDay, listaTime, type ListaConfirmados, type ListaPerson } from "@/lib/festa-lista";

/**
 * Excel da lista de confirmados, montado no navegador com o que a página mostra naquele momento (nada além
 * disso). No desenho da planilha de transporte que a organizadora já recebeu: título navy e cabeçalho azul.
 */

const line = { style: "thin" as const, color: { rgb: "D5DEE2" } };
const BORDER = { top: line, bottom: line, left: line, right: line };
const font = (extra: CellStyle["font"] = {}): CellStyle["font"] => ({ name: "Calibri", sz: 11, color: { rgb: "0D1E2E" }, ...extra });
const fill = (rgb: string): CellStyle["fill"] => ({ patternType: "solid", fgColor: { rgb } });

const TITLE: CellStyle = { font: font({ sz: 16, bold: true, color: { rgb: "FFFFFF" } }), fill: fill("0D1E2E"), alignment: { vertical: "center", horizontal: "left" } };
const SUBTITLE: CellStyle = { font: font({ color: { rgb: "41525F" } }), alignment: { vertical: "center", horizontal: "left" } };
const HEAD: CellStyle = { font: font({ bold: true, color: { rgb: "FFFFFF" } }), fill: fill("285F7A"), alignment: { vertical: "center" }, border: BORDER };
const CELL: CellStyle = { font: font(), alignment: { vertical: "center", wrapText: true }, border: BORDER };
const CENTER: CellStyle = { font: font({ color: { rgb: "41525F" } }), alignment: { vertical: "center", horizontal: "center" }, border: BORDER };

type Column = { title: string; width: number; center?: boolean; value: (person: ListaPerson, index: number) => string | number };

function sheetOf(title: string, subtitle: string, columns: Column[], people: ListaPerson[]): WorkSheet {
  const sheet: WorkSheet = {};
  const last = columns.length - 1;
  const put = (row: number, col: number, cell: CellObject) => {
    sheet[XLSX.utils.encode_cell({ r: row, c: col })] = cell;
  };
  columns.forEach((column, col) => {
    put(0, col, { t: "s", v: col === 0 ? title : "", s: TITLE });
    put(3, col, { t: "s", v: column.title, s: column.center ? { ...HEAD, alignment: { vertical: "center", horizontal: "center" } } : HEAD });
  });
  put(1, 0, { t: "s", v: subtitle, s: SUBTITLE });
  people.forEach((person, index) => {
    columns.forEach((column, col) => {
      const value = column.value(person, index);
      // Sempre texto ou número, nunca fórmula: o nome vem do que o convidado digitou.
      put(index + 4, col, { t: typeof value === "number" ? "n" : "s", v: value, s: column.center ? CENTER : CELL });
    });
  });
  const end = Math.max(people.length + 3, 3);
  sheet["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: end, c: last } });
  sheet["!merges"] = [0, 1].map((row) => ({ s: { r: row, c: 0 }, e: { r: row, c: last } }));
  sheet["!cols"] = columns.map((column) => ({ wch: column.width }));
  sheet["!rows"] = [{ hpt: 30 }, { hpt: 20 }, { hpt: 6 }, { hpt: 22 }];
  sheet["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 3, c: 1 }, e: { r: end, c: last } }) };
  return sheet;
}

const number: Column = { title: "Nº", width: 6, center: true, value: (_person, index) => index + 1 };
const name: Column = { title: "Nome", width: 42, value: (person) => person.name };
const companionOf: Column = { title: "Acompanhante de", width: 34, value: (person) => person.companionOf ?? "" };
const group: Column = { title: "Empresa, grupo ou área", width: 32, value: (person) => person.group ?? "" };
const yesNo = (value: boolean) => (value ? "Sim" : "Não");

function dietaryCell(person: ListaPerson): string {
  if (person.dietary.status === "informada") return person.dietary.text ?? "";
  return person.dietary.status === "nenhuma" ? "Nenhuma" : "Não informada";
}

export function buildListaWorkbook(lista: ListaConfirmados): WorkBook {
  const stamp = `Atualizada em ${listaDay(lista.updatedAt)} às ${listaTime(lista.updatedAt)}`;
  const people = (count: number) => `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
  const restricted = dietaryGroups(lista.people).flatMap((item) => item.people);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    sheetOf(
      "Festa de 10 anos do Bismarchi | Pires: confirmados",
      `${people(lista.total)}: ${lista.guests} convidados e ${lista.companions} acompanhantes · ${stamp}`,
      [
        number,
        name,
        companionOf,
        { title: "Categoria", width: 32, value: (person) => LISTA_CATEGORY_LABEL[person.category] },
        group,
        { title: "Restrição alimentar", width: 34, value: dietaryCell },
        { title: "Ônibus ida", width: 16, center: true, value: (person) => yesNo(person.outbound) },
        { title: "Ônibus volta", width: 17, center: true, value: (person) => yesNo(person.returning) },
      ],
      lista.people
    ),
    "Confirmados"
  );
  XLSX.utils.book_append_sheet(
    book,
    sheetOf("Restrições alimentares", `${people(restricted.length)} · ${stamp}`, [number, { title: "Restrição alimentar", width: 40, value: dietaryCell }, name, companionOf, group], restricted),
    "Restrições alimentares"
  );
  for (const trip of [
    { sheet: "Micro-ônibus ida", title: "Micro-ônibus: ida", path: "Do escritório para a Fazenda Santa Margarida", riders: lista.people.filter((person) => person.outbound) },
    { sheet: "Micro-ônibus volta", title: "Micro-ônibus: volta", path: "Da Fazenda Santa Margarida para o escritório", riders: lista.people.filter((person) => person.returning) },
  ]) {
    XLSX.utils.book_append_sheet(
      book,
      sheetOf(trip.title, `${trip.path} · ${people(trip.riders.length)} · ${stamp}`, [number, name, companionOf, group, { title: "Embarcou", width: 15, center: true, value: () => "" }], trip.riders),
      trip.sheet
    );
  }
  book.Props = { Title: "Festa de 10 anos: confirmados", Author: "Bismarchi | Pires" };
  return book;
}

/** "Festa 10 anos - confirmados (15-12 14h32).xlsx" */
export function listaFileName(updatedAt: string): string {
  return `Festa 10 anos - confirmados (${listaDay(updatedAt).replace("/", "-")} ${listaTime(updatedAt).replace(":", "h")}).xlsx`;
}

export function downloadLista(lista: ListaConfirmados): void {
  XLSX.writeFile(buildListaWorkbook(lista), listaFileName(lista.updatedAt), { compression: true });
}
