import { cumpridoAntes, type PrazoAntigo, type Quadro } from "./tipos";

/** Uma tarefa do VIOS pela cópia do SAMA (vios_tarefas). */
export interface TarefaVios {
  ci: string;
  ci_do_processo: string | null;
  data_para_conclusao: string | null;
  nro_cnj: string | null;
  area_do_processo: string | null;
  tarefa: string | null;
  tarefa_pai: string | null;
  grupo_cliente: string | null;
  responsaveis: string[] | null;
  vios_status: string | null;
  data_conclusao: string | null;
  sincronizado_em: string | null;
}

export const PROTOCOLAR = "3. PROTOCOLAR";
export const REVISAR = "2. REVISAR";

/** Áreas das pastas da Insolvência no VIOS, as mesmas da planilha. */
export const AREAS_DA_INSOLVENCIA = ["Insolvência", "Cível | Insolvência", "Tributário"] as const;

/**
 * Aberto há mais tempo que isto, o prazo sai da lista e vai para o aviso: em 14/12/2026, os três nessa situação tinham a
 * última leitura do VIOS em outubro, então a cópia pode estar velha. Ninguém some sem aparecer em algum lugar.
 */
export const DIAS_NA_LISTA = 30;

/** Está em todos os Protocolar (aparecia como "." na planilha), então não ajuda a saber de quem é o prazo. */
const FORA_DOS_RESPONSAVEIS = "Samuel Willian Silva";

/** Colunas do VIOS de uma linha de `gestao_prazos`. */
export interface LinhaDoVios {
  ci: string;
  ci_processo: string | null;
  cnj: string | null;
  area: string | null;
  carteira: string | null;
  tarefa: string | null;
  responsaveis_protocolo: string[];
  revisor_vios: string | null;
  vios_situacao: string | null;
  vios_data: string | null;
  vios_enviado_em: string | null;
  vios_revisado_em: string | null;
  vios_protocolado_em: string | null;
}

export interface LinhaNova extends LinhaDoVios {
  dia: string;
  quadro: Quadro;
  data_tarefa: string;
}

function somarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** As CIs que podem ser o Revisar e o Enviar de um Protocolar: o VIOS cria o fluxo em sequência. */
export function cisAnteriores(ci: string): string[] {
  const n = Number(ci);
  return Number.isSafeInteger(n) && n > 3 ? [n - 1, n - 2, n - 3].map(String) : [];
}

/** O Revisar e o Enviar do mesmo fluxo. O Enviar leva o nome da peça, que é a tarefa pai dos outros dois. */
export function etapasDoFluxo(protocolar: TarefaVios, porCi: ReadonlyMap<string, TarefaVios>): { enviar: TarefaVios | null; revisar: TarefaVios | null } {
  let enviar: TarefaVios | null = null;
  let revisar: TarefaVios | null = null;
  for (const ci of cisAnteriores(protocolar.ci)) {
    const t = porCi.get(ci);
    if (!t || t.ci_do_processo !== protocolar.ci_do_processo) continue;
    if (!revisar && t.tarefa === REVISAR && t.tarefa_pai === protocolar.tarefa_pai) revisar = t;
    else if (!enviar && t.tarefa === protocolar.tarefa_pai) enviar = t;
  }
  return { enviar, revisar };
}

const concluidaEm = (t: TarefaVios | null) => (t && t.vios_status === "Concluída" ? t.data_conclusao : null);

export function linhaDoVios(protocolar: TarefaVios, porCi: ReadonlyMap<string, TarefaVios>): LinhaDoVios {
  const { enviar, revisar } = etapasDoFluxo(protocolar, porCi);
  const todos = protocolar.responsaveis ?? [];
  const semSamuel = todos.filter((nome) => nome !== FORA_DOS_RESPONSAVEIS);
  return {
    ci: protocolar.ci,
    ci_processo: protocolar.ci_do_processo,
    cnj: protocolar.nro_cnj,
    area: protocolar.area_do_processo,
    carteira: protocolar.grupo_cliente,
    tarefa: protocolar.tarefa_pai ?? protocolar.tarefa,
    responsaveis_protocolo: semSamuel.length ? semSamuel : todos,
    revisor_vios: revisar?.responsaveis?.[0] ?? null,
    vios_situacao: protocolar.vios_status,
    vios_data: protocolar.data_para_conclusao,
    vios_enviado_em: concluidaEm(enviar),
    vios_revisado_em: concluidaEm(revisar),
    vios_protocolado_em: concluidaEm(protocolar),
  };
}

