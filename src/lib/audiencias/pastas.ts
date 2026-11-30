/** Regras puras sobre a pasta do processo no VIOS (a busca fica em pastas-server.ts). */

/** "Processo encerrado" do SIOE: "Sim"/"Não" (texto) ou booleano. */
export function pastaEncerrada(valor: unknown): boolean {
  return valor === true || /^s(im)?$/i.test(String(valor ?? "").trim());
}

/** Situação do processo no VIOS que é de ex-cliente ("Encerrado - Ex-Cliente"). */
export function situacaoExCliente(valor: unknown): boolean {
  return /ex[-\s]*cliente/i.test(String(valor ?? ""));
}
