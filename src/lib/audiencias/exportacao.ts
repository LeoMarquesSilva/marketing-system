import type { Audiencia } from "./tipos";

/**
 * O que entra no Excel da pauta (sem o xlsx, para a tela filtrar sem baixar a biblioteca): o nome do cliente como sai
 * na planilha e o filtro do "Exportar Excel" (pedido de 30/11/2026: escolher período, cliente, tipos e pessoa).
 */

export function nomeDoCliente(aud: Pick<Audiencia, "grupoCliente" | "cliente">): string {
  return aud.grupoCliente?.replace(/^grupo\s+/i, "") || aud.cliente || "—";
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
