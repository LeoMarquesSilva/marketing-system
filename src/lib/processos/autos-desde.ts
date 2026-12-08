/**
 * Data "desde" de um pedido de autos: o robô baixa só os documentos juntados a partir dela. Aceita "AAAA-MM-DD"
 * (ou "DD/MM/AAAA"), uma data que existe e não está no futuro. Vazio é nulo (o pedido traz tudo o que falta).
 */
export function lerDesde(valor: unknown, hoje = new Date()): string | null {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string") throw new Error("Data inicial inválida.");
  const texto = valor.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  const [ano, mes, dia] = iso ? [iso[1], iso[2], iso[3]] : br ? [br[3], br[2], br[1]] : [];
  if (!ano) throw new Error("Data inicial inválida: use AAAA-MM-DD.");
  const data = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia)));
  if (data.getUTCFullYear() !== Number(ano) || data.getUTCMonth() !== Number(mes) - 1 || data.getUTCDate() !== Number(dia)) {
    throw new Error("Data inicial inválida: essa data não existe.");
  }
  if (Number(ano) < 1990) throw new Error("Data inicial inválida.");
  const resultado = `${ano}-${mes}-${dia}`;
  if (resultado > hoje.toISOString().slice(0, 10)) throw new Error("A data inicial não pode estar no futuro.");
  return resultado;
}

/** "26/02/2026", para o histórico do processo. */
export function desdeParaTexto(desde: string): string {
  const [ano, mes, dia] = desde.split("-");
  return `${dia}/${mes}/${ano}`;
}
