import "server-only";

import { admin, hojeEmSaoPaulo } from "@/lib/vistagem/server";
import { impressao, PREFIXO_DA_ROTINA, semNumeros } from "./impressao";

/**
 * Para a rotina automática que não tem onde guardar o erro: registra a falha, e o vigia avisa no grupo na próxima
 * rodada. O mesmo erro da mesma rotina sai uma vez por dia. Nunca lança: não pode atrapalhar quem o chama.
 */
export async function registrarFalhaDaRotina(rotina: string, erro: unknown): Promise<void> {
  const detalhe = (erro instanceof Error ? erro.message : String(erro)).trim().slice(0, 1000) || "Erro sem descrição.";
  try {
    const { error } = await admin()
      .from("vigia_ocorrencias")
      .upsert(
        {
          chave: `${PREFIXO_DA_ROTINA}${impressao(rotina)}:${impressao(semNumeros(detalhe))}:${hojeEmSaoPaulo()}`,
          tipo: "erro",
          robo: rotina,
          detalhe,
          ocorrido_em: new Date().toISOString(),
        },
        { onConflict: "chave", ignoreDuplicates: true }
      );
    if (error) throw new Error(error.message);
  } catch (falha) {
    console.error(`[vigia] registrar a falha de ${rotina}:`, falha instanceof Error ? falha.message : falha);
  }
}

/** Das etapas de uma rotina, registra as que devolveram `{ erro }`. */
export async function registrarEtapasComFalha(rotina: string, etapas: object): Promise<void> {
  for (const [etapa, resultado] of Object.entries(etapas)) {
    const erro = (resultado as { erro?: unknown } | null)?.erro;
    if (typeof erro === "string" && erro) await registrarFalhaDaRotina(`${rotina}, ${NOMES[etapa] ?? etapa}`, erro);
  }
}

/** O nome da etapa como sai no grupo. */
const NOMES: Record<string, string> = {
  // Rodada da Kurier
  pastasVios: "pastas do VIOS",
  triagem: "triagem",
  central: "pedidos à Central do SharePoint",
  bkp: "BKP do SIOE",
  sugestoesPasta: "sugestão de pasta",
  sugestoesIa: "sugestão da IA",
  envios: "andamento do robô",
  alertaArquivo: "aviso de arquivo atrasado",
  // Pauta de Audiências
  vios: "conferência com o VIOS",
  djen: "conferência no DJEN",
  previas: "prévias do Outlook",
  partes: "partes contrárias",
  pericias: "tipo das perícias",
  convites: "convites do Outlook",
  respostas: "respostas dos convites",
  pautaDeHoje: "pauta do dia no WhatsApp",
  pautaDoProximoDia: "pauta do próximo dia no WhatsApp",
  alertas: "alertas para a coordenação",
  // Controle Processual
  aceite: "aceite das sugestões da IA",
};
