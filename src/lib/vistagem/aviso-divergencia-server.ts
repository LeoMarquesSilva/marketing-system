import "server-only";

import { mensagemDivergencias, problemasNoVios } from "./aviso-divergencia";
import { enviarNoGrupoDeOperacoesLegais, type EnvioDoAviso } from "./aviso-erro-robo-server";
import { fluxoDoCheck } from "./fluxo-no-check-server";
import type { ConferenciaItem } from "./types";

/**
 * Confere, como no Check, as tarefas que o robô acabou de gravar (`ids`, entre as das publicações de `carregar`) e
 * avisa no grupo de Operações Legais o que não bateu. Mesmo destino dos erros do robô (VISTAGEM_ERRO_ROBO_WHATSAPP).
 * Nunca lança: o aviso não pode atrapalhar a rodada dos envios.
 */
export async function avisarDivergencias(carregar: () => Promise<ConferenciaItem[]>, ids: string[]): Promise<EnvioDoAviso> {
  try {
    const itens = await carregar();
    const comFluxo = await fluxoDoCheck(itens);
    const tarefas = itens.map(comFluxo).flatMap((item) =>
      item.agendamentos
        .filter((agendamento) => ids.includes(agendamento.id))
        .map((agendamento) => ({
          numeroProcesso: item.publicacao.numeroProcesso,
          tarefa: agendamento.tarefa,
          ci: agendamento.viosTarefaId,
          problemas: problemasNoVios(agendamento),
        }))
    );
    const texto = mensagemDivergencias(tarefas);
    return texto ? await enviarNoGrupoDeOperacoesLegais(texto, "VISTAGEM_ERRO_ROBO_WHATSAPP") : { enviado: false, motivo: "Nenhuma divergência." };
  } catch (erro) {
    const motivo = erro instanceof Error ? erro.message : String(erro);
    console.error("[vistagem] aviso de divergência no VIOS:", motivo);
    return { enviado: false, motivo };
  }
}
