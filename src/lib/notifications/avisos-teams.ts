/** Aviso no chat privado do Teams: as regras, sem banco nem rede. Quem manda é o n8n (ver avisos-teams-server.ts). */

/** Onde as pessoas entram no ORQESTRAI. */
const ENDERECO = "https://www.orqestrai.com.br";

export interface ConfiguracaoDoTeams {
  /** Endereço do n8n que começa o envio. Não leva conteúdo: o n8n vem buscar a fila com a chave dele. */
  chamada: string;
  /** E-mail da conta conectada no n8n: a mensagem chega em nome dela. */
  remetente: string;
  /** Só estas pessoas (`users.id`) recebem. `null`: todas. */
  somentePara: string[] | null;
}

/** Lê a linha `avisosNoTeams`. Sem ela, ou com ela errada, o Teams fica desligado. */
export function lerConfiguracaoDoTeams(valor: unknown): ConfiguracaoDoTeams | null {
  const dados = (valor ?? {}) as { chamada?: unknown; remetente?: unknown; somentePara?: unknown };
  if (typeof dados.chamada !== "string" || !dados.chamada.startsWith("https://")) return null;
  if (typeof dados.remetente !== "string" || !dados.remetente.includes("@")) return null;
  if (dados.somentePara === undefined || dados.somentePara === null) return { chamada: dados.chamada, remetente: dados.remetente, somentePara: null };
  // Lista escrita errada não pode virar "manda para todos".
  if (!Array.isArray(dados.somentePara) || !dados.somentePara.every((id) => typeof id === "string")) return null;
  return { chamada: dados.chamada, remetente: dados.remetente, somentePara: dados.somentePara };
}

const ENTIDADES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapar = (texto: string) => texto.replace(/[&<>"']/g, (letra) => ENTIDADES[letra]);

/** O mesmo aviso do navegador em formato de mensagem: título, as linhas, o link e a nota de que é automático. */
export function mensagemDoTeams(aviso: { title: string; body: string; url: string }): string {
  const [primeira, ...outras] = aviso.body.split("\n").map(escapar);
  return [
    `<p><strong>${escapar(aviso.title)}</strong></p>`,
    `<p>${[`<strong>${primeira}</strong>`, ...outras].join("<br>")}</p>`,
    `<p><a href="${escapar(new URL(aviso.url, ENDERECO).href)}">Abrir no ORQESTRAI</a></p>`,
    "<p><em>Aviso automático do ORQESTRAI.</em></p>",
  ].join("");
}

/** O que o n8n repassa ao Teams para abrir o chat das duas contas. Se ele já existe, o Teams devolve o mesmo. */
export function chatPrivado(remetenteId: string, destinatarioId: string) {
  return {
    chatType: "oneOnOne",
    members: [remetenteId, destinatarioId].map((id) => ({
      "@odata.type": "#microsoft.graph.aadUserConversationMember",
      roles: ["owner"],
      "user@odata.bind": `https://graph.microsoft.com/v1.0/users('${id}')`,
    })),
  };
}

export interface ResultadoDoEnvio {
  id: string;
  ok: boolean;
  erro: string | null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** O que o n8n devolve depois de mandar. Item sem id válido é ignorado. */
export function lerResultados(envios: unknown): ResultadoDoEnvio[] {
  if (!Array.isArray(envios)) return [];
  return envios.slice(0, 100).flatMap((item) => {
    const { id, ok, erro } = (item ?? {}) as { id?: unknown; ok?: unknown; erro?: unknown };
    if (typeof id !== "string" || !UUID.test(id)) return [];
    return [{ id, ok: ok === true, erro: ok === true ? null : typeof erro === "string" && erro.trim() ? erro.trim().slice(0, 500) : "O Teams recusou sem dizer por quê." }];
  });
}
