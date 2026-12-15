import "server-only";

import { criarCalendario } from "@/lib/vistagem/dias-uteis";
import { carregarFeriados } from "@/lib/vistagem/feriados";
import { sama } from "@/lib/vistagem/sama";
import { admin, hojeEmSaoPaulo } from "@/lib/vistagem/server";
import { leituraDoVios } from "./conferencia-server";
import { oQueAcertarNaCapa, processoDaFila, resumoDoErroDoRobo } from "./erros";
import { ROBO_POR_OPERACAO } from "./erros-server";
import { mensagemDosParados, paradoComPessoas, paradoNoRobo, tempoUtil, type GrupoParado, type ItemParado } from "./parados";
import { abrirRodada, avisarRodadaComErro, emLotes, fecharRodada } from "./registro-server";

/** Lê as filas e monta o aviso do que está parado há mais de 1 dia. Uma fila que não responde não segura as outras. */

const LIMITE = 1000;
const HORA_MS = 60 * 60_000;

type Linha = Record<string, unknown>;
const texto = (valor: unknown): string | null => (valor === null || valor === undefined || valor === "" ? null : String(valor));
/** Na abertura de pasta basta o que falta acertar na capa; nos outros, o erro resumido. */
const motivo = (erro: unknown): string | null => {
  const acertar = oQueAcertarNaCapa(texto(erro));
  if (acertar) return `Acertar na capa: ${acertar}`;
  return texto(erro) ? resumoDoErroDoRobo(texto(erro)) : null;
};

