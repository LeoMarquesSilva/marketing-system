/**
 * Aviso no WhatsApp de Operações Legais quando um robô do Easypanel fica fora do ar (pedido de 04/12/2026).
 *
 * Em 03–04/12/2026 o robô de abertura de pasta e cadastro ficou fora por horas sem ninguém saber: a limpeza diária do
 * Docker apagou a imagem dele num momento em que o contêiner não estava de pé, e cada tentativa de religar dava
 * "No such image" até o Force Rebuild. Aqui fica a regra (pura); quem verifica é `saude-server.ts`, na rodada de 5 em
 * 5 minutos do SAMA. Os endereços dos robôs ficam só no banco (tabela robos_saude): o repositório é público.
 */

/** Um robô vigiado, como está na tabela robos_saude. */
export interface RoboVigiado {
  servico: string;
  nome: string;
  falhas: number;
  foraDesde: string | null;
  ultimoErro: string | null;
  avisadoEm: string | null;
}

export type Verificacao = { ok: true } | { ok: false; erro: string };

/** Estado que volta para a tabela depois de uma verificação. */
export type EstadoDoRobo = Pick<RoboVigiado, "falhas" | "foraDesde" | "ultimoErro" | "avisadoEm">;

export type EventoDoRobo =
  | { tipo: "caiu"; servico: string; nome: string; foraDesde: string; erro: string }
  | { tipo: "voltou"; servico: string; nome: string; foraDesde: string | null; voltouEm: string };

/**
 * Verificações seguidas com falha antes do aviso. Com a rodada de 5 em 5 minutos, são uns 5 minutos fora: um Deploy
 * troca o contêiner em segundos e não chega a falhar duas vezes.
 */
export const FALHAS_PARA_AVISAR = 2;

/**
 * Fora do ar é o proxy do Easypanel responder que não há contêiner para atender (502, 503, 504). Qualquer outra
 * resposta (200, 401, 404...) vem do próprio robô, que está de pé.
 */
export function verificacaoDaResposta(status: number): Verificacao {
  return status === 502 || status === 503 || status === 504 ? { ok: false, erro: `HTTP ${status}` } : { ok: true };
}

/**
 * O estado depois de uma verificação e o evento a avisar, se houver. O aviso de "fora do ar" sai uma vez só, na
 * FALHAS_PARA_AVISAR-ésima falha seguida; o de "voltou" só sai para quem foi avisado como fora.
 */
export function proximoEstado(robo: RoboVigiado, verificacao: Verificacao, agora: Date): { estado: EstadoDoRobo; evento: EventoDoRobo | null } {
  const quando = agora.toISOString();
  if (verificacao.ok) {
    const estado: EstadoDoRobo = { falhas: 0, foraDesde: null, ultimoErro: null, avisadoEm: null };
    const evento: EventoDoRobo | null = robo.avisadoEm
      ? { tipo: "voltou", servico: robo.servico, nome: robo.nome, foraDesde: robo.foraDesde, voltouEm: quando }
      : null;
    return { estado, evento };
  }
  const falhas = robo.falhas + 1;
  const foraDesde = robo.foraDesde ?? quando;
  const avisar = falhas >= FALHAS_PARA_AVISAR && !robo.avisadoEm;
  return {
    estado: { falhas, foraDesde, ultimoErro: verificacao.erro, avisadoEm: avisar ? quando : robo.avisadoEm },
    evento: avisar ? { tipo: "caiu", servico: robo.servico, nome: robo.nome, foraDesde, erro: verificacao.erro } : null,
  };
}

const FUSO = "America/Sao_Paulo";
const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" });
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "10:11" se for no mesmo dia de `agora` (em Brasília); senão "03/12 às 21:55". */
export function horarioDoAviso(iso: string, agora: Date): string {
  const data = new Date(iso);
  return dia.format(data) === dia.format(agora) ? hora.format(data) : `${dia.format(data)} às ${hora.format(data)}`;
}

/** "12 min", "4h36", "2 dias e 3h". */
export function duracao(inicio: string, fim: string): string {
  const minutos = Math.max(0, Math.round((Date.parse(fim) - Date.parse(inicio)) / 60_000));
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `${horas}h${String(minutos % 60).padStart(2, "0")}`;
  const dias = Math.floor(horas / 24);
  const resto = horas % 24;
  return `${dias} ${dias === 1 ? "dia" : "dias"}${resto ? ` e ${resto}h` : ""}`;
}

/** Uma mensagem para a rodada (quem caiu e quem voltou). Sem evento, null. */
export function mensagemDosEventos(eventos: EventoDoRobo[], agora: Date): string | null {
  const caiu = eventos.filter((e): e is Extract<EventoDoRobo, { tipo: "caiu" }> => e.tipo === "caiu");
  const voltou = eventos.filter((e): e is Extract<EventoDoRobo, { tipo: "voltou" }> => e.tipo === "voltou");
  const blocos: string[] = [];
  if (caiu.length) {
    const um = caiu.length === 1;
    blocos.push(
      [
        um ? "🔴 *Robô fora do ar*" : "🔴 *Robôs fora do ar*",
        ...caiu.map((e) => `• ${e.nome}: sem responder desde ${horarioDoAviso(e.foraDesde, agora)} (${e.erro})`),
        "",
        `Os pedidos ${um ? "desse robô" : "desses robôs"} ficam parados na fila até ${um ? "ele voltar" : "eles voltarem"}. ` +
          `Para religar: Easypanel › ${caiu.map((e) => e.servico).join(", ")} › More › Force Rebuild.`,
      ].join("\n")
    );
  }
  if (voltou.length) {
    blocos.push(
      [
        voltou.length === 1 ? "✅ *Robô de volta*" : "✅ *Robôs de volta*",
        ...voltou.map(
          (e) => `• ${e.nome}: no ar de novo às ${hora.format(new Date(e.voltouEm))}${e.foraDesde ? ` (ficou fora ${duracao(e.foraDesde, e.voltouEm)})` : ""}`
        ),
      ].join("\n")
    );
  }
  return blocos.length ? blocos.join("\n\n") : null;
}
