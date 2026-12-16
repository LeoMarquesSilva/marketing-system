import { createHash } from "node:crypto";

/** As falhas que as rotinas do Orquestra registram têm a chave com este começo. */
export const PREFIXO_DA_ROTINA = "rotina:";

/** Um resumo curto do texto, para a chave do aviso. */
export const impressao = (valor: unknown): string => createHash("sha1").update(String(valor)).digest("hex").slice(0, 12);

/** O texto sem o que muda a cada vez (horário, número do pedido): o mesmo erro tem a mesma chave. */
export const semNumeros = (valor: unknown): string => String(valor).replace(/\d+/g, "#");