async function ler(consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Linha[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return (data ?? []) as Linha[];
}

interface Momento {
  agora: Date;
  ehDiaUtil: (iso: string) => boolean;
}

type Fonte = { nome: string; grupos: (momento: Momento) => Promise<GrupoParado[]> };

/** Etapas em que a publicação espera uma pessoa, e desde quando vale a espera. */
const ETAPAS: { status: string; titulo: string; desde: (linha: Linha) => string | null }[] = [
  { status: "captada", titulo: "Publicação captada, sem triagem", desde: (l) => texto(l.created_at) },
  { status: "triagem_pendente", titulo: "Sem agendamento: na Triagem Manual", desde: (l) => texto(l.created_at) },
  { status: "juridico_vistar", titulo: "Sem agendamento: na Vistagem, sem vistar", desde: (l) => texto(l.devolvido_em) ?? texto(l.transferido_em) ?? texto(l.triagem_resolvida_em) ?? texto(l.created_at) },
  { status: "controladoria_vistar", titulo: "Sem agendamento: na Conferência, sem liberar", desde: (l) => texto(l.vistado_em) ?? texto(l.created_at) },
  { status: "revisar", titulo: "Sem agendamento: para revisar", desde: (l) => texto(l.created_at) },
];

const FONTES: Fonte[] = [
  {
    nome: "fila do VIOS",
    grupos: async ({ agora }) => {
      const linhas = await ler(sama().from("vios_agendamentos").select("id, operacao, pasta, tarefa, erro, criado_em").eq("simular", false).not("status", "in", "(concluido,erro,cancelado)").order("criado_em").limit(LIMITE));
      const porRobo = new Map<string, ItemParado[]>();
      for (const linha of linhas) {
        if (!paradoNoRobo(String(linha.criado_em), agora)) continue;
        const robo = ROBO_POR_OPERACAO[String(linha.operacao)] ?? `VIOS (${linha.operacao})`;
        porRobo.set(robo, [...(porRobo.get(robo) ?? []), { rotulo: processoDaFila(texto(linha.pasta)) ?? texto(linha.tarefa) ?? "Sem processo", desde: String(linha.criado_em), detalhe: motivo(linha.erro) }]);
      }
      return [...porRobo].map(([robo, itens]) => ({ titulo: `Na fila do robô: ${robo}`, itens }));
    },
  },
  {
    nome: "Vistagem",
    grupos: async ({ agora, ehDiaUtil }) => {
      const publicacoes = await ler(
        admin()
          .from("vistagem_publicacoes")
          .select("id, numero_processo, status, area_processo, created_at, triagem_resolvida_em, vistado_em, conferido_em, devolvido_em, transferido_em, central_item_id")
          .in("status", [...ETAPAS.map((etapa) => etapa.status), "pronto_para_agendar"])
          .order("created_at")
          .limit(LIMITE)
      );
      const prontas = publicacoes.filter((linha) => linha.status === "pronto_para_agendar");
      const erros = new Map<string, string>();
      const naFila = new Set<string>();
      for (const lote of emLotes(prontas.map((linha) => String(linha.id)))) {
        for (const tarefa of await ler(admin().from("vistagem_agendamentos").select("publicacao_id, envio_status, envio_erro").in("publicacao_id", lote))) {
          if (tarefa.envio_status === "erro") erros.set(String(tarefa.publicacao_id), texto(tarefa.envio_erro) ?? "Erro sem descrição.");
          else if (tarefa.envio_status !== "concluido" && tarefa.envio_status !== "nao_enviado") naFila.add(String(tarefa.publicacao_id));
        }
      }
      // Na fila e sem erro: já sai em "Na fila do robô".
      const comRobo = prontas.flatMap((linha) => {
        const id = String(linha.id);
        const desde = texto(linha.conferido_em) ?? texto(linha.vistado_em) ?? String(linha.created_at);
        if ((naFila.has(id) && !erros.has(id)) || !paradoNoRobo(desde, agora)) return [];
        return [{ rotulo: texto(linha.numero_processo) ?? "Sem processo", desde, detalhe: motivo(erros.get(id)) ?? "Liberada, mas não chegou ao robô." }];
      });
      const comPessoas = ETAPAS.map((etapa) => ({
        titulo: etapa.titulo,
        itens: publicacoes.flatMap((linha) => {
          const desde = linha.status === etapa.status ? etapa.desde(linha) : null;
          if (!desde || !paradoComPessoas(desde, agora, ehDiaUtil)) return [];
          return [{ rotulo: `${texto(linha.numero_processo) ?? "Sem processo"}${linha.area_processo ? ` (${linha.area_processo})` : ""}`, desde }];
        }),
      }));
      return [{ titulo: "Sem agendamento: o robô parou", itens: comRobo }, ...comPessoas];
    },
  },
  {
    nome: "abertura de pasta",
    grupos: async ({ agora, ehDiaUtil }) => {
      const linhas = await ler(admin().from("pastas_solicitacoes").select("id, status, origem, processo, robo, criado_em, devolvido_em").in("status", ["pendente", "robo", "corrigir"]).order("criado_em").limit(LIMITE));
      const noSharePoint: ItemParado[] = [];
      const noRobo: ItemParado[] = [];
      for (const linha of linhas) {
        const robo = linha.robo as { situacao?: string; erro?: string | null } | null;
        const item: ItemParado = { rotulo: processoDaFila(texto(linha.processo)) ?? texto(linha.processo) ?? "Sem processo", desde: String(linha.criado_em) };
        if (linha.origem === "sharepoint") {
          if (paradoComPessoas(item.desde, agora, ehDiaUtil)) noSharePoint.push(item);
        } else if (paradoNoRobo(item.desde, agora)) {
          noRobo.push({ ...item, detalhe: linha.status === "corrigir" ? "Devolvido para correção." : motivo(robo?.erro?.replace(/^Abertura da pasta:\s*/i, "")) });
        }
      }
      return [
        { titulo: "Abertura de pasta: o robô não abriu", itens: noRobo },
        { titulo: "Abertura de pasta: na Central do SharePoint", itens: noSharePoint },
      ];
    },
  },
  {
    nome: "pastas da Vistagem",
    grupos: async ({ agora }) => {
      const linhas = await ler(admin().from("vistagem_publicacoes").select("id, numero_processo, created_at, central_item_id, central_erro").eq("status", "abertura_pasta").is("central_item_id", null).limit(LIMITE));
      const itens = linhas.filter((linha) => paradoNoRobo(String(linha.created_at), agora)).map((linha) => ({ rotulo: texto(linha.numero_processo) ?? "Sem processo", desde: String(linha.created_at), detalhe: motivo(linha.central_erro) }));
      return [{ titulo: "Abertura de pasta: o pedido não chegou à Central do SharePoint", itens }];
    },
  },
  {
    nome: "download dos autos",
    grupos: async ({ agora }) => {
      const linhas = await ler(admin().from("proc_autos_pedidos").select("id, cnj, status, motivo_espera, criado_em").in("status", ["pendente", "em_andamento", "aguardando_pessoa"]).order("criado_em").limit(LIMITE));
      const itens = linhas.filter((linha) => paradoNoRobo(String(linha.criado_em), agora)).map((linha) => ({ rotulo: processoDaFila(texto(linha.cnj)) ?? "Sem processo", desde: String(linha.criado_em), detalhe: motivo(linha.motivo_espera) }));
      return [{ titulo: "Download dos autos", itens }];
    },
  },
  {
    nome: "Mala Direta",
    grupos: async ({ agora }) => {
      const linhas = await ler(admin().from("mala_direta_itens").select("id, cnj, protocolo_status, protocolo_erro, protocolo_reservado_em, atualizado_em").in("protocolo_status", ["fila", "protocolando", "rascunho", "erro", "recusada"]).order("atualizado_em").limit(LIMITE));
      const itens = linhas.filter((linha) => paradoNoRobo(String(linha.atualizado_em), agora)).map((linha) => ({ rotulo: processoDaFila(texto(linha.cnj)) ?? "Sem processo", desde: String(linha.atualizado_em), detalhe: motivo(linha.protocolo_erro) }));
      return [{ titulo: "Mala Direta: protocolo não saiu", itens }];
    },
  },
  {
    nome: "Fênix",
    grupos: async ({ agora }) => {
      const linhas = await ler(sama().from("vios_revisoes_envio").select("id, processo, tarefa, criado_em").not("status", "in", "(ok,falha,reaberta,erro)").order("criado_em").limit(LIMITE));
      const itens = linhas.filter((linha) => paradoNoRobo(String(linha.criado_em), agora)).map((linha) => ({ rotulo: processoDaFila(texto(linha.processo)) ?? texto(linha.tarefa) ?? "Sem processo", desde: String(linha.criado_em) }));
      return [{ titulo: "Fênix: peça sem revisão", itens }];
    },
  },
  {
    nome: "rotinas",
    grupos: async ({ agora, ehDiaUtil }) => {
      const db = admin();
      const ultima = async (consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>, coluna: string) => texto((await ler(consulta))[0]?.[coluna]);
      const [vios, djen, kurier, pauta, processos] = await Promise.all([
        leituraDoVios(),
        ultima(db.from("vistagem_djen_buscas").select("executada_em").is("erro", null).order("executada_em", { ascending: false }).limit(1), "executada_em"),
        ultima(db.from("vistagem_kurier_arquivos").select("processado_em").eq("status", "processado").not("processado_em", "is", null).order("processado_em", { ascending: false }).limit(1), "processado_em"),
        ultima(db.from("aud_leituras").select("terminada_em").not("terminada_em", "is", null).order("terminada_em", { ascending: false }).limit(1), "terminada_em"),
        ultima(db.from("proc_sync_execucoes").select("iniciado_em").eq("status", "ok").order("iniciado_em", { ascending: false }).limit(1), "iniciado_em"),
      ]);
      // As rotinas rodam uma ou duas vezes por dia: 30 horas sem rodar é uma rodada perdida, não um atraso.
      const LIMITE_MS = 30 * HORA_MS;
      const todoDia = (rotulo: string, desde: string | null) => (desde && agora.getTime() - Date.parse(desde) > LIMITE_MS ? [{ rotulo, desde }] : []);
      const emDiaUtil = (rotulo: string, desde: string | null) => (desde && tempoUtil(desde, agora, ehDiaUtil) > LIMITE_MS ? [{ rotulo, desde }] : []);
      return [
        {
          titulo: "Rotina que parou de rodar",
          itens: [
            ...todoDia("Leitura do VIOS no SAMA", vios),
            ...todoDia("Busca no DJEN", djen),
            ...emDiaUtil("Importação da Kurier", kurier),
            ...emDiaUtil("Leitura das audiências no PJe", pauta),
            ...todoDia("Atualização do Controle Processual", processos),
          ],
        },
      ];
    },
  },
];

/** Só lê: o que está parado agora e as filas que não responderam. */
export async function coletarParados(agora = new Date()): Promise<{ grupos: GrupoParado[]; semResposta: string[] }> {
  const ehDiaUtil = criarCalendario(await carregarFeriados().catch(() => [] as string[]));
  const respostas = await Promise.allSettled(FONTES.map((fonte) => fonte.grupos({ agora, ehDiaUtil })));
  const semResposta: string[] = [];
  const grupos = respostas.flatMap((resposta, i) => {
    if (resposta.status === "fulfilled") return resposta.value.filter((grupo) => grupo.itens.length);
    semResposta.push(FONTES[i].nome);
    console.error(`[vigia] parados em ${FONTES[i].nome}:`, resposta.reason instanceof Error ? resposta.reason.message : resposta.reason);
    return [];
  });
  return { grupos, semResposta };
}

export interface RodadaDosParados {
  jaRodou?: boolean;
  diaUtil: boolean;
  parados: number;
  semResposta: string[];
  mensagem: string | null;
  enviado: boolean;
}

/** A rodada do dia, nos dias úteis. `simular` não grava nem manda; `refazer` roda de novo no mesmo dia. */
export async function rodarParados(opcoes: { simular?: boolean; refazer?: boolean } = {}): Promise<RodadaDosParados> {
  const agora = new Date();
  const { simular = false, refazer = false } = opcoes;
  const hoje = hojeEmSaoPaulo();
  const vazio = { diaUtil: true, parados: 0, semResposta: [] as string[], mensagem: null, enviado: false };
  if (!simular && !criarCalendario(await carregarFeriados().catch(() => [] as string[]))(hoje)) return { ...vazio, diaUtil: false };
  const rodada = simular ? null : await abrirRodada("parados", hoje, refazer);
  if (!simular && !rodada) return { ...vazio, jaRodou: true };
  try {
    const { grupos, semResposta } = await coletarParados(agora);
    const parados = grupos.reduce((soma, grupo) => soma + grupo.itens.length, 0);
    const mensagem = mensagemDosParados(grupos, agora, semResposta);
    const envio = rodada ? await fecharRodada(rodada, { resumo: { parados, semResposta, grupos: grupos.map((grupo) => ({ titulo: grupo.titulo, itens: grupo.itens.length })) }, mensagem }) : null;
    return { diaUtil: true, parados, semResposta, mensagem, enviado: Boolean(envio?.enviado) };
  } catch (erro) {
    if (rodada) await avisarRodadaComErro(rodada, "o aviso do que está parado", erro);
    throw erro;
  }
}
