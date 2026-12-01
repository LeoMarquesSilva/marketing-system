import { ETIQUETAS_AGENDAMENTO, type AgendamentoEntrada } from "./agendamento";
import { CONTAGENS_PRAZO } from "./dias-uteis";

function texto(valor: unknown, limite = 2000): string | null {
  return typeof valor === "string" ? valor.slice(0, limite) : null;
}

/**
 * As tarefas como a tela do editor manda (vistagem e pedido de abertura de pasta), higienizadas: no máximo 20, textos
 * cortados e só os valores conhecidos. Quem confere o resto (tipo, datas, pessoas, fluxo) é `validarAgendamentos`.
 */
export function agendamentosDaTela(valor: unknown): AgendamentoEntrada[] {
  const lista = Array.isArray(valor) ? valor.slice(0, 20) : [];
  return lista.map((item) => {
    const campos = (item ?? {}) as Record<string, unknown>;
    return {
      etiqueta: ETIQUETAS_AGENDAMENTO.find((etiqueta) => etiqueta === campos.etiqueta) ?? "PROVIDENCIA",
      tarefa: texto(campos.tarefa, 200) ?? "",
      tarefaId: texto(campos.tarefaId, 20),
      data: texto(campos.data, 10) ?? "",
      dataFatal: texto(campos.dataFatal, 10),
      diasPrazo: typeof campos.diasPrazo === "number" ? campos.diasPrazo : null,
      contagemPrazo: CONTAGENS_PRAZO.find((contagem) => contagem === campos.contagemPrazo) ?? null,
      origemPrazo: texto(campos.origemPrazo, 20),
      hora: texto(campos.hora, 5),
      horaFim: texto(campos.horaFim, 5),
      dataLimite: texto(campos.dataLimite, 10),
      responsavel: texto(campos.responsavel, 200) ?? "",
      revisor: texto(campos.revisor, 200),
      observacao: texto(campos.observacao, 4000),
      // COMPROVAR PAGAMENTO recorrente: as fatais dos meses seguintes (o servidor confere o tipo, as datas e o total).
      repeticoes: Array.isArray(campos.repeticoes)
        ? campos.repeticoes.slice(0, 20).map((repeticao) => {
            const dados = (repeticao ?? {}) as Record<string, unknown>;
            return { fatal: texto(dados.fatal, 10) ?? "", editada: dados.editada === true };
          })
        : null,
      // Datas e responsáveis do fluxo do VIOS que a pessoa mudou; o servidor confere o caminho, a data e as pessoas.
      fluxoDatas: Array.isArray(campos.fluxoDatas)
        ? campos.fluxoDatas.slice(0, 60).flatMap((datada) => {
            const dados = (datada ?? {}) as Record<string, unknown>;
            const caminho = Array.isArray(dados.caminho) ? dados.caminho.filter((parte): parte is string => typeof parte === "string") : [];
            const data = texto(dados.data, 10);
            const responsaveis = Array.isArray(dados.responsaveis)
              ? dados.responsaveis.slice(0, 10).flatMap((nome) => {
                  const limpo = texto(nome, 200);
                  return limpo ? [limpo] : [];
                })
              : [];
            return caminho.length && (data || responsaveis.length)
              ? [{ caminho, ...(data ? { data } : {}), ...(responsaveis.length ? { responsaveis } : {}) }]
              : [];
          })
        : [],
    };
  });
}