/**
 * As listas do dia. D-1: Protocolar com data de hoje que não foi cancelado nem protocolado antes (o protocolado hoje entra).
 * FATAIS: Protocolar com data anterior e ainda aberto.
 */
export function montarListas(dia: string, protocolares: TarefaVios[], porCi: ReadonlyMap<string, TarefaVios>): { linhas: LinhaNova[]; antigos: PrazoAntigo[] } {
  const limite = somarDias(dia, -DIAS_NA_LISTA);
  const linhas: LinhaNova[] = [];
  const antigos: PrazoAntigo[] = [];
  for (const t of protocolares) {
    const data = t.data_para_conclusao;
    if (!data || data > dia || t.tarefa !== PROTOCOLAR) continue;
    if (data === dia) {
      const linha = linhaDoVios(t, porCi);
      if (t.vios_status === "Cancelada" || cumpridoAntes({ dia, quadro: "d1", viosProtocoladoEm: linha.vios_protocolado_em })) continue;
      linhas.push({ ...linha, dia, quadro: "d1", data_tarefa: data });
    } else if (t.vios_status === "Aberta") {
      if (data < limite) antigos.push({ ci: t.ci, data, tarefa: t.tarefa_pai, carteira: t.grupo_cliente });
      else linhas.push({ ...linhaDoVios(t, porCi), dia, quadro: "fatal", data_tarefa: data });
    }
  }
  return { linhas, antigos: antigos.sort((a, b) => a.data.localeCompare(b.data)) };
}

/** O que o jurídico já tinha informado no último dia em que o prazo apareceu. */
export interface PreenchimentoAnterior {
  ci: string;
  enviado: boolean | null;
  revisado: boolean | null;
  protocolado: boolean | null;
  responsavel_revisao: string | null;
}

/**
 * O prazo que volta no dia seguinte (D-1 que virou fatal) traz o que não muda de um dia para o outro: quem revisa e as
 * etapas já marcadas "Sim". O "Não" e o "Reagendado" voltam em branco, para o jurídico responder de novo.
 */
export function herdar(anterior: PreenchimentoAnterior | undefined): Partial<Omit<PreenchimentoAnterior, "ci">> {
  if (!anterior) return {};
  return {
    ...(anterior.enviado ? { enviado: true } : {}),
    ...(anterior.revisado ? { revisado: true } : {}),
    ...(anterior.protocolado ? { protocolado: true } : {}),
    ...(anterior.responsavel_revisao ? { responsavel_revisao: anterior.responsavel_revisao } : {}),
  };
}

/** Algum dado do VIOS mudou? Só então a linha é regravada (cada gravação vai para a tela de todo mundo). */
export function mudouNoVios(atual: Record<string, unknown>, nova: LinhaDoVios): boolean {
  return (Object.keys(nova) as (keyof LinhaDoVios)[]).some((k) => JSON.stringify(atual[k] ?? null) !== JSON.stringify(nova[k] ?? null));
}

/** A cópia do VIOS é refeita às 2h e às 12h; a lista é conferida de novo quando há uma leitura mais nova que ela. */
export function precisaConferir(conferidaEm: string | null, agora: Date): boolean {
  if (!conferidaEm) return true;
  const FUSO_MS = 3 * 60 * 60 * 1000;
  const local = new Date(agora.getTime() - FUSO_MS);
  const minutos = local.getUTCHours() * 60 + local.getUTCMinutes();
  const meiaNoite = Date.parse(`${local.toISOString().slice(0, 10)}T00:00:00Z`) + FUSO_MS;
  const leituras = [2 * 60 + 15, 12 * 60 + 15].filter((m) => m <= minutos).map((m) => meiaNoite + m * 60_000);
  const ultima = leituras.at(-1);
  return ultima !== undefined && Date.parse(conferidaEm) < ultima;
}
