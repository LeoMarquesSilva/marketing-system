import { ROTULO_SITUACAO_ACORDO } from "./acordos";
import { ROTULO_ROBO_AGORA, ROTULO_SITUACAO_CITACAO, SITUACOES_PEDIDO, descreverCreditoNaRj, formatarData, formatarMomento, formatarReal, type LinhaCarteira } from "./rec-credito";

/** Colunas da carteira de Recuperação de Crédito (sem servidor: a aba Relatórios lista as mesmas na tela). */

export type ValorDaCarteira = string | number | null;

export interface ColunaDaCarteira {
  chave: string;
  rotulo: string;
  largura: number;
  formato?: "real" | "percentual";
  valor: (linha: LinhaCarteira) => ValorDaCarteira;
}

const data = (iso: string | null) => (iso ? formatarData(iso) : "");
const situacaoPedido = (valor: string) => SITUACOES_PEDIDO.find((item) => item.valor === valor)?.rotulo ?? valor;

/** As colunas da planilha da carteira, na ordem da equipe; a aba Relatórios escolhe e ordena entre elas. */
export const COLUNAS_DA_CARTEIRA: ColunaDaCarteira[] = [
  { chave: "ci", rotulo: "CI", largura: 10, valor: (linha) => linha.ci },
  { chave: "cnj", rotulo: "N.º CNJ", largura: 27, valor: (linha) => linha.cnj },
  { chave: "grupo_cliente", rotulo: "Grupo do cliente", largura: 18, valor: (linha) => linha.grupoCliente },
  { chave: "cliente", rotulo: "Cliente", largura: 28, valor: (linha) => linha.cliente },
  { chave: "devedor", rotulo: "Devedor", largura: 32, valor: (linha) => linha.devedor },
  { chave: "advogado_responsavel", rotulo: "Advogado responsável", largura: 26, valor: (linha) => linha.advogadoResponsavel },
  { chave: "acao", rotulo: "Ação", largura: 24, valor: (linha) => linha.acao },
  { chave: "fase", rotulo: "Fase", largura: 16, valor: (linha) => linha.fase },
  { chave: "situacao", rotulo: "Situação", largura: 18, valor: (linha) => linha.situacao },
  { chave: "tipos_credito", rotulo: "Tipo do crédito", largura: 24, valor: (linha) => linha.tiposCredito.join("; ") },
  { chave: "titulos", rotulo: "Títulos", largura: 9, valor: (linha) => linha.quantidadeTitulos || null },
  { chave: "valor_atualizado", rotulo: "Valor atualizado (TJSP)", largura: 18, formato: "real", valor: (linha) => linha.valorAtualizado ?? linha.valorDaCausaAtualizado },
  { chave: "atualizado_por", rotulo: "Atualizado por", largura: 14, valor: (linha) => (linha.valorAtualizado !== null ? "títulos" : linha.valorDaCausaAtualizado !== null ? "valor da causa" : null) },
  { chave: "rj_valor", rotulo: "Crédito do cliente na RJ", largura: 18, formato: "real", valor: (linha) => linha.rj?.valor ?? null },
  { chave: "rj_descricao", rotulo: "RJ do devedor", largura: 34, valor: (linha) => (linha.rj ? descreverCreditoNaRj(linha.rj) : null) },
  { chave: "valor_ajuizamento", rotulo: "Valor no ajuizamento (TJSP)", largura: 18, formato: "real", valor: (linha) => linha.valorNoAjuizamento },
  { chave: "valor_original", rotulo: "Valor original", largura: 16, formato: "real", valor: (linha) => linha.valorOriginal },
  { chave: "citacao", rotulo: "Citação", largura: 18, valor: (linha) => ROTULO_SITUACAO_CITACAO[linha.citacao] },
  {
    chave: "citado_em_outro",
    rotulo: "Devedor citado em outro processo",
    largura: 48,
    valor: (linha) => (linha.citadoEmOutro ?? []).map((item) => `${item.cnj ?? `CI ${item.ci ?? "—"}`}${item.data ? ` em ${data(item.data)}` : ""}: ${item.endereco ?? item.meio}`).join("\n"),
  },
  { chave: "enderecos", rotulo: "Endereços já pleiteados", largura: 48, valor: (linha) => linha.enderecosTentados.join("\n") },
  {
    chave: "pedidos", rotulo: "Passos realizados e pedidos de execução",
    largura: 56,
    valor: (linha) => linha.pedidos.map((pedido) => `${pedido.data ? `${data(pedido.data)} ` : ""}${pedido.tipo}: ${situacaoPedido(pedido.situacao)}${pedido.resultado ? ` (${pedido.resultado})` : ""}`).join("\n"),
  },
  {
    chave: "acordo", rotulo: "Acordo",
    largura: 30,
    valor: (linha) =>
      linha.acordo
        ? [
            `${ROTULO_SITUACAO_ACORDO[linha.acordo.resumo.situacao]}: ${formatarReal(linha.acordo.valorTotal)}`,
            `${linha.acordo.resumo.pagas} de ${linha.acordo.resumo.parcelas} parcelas pagas (${formatarReal(linha.acordo.resumo.valorPago)})`,
            linha.acordo.resumo.vencidas ? `${linha.acordo.resumo.vencidas} vencida(s), ${linha.acordo.resumo.diasDeAtraso} dia(s) de atraso` : "",
          ]
            .filter(Boolean)
            .join("\n")
        : "",
  },
  { chave: "pedidos_deferidos", rotulo: "Pedidos deferidos", largura: 10, valor: (linha) => linha.pedidosDeferidos || null },
  { chave: "guias_pagas", rotulo: "Guias pagas", largura: 16, formato: "real", valor: (linha) => linha.guiasPagas || null },
  { chave: "valor_recuperado", rotulo: "Valor recuperado", largura: 16, formato: "real", valor: (linha) => linha.valorRecuperado || null },
  { chave: "saving", rotulo: "Saving", largura: 10, formato: "percentual", valor: (linha) => (linha.saving === null ? null : linha.saving / 100) },
  { chave: "data_distribuicao", rotulo: "Distribuição", largura: 13, valor: (linha) => data(linha.dataDistribuicao) },
  { chave: "data_encerramento", rotulo: "Encerramento", largura: 13, valor: (linha) => data(linha.dataEncerramento) },
  { chave: "duracao", rotulo: "Duração", largura: 18, valor: (linha) => (linha.duracao ? `${linha.duracao.rotulo}${linha.duracao.desde === "cadastro" ? " (desde o cadastro)" : ""}` : "") },
  { chave: "proximos_passos", rotulo: "Próximos passos", largura: 48, valor: (linha) => linha.proximosPassos },
  {
    chave: "robo", rotulo: "Robô: última conferência",
    largura: 20,
    valor: (linha) => [linha.autos.roboEm ? formatarMomento(linha.autos.roboEm) : "nunca", linha.autos.roboAgora ? ROTULO_ROBO_AGORA[linha.autos.roboAgora] : ""].filter(Boolean).join("\n"),
  },
  {
    chave: "ia", rotulo: "IA: última leitura",
    largura: 20,
    valor: (linha) =>
      [
        linha.autos.iaEm ? formatarMomento(linha.autos.iaEm) : linha.autos.documentos ? "não lida" : "sem autos",
        linha.autos.iaPendentes ? `${linha.autos.iaPendentes} por ler` : "",
        linha.autos.iaErros ? `${linha.autos.iaErros} com erro` : "",
      ]
        .filter(Boolean)
        .join("\n"),
  },
  { chave: "avisos", rotulo: "Observações do cálculo", largura: 40, valor: (linha) => linha.avisos.join("\n") },
];
