import { local, modalidadeEfetiva, cidadeDoOrgao } from "./agenda";
import { ROTULO_MUDANCA, ROTULO_TIPO, type Audiencia, type PessoaPauta } from "./tipos";

/**
 * Textos dos avisos no grupo de WhatsApp da área. Para a marcação aparecer, o texto leva "@<número>" e o envio
 * leva a lista `mentioned` com os mesmos números (Evolution API). Sem número cadastrado, sai só o nome.
 */

export interface Mensagem {
  texto: string;
  mencoes: string[];
}

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export function soDigitos(numero: string | null | undefined): string | null {
  const d = (numero ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  return d.startsWith("55") ? d : `55${d}`;
}

class Marcador {
  readonly mencoes = new Set<string>();
  constructor(private readonly pessoas: Map<string, PessoaPauta>) {}
  pessoa(id: string | null | undefined): string {
    const p = id ? this.pessoas.get(id) : null;
    if (!p) return "—";
    const numero = soDigitos(p.whatsapp);
    if (!numero) return p.nomeCurto.split(" ")[0]!;
    this.mencoes.add(numero);
    return `@${numero}`;
  }
}

export function diaCurto(diaIso: string): string {
  const d = new Date(`${diaIso}T12:00:00Z`);
  return `${DIAS_SEMANA[d.getUTCDay()]} ${diaIso.slice(8, 10)}/${diaIso.slice(5, 7)}`;
}

function onde(aud: Audiencia): string {
  const m = modalidadeEfetiva(aud);
  if (m === "presencial") {
    const cidade = cidadeDoOrgao(aud.orgao);
    return `presencial${cidade ? ` ${cidade.replace(/\b\w/g, (c) => c.toUpperCase())}` : ""}`;
  }
  if (m === "video") return "online";
  return aud.modalidadeTribunal === "hibrida" ? "híbrida" : "modalidade a confirmar";
}

function cliente(aud: Audiencia): string {
  return aud.grupoCliente?.replace(/^grupo\s+/i, "") || aud.cliente || aud.cnj;
}

const LINHA = "\n";
const ESPACO = "\n\n";

/** Quem é a titular no texto: a pessoa marcada ou, com correspondente, o nome dele (externo, sem WhatsApp). */
function titular(aud: Audiencia, m: Marcador): string {
  return aud.correspondente?.trim() ? `${aud.correspondente.trim()} (correspondente)` : m.pessoa(aud.titularId);
}

/**
 * O nome do reclamante (a parte contrária, pelas partes do VIOS) e o número do processo, pedido de 08/12/2026, na pauta
 * do dia e no lembrete de 30 minutos. Sem a parte no VIOS, vai só o número.
 */
function doProcesso(aud: Audiencia): string[] {
  const linhas: string[] = [];
  if (aud.parteContraria?.trim()) linhas.push(`Reclamante: ${aud.parteContraria.trim()}`);
  if (aud.cnj?.trim()) linhas.push(`Processo: ${aud.cnj.trim()}`);
  return linhas;
}

/**
 * Cada audiência num bloco, separado por uma linha em branco (a equipe achou a versão de uma linha por audiência muito
 * "grudada", 24/11/2026): horário e tipo em negrito, cliente e modalidade, reclamante e processo, titular e backup um
 * embaixo do outro.
 */
function bloco(aud: Audiencia, m: Marcador): string {
  const { hora } = local(aud.inicio);
  const linhas = [`*${hora} · ${ROTULO_TIPO[aud.tipo]}*`, `${cliente(aud)} · ${onde(aud)}`, ...doProcesso(aud), `Titular: ${titular(aud, m)}`, `Backup: ${m.pessoa(aud.backupId)}`];
  // Só no VIOS ou na Vistagem (o tribunal ainda não mostrou): vai com o aviso.
  if (aud.origem === "vios") linhas.push("_a confirmar no tribunal_");
  return linhas.join(LINHA);
}

/** "Inicial 08:40 · Cliente · qui 19/11": a audiência numa linha, nos avisos de troca, mudança e alerta. */
function qual(aud: Audiencia): string {
  const { dia, hora } = local(aud.inicio);
  return `${ROTULO_TIPO[aud.tipo]} ${hora} · ${cliente(aud)} · ${diaCurto(dia)}`;
}

function chamadaDaCoordenacao(coordenacao: string[], m: Marcador): string {
  return coordenacao.length ? `${ESPACO}${coordenacao.map((id) => m.pessoa(id)).join(" ")}, dá para resolver na distribuição?` : "";
}

/** "📅 Pauta de amanhã · qui 19/11" com titular e backup marcados. */
export function mensagemDaPauta(titulo: string, dia: string, audiencias: Audiencia[], pessoas: Map<string, PessoaPauta>): Mensagem | null {
  const doDia = audiencias.filter((a) => a.situacao === "designada" && local(a.inicio).dia === dia).sort((a, b) => a.inicio.localeCompare(b.inicio));
  if (!doDia.length) return null;
  const m = new Marcador(pessoas);
  const blocos = doDia.map((a) => bloco(a, m));
  return { texto: `📅 *${titulo} · ${diaCurto(dia)}*${ESPACO}${blocos.join(ESPACO)}`, mencoes: [...m.mencoes] };
}

export function mensagemDeTroca(
  aud: Audiencia,
  papel: "titular" | "backup",
  de: string | null,
  para: string,
  motivo: string | null,
  pessoas: Map<string, PessoaPauta>
): Mensagem {
  const m = new Marcador(pessoas);
  const titulo = de ? (papel === "titular" ? "Troca de titular" : "Troca de backup") : papel === "titular" ? "Titular definido" : "Backup definido";
  const titularId = papel === "titular" ? para : aud.titularId;
  const backupId = papel === "backup" ? para : aud.backupId;
  const linhas = [qual(aud), `Titular: ${aud.correspondente?.trim() && papel === "backup" ? titular(aud, m) : m.pessoa(titularId)}`];
  if (backupId) linhas.push(`Backup: ${m.pessoa(backupId)}`);
  if (de) linhas.push(`Sai: ${pessoas.get(de)?.nomeCurto ?? "—"}${motivo ? ` (${motivo.toLowerCase()})` : ""}`);
  return { texto: `🔁 *${titulo}*${ESPACO}${linhas.join(LINHA)}`, mencoes: [...m.mencoes] };
}

export function mensagemDeMudanca(aud: Audiencia, pessoas: Map<string, PessoaPauta>): Mensagem {
  const m = new Marcador(pessoas);
  const oque = aud.situacao === "cancelada" ? "Cancelada no PJe" : aud.mudancas.map((x) => ROTULO_MUDANCA[x]).join(", ");
  const link = aud.mudancas.includes("link") && aud.linkSala ? `${LINHA}O convite do Outlook já tem a sala nova.` : "";
  // Com correspondente, quem confere é a pessoa do escritório (a backup).
  const quem = aud.correspondente?.trim() ? m.pessoa(aud.backupId) : `${m.pessoa(aud.titularId)} e ${m.pessoa(aud.backupId)}`;
  return {
    texto: `⚠️ *${oque}*${ESPACO}${qual(aud)}${LINHA}${aud.cnj}${ESPACO}${quem}, conferir no VIOS.${link}`,
    mencoes: [...m.mencoes],
  };
}

/** Correspondente definido ou retirado (na hora, como as trocas). */
export function mensagemDeCorrespondente(aud: Audiencia, anterior: string | null, pessoas: Map<string, PessoaPauta>): Mensagem {
  const m = new Marcador(pessoas);
  const atual = aud.correspondente?.trim() || null;
  const titulo = atual ? (anterior ? "Correspondente trocado" : "Correspondente definido") : "Correspondente retirado";
  const linhas = [qual(aud), `Titular: ${titular(aud, m)}`];
  if (aud.backupId) linhas.push(`Backup: ${m.pessoa(aud.backupId)}`);
  if (anterior && anterior !== atual) linhas.push(`Sai: ${anterior} (correspondente)`);
  return { texto: `🤝 *${titulo}*${ESPACO}${linhas.join(LINHA)}`, mencoes: [...m.mencoes] };
}

/**
 * Lembrete 30 minutos antes, marcando a titular (régua do Samuel). Com correspondente, marca a backup, que é a pessoa
 * do escritório. Na audiência online vai o link da sala.
 */
export function mensagemDeLembrete(aud: Audiencia, pessoas: Map<string, PessoaPauta>, minutos = 30): Mensagem {
  const m = new Marcador(pessoas);
  const { hora } = local(aud.inicio);
  const linhas = [`${cliente(aud)} · ${onde(aud)}`, ...doProcesso(aud)];
  if (aud.correspondente?.trim()) linhas.push(`Titular: ${titular(aud, m)}`, `Backup: ${m.pessoa(aud.backupId)}`);
  else linhas.push(`Titular: ${m.pessoa(aud.titularId)}`);
  const sala = aud.linkSala && modalidadeEfetiva(aud) === "video" ? aud.linkSala.match(/https?:\/\/\S+/)?.[0] : null;
  if (sala) linhas.push(`Sala: ${sala}`);
  return { texto: `⏰ *Daqui a ${minutos} min · ${hora} ${ROTULO_TIPO[aud.tipo]}*${ESPACO}${linhas.join(LINHA)}`, mencoes: [...m.mencoes] };
}

export function mensagemDeAlerta(aud: Audiencia, alerta: string, coordenacao: string[], pessoas: Map<string, PessoaPauta>): Mensagem {
  const m = new Marcador(pessoas);
  return { texto: `⚠️ *Precisa de decisão*${ESPACO}${qual(aud)}${LINHA}${alerta}${chamadaDaCoordenacao(coordenacao, m)}`, mencoes: [...m.mencoes] };
}

/**
 * Os alertas novos de uma rodada numa mensagem só (para não encher o grupo: numa manhã chegam a 11), cada um no seu
 * bloco. Com um alerta, a mensagem é a mesma de `mensagemDeAlerta`, como no desenho da pauta.
 */
export function mensagemDeAlertas(itens: { aud: Audiencia; texto: string }[], coordenacao: string[], pessoas: Map<string, PessoaPauta>): Mensagem {
  if (itens.length === 1) return mensagemDeAlerta(itens[0]!.aud, itens[0]!.texto, coordenacao, pessoas);
  const m = new Marcador(pessoas);
  const blocos = [...itens].sort((a, b) => a.aud.inicio.localeCompare(b.aud.inicio)).map(({ aud, texto }) => `*${qual(aud)}*${LINHA}${texto}`);
  return { texto: `⚠️ *Precisa de decisão (${itens.length})*${ESPACO}${blocos.join(ESPACO)}${chamadaDaCoordenacao(coordenacao, m)}`, mencoes: [...m.mencoes] };
}
