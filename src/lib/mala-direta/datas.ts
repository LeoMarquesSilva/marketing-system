/** Datas da peça no formato dos campos de data do Word (sem dependências: a tela também usa). */

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Data no formato de um campo do Word (`d 'de' MMMM 'de' yyyy`, `dd/MM/yyyy`…). `dia` é AAAA-MM-DD. */
export function formatarDataWord(dia: string, formato: string): string {
  const [ano, mes, d] = dia.split("-").map(Number);
  let saida = "";
  for (let i = 0; i < formato.length; ) {
    const c = formato[i];
    if (c === "'") {
      const fim = formato.indexOf("'", i + 1);
      saida += formato.slice(i + 1, fim === -1 ? undefined : fim);
      i = fim === -1 ? formato.length : fim + 1;
      continue;
    }
    let n = 1;
    while (formato[i + n] === c) n++;
    const pedaco = formato.slice(i, i + n);
    if (c === "d") saida += n >= 2 ? String(d).padStart(2, "0") : String(d);
    else if (c === "M") saida += n >= 4 ? MESES[mes - 1] : n === 3 ? MESES[mes - 1].slice(0, 3) : n === 2 ? String(mes).padStart(2, "0") : String(mes);
    else if (c === "y") saida += n <= 2 ? String(ano).slice(-2) : String(ano);
    else saida += pedaco;
    i += n;
  }
  return saida;
}

/** "2 de dezembro de 2026". */
export function dataPorExtenso(dia: string): string {
  return formatarDataWord(dia, "d 'de' MMMM 'de' yyyy");
}
