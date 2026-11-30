import { comAcesso } from "@/lib/audiencias/http";
import { logosDosGrupos } from "@/lib/vistagem/logos-server";

export const dynamic = "force-dynamic";

/**
 * Logos dos grupos de clientes (os do ICP) para a Pauta de Audiências. A rota da Vistagem exige o perfil da Vistagem;
 * o advogado da trabalhista que só tem a Pauta lê por aqui.
 */
export async function GET() {
  return comAcesso(async () => ({ logos: await logosDosGrupos() }));
}
