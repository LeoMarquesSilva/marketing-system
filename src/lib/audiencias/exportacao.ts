import type { Audiencia } from "./tipos";

/**
 * O que entra no Excel da pauta (sem o xlsx, para a tela filtrar sem baixar a biblioteca): o nome do cliente como sai
 * na planilha e o filtro do "Exportar Excel" (pedido de 30/11/2026: escolher período, cliente, tipos e pessoa).
 */

export function nomeDoCliente(aud: Pick<Audiencia, "grupoCliente" | "cliente">): string {
  return aud.grupoCliente?.replace(/^grupo\s+/i, "") || aud.cliente || "—";
}

/**
 * "cliente": o modelo que a equipe manda ao cliente (08/12/2026), com as abas Pauta e Total, sem responsável e link da
 * sala; "interno": como era, com quem vai e o link da sala.
 */
export type ModeloDaExportacao = "cliente" | "interno";

/** No modelo do cliente a prévia fica de fora: é a reunião de alinhamento com o próprio cliente. */
export function doModelo<T extends Pick<Audiencia, "tipo">>(auds: T[], modelo: ModeloDaExportacao): T[] {
  return modelo === "cliente" ? auds.filter((a) => a.tipo !== "previa") : auds;
}

/** A aba Total do modelo do cliente leva os compromissos em que o cliente vai: sessão e julgamento ficam de fora. */
export function entraNoTotal(aud: Pick<Audiencia, "tipo">): boolean {
  return aud.tipo !== "sessao" && aud.tipo !== "julgamento";
}

export interface FiltroDaExportacao {
  /** Nome do cliente (`nomeDoCliente`); "" = todos. */
  cliente: string;
  /** Tipos marcados; vazio = todos. */
  tipos: ReadonlySet<string>;
  /** Titular ou backup; "" = todas as pessoas. */
  pessoa: string;
}

/** As designadas do cliente, tipos e pessoa escolhidos; Ex-Cliente fica de fora (é de outro cliente). */
export function audienciasDaExportacao(auds: Audiencia[], filtro: FiltroDaExportacao): Audiencia[] {
  return auds.filter(
    (a) =>
      a.situacao === "designada" &&
      !a.exCliente &&
      (!filtro.cliente || nomeDoCliente(a) === filtro.cliente) &&
      (!filtro.tipos.size || filtro.tipos.has(a.tipo)) &&
      (!filtro.pessoa || a.titularId === filtro.pessoa || a.backupId === filtro.pessoa)
  );
}
