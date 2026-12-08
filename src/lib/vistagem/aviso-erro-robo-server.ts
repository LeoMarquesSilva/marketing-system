import "server-only";

import { evolutionFetch, getEvolutionConfig } from "@/lib/evolution-whatsapp";
import { mensagemErrosDoRobo, type ErroDoRobo } from "./aviso-erro-robo";

/**
 * Grupo "Operações Legais BP" (troca pedida em 11/11/2026; antes era o "OPERAÇÕES LEGAIS - GERAL"): o número da
 * "RESPONSUM - BP" (a instância dos avisos de automação) está nele.
 */
const GRUPO_OPERACOES_LEGAIS = "5519988419115-1588086023@g.us";
const INSTANCIA_AVISOS = "RESPONSUM - BP";

export interface EnvioDoAviso {
  enviado: boolean;
  /** O destino está em "off": nada foi mandado, de propósito. */
  desligado?: boolean;
  motivo?: string;
}

/**
 * Manda um texto no grupo de Operações Legais. `variavelDoDestino` troca o destino (número com DDI ou id @g.us;
 * "off" desliga) e VISTAGEM_ALERTA_EVOLUTION_INSTANCE troca a instância. Nunca lança: o aviso não pode atrapalhar
 * quem o chama.
 */
export async function enviarNoGrupoDeOperacoesLegais(texto: string, variavelDoDestino: string): Promise<EnvioDoAviso> {
  const destino = process.env[variavelDoDestino]?.trim() || GRUPO_OPERACOES_LEGAIS;
  if (destino.toLowerCase() === "off") return { enviado: false, desligado: true, motivo: `Aviso desligado (${variavelDoDestino}=off).` };
  const instancia = process.env.VISTAGEM_ALERTA_EVOLUTION_INSTANCE?.trim() || INSTANCIA_AVISOS;
  if (!getEvolutionConfig()) return { enviado: false, motivo: "Evolution API não configurada." };
  try {
    await evolutionFetch(`/message/sendText/${encodeURIComponent(instancia)}`, {
      method: "POST",
      body: { number: destino, text: texto },
    });
    return { enviado: true };
  } catch (erro) {
    const motivo = erro instanceof Error ? erro.message : String(erro);
    console.error(`[avisos] WhatsApp de Operações Legais (${variavelDoDestino}):`, motivo);
    return { enviado: false, motivo };
  }
}

/** Avisa no grupo de Operações Legais os erros novos do robô (destino em VISTAGEM_ERRO_ROBO_WHATSAPP). */
export async function avisarErrosDoRobo(erros: ErroDoRobo[]): Promise<EnvioDoAviso> {
  const texto = mensagemErrosDoRobo(erros);
  if (!texto) return { enviado: false, motivo: "Nenhum erro novo." };
  return enviarNoGrupoDeOperacoesLegais(texto, "VISTAGEM_ERRO_ROBO_WHATSAPP");
}
