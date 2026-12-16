import "server-only";

import type { EnvioDaLinha } from "@/lib/processos/entrada-robo";
import { criarCalendario } from "@/lib/vistagem/dias-uteis";
import { carregarFeriados } from "@/lib/vistagem/feriados";
import { sama } from "@/lib/vistagem/sama";
import { admin, hojeEmSaoPaulo } from "@/lib/vistagem/server";
import { leituraDoVios } from "./conferencia-server";
import { oQueAcertarNaCapa, processoDaFila, resumoDoErroDoRobo } from "./erros";
import { coletarErros } from "./erros-server";
import { ROBO_POR_OPERACAO } from "./fontes-server";
import { mensagemDosParados, paradoComPessoas, paradoNoRobo, tempoUtil, type GrupoParado, type ItemParado } from "./parados";
import { abrirRodada, avisarRodadaComErro, emLotes, fecharRodada } from "./registro-server";

/** Lê as filas e monta o aviso do que está parado há mais de 1 dia. Uma fila que não responde não segura as outras. */

const LIMITE = 1000;
const HORA_MS = 60 * 60_000;
const DIA_MS = 24 * HORA_MS;

/** O catálogo do VIOS é relido uma vez por semana, com um dia de folga. */
const CATALOGO_VALE_MS = 8 * DIA_MS;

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

/**
 * Etapas em que a publicação espera uma pessoa, e desde quando vale a espera. A pendente de vistagem fica de fora
 * (decisão do usuário, 15/12/2026): o resumo do SLA da vistagem, no Teams, já cobra.
 */
const ETAPAS: { status: string; titulo: string; desde: (linha: Linha) => string | null }[] = [
  { status: "captada", titulo: "Publicação captada, sem triagem", desde: (l) => texto(l.created_at) },
  { status: "triagem_pendente", titulo: "Sem agendamento: na Triagem Manual", desde: (l) => texto(l.created_at) },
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
          .select("id, numero_processo, status, area_processo, created_at, vistado_em, conferido_em, central_item_id")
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
      // A Entrada de clientes manda direto ao robô desde 16/12/2026: a linha que foi de novo por lá vale no lugar do pedido.
      const daEntrada = await ler(admin().from("proc_entrada_itens").select("id, cnj, envio").not("envio", "is", null).limit(LIMITE));
      const digitos = (valor: unknown) => String(valor ?? "").replace(/\D/g, "");
      const envioPorCnj = new Map(daEntrada.map((item) => [digitos(item.cnj), item.envio as EnvioDaLinha]));
      const noSharePoint: ItemParado[] = [];
      const noRobo: ItemParado[] = daEntrada.flatMap((item) => {
        const envio = item.envio as EnvioDaLinha;
        if (envio.situacao !== "erro" || envio.pedidoId || !envio.enviadoEm || !paradoNoRobo(envio.enviadoEm, agora)) return [];
        return [{ rotulo: processoDaFila(texto(item.cnj)) ?? "Sem processo", desde: envio.enviadoEm, detalhe: motivo(envio.erro?.replace(/^Abertura da pasta:\s*/i, "")) }];
      });
      for (const linha of linhas) {
        const naEntrada = envioPorCnj.get(digitos(linha.processo));
        if (naEntrada && naEntrada.pedidoId !== linha.id) continue;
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
      const catalogo = (tabela: string) => ultima(sama().from(tabela).select("atualizado_em").order("atualizado_em", { ascending: false }).limit(1), "atualizado_em");
      const [vios, djen, kurier, pauta, processos, prazos, fenix, ...catalogos] = await Promise.all([
        leituraDoVios(),
        ultima(db.from("vistagem_djen_buscas").select("executada_em").is("erro", null).order("executada_em", { ascending: false }).limit(1), "executada_em"),
        ultima(db.from("vistagem_kurier_arquivos").select("processado_em").eq("status", "processado").not("processado_em", "is", null).order("processado_em", { ascending: false }).limit(1), "processado_em"),
        ultima(db.from("aud_leituras").select("terminada_em").not("terminada_em", "is", null).order("terminada_em", { ascending: false }).limit(1), "terminada_em"),
        ultima(db.from("proc_sync_execucoes").select("iniciado_em").eq("status", "ok").order("iniciado_em", { ascending: false }).limit(1), "iniciado_em"),
        ler(db.from("gestao_prazos_dias").select("dia, atualizado_em").order("dia", { ascending: false }).limit(1)),
        ultima(sama().from("vios_revisoes_envio").select("criado_em").order("criado_em", { ascending: false }).limit(1), "criado_em"),
        ...["vios_fluxos_tarefas", "vios_tipos_tarefa", "vios_materias", "vios_feriados"].map(catalogo),
      ]);
      // As rotinas rodam uma ou duas vezes por dia: 30 horas sem rodar é uma rodada perdida, não um atraso.
      const LIMITE_MS = 30 * HORA_MS;
      const todoDia = (rotulo: string, desde: string | null) => (desde && agora.getTime() - Date.parse(desde) > LIMITE_MS ? [{ rotulo, desde }] : []);
      const emDiaUtil = (rotulo: string, desde: string | null) => (desde && tempoUtil(desde, agora, ehDiaUtil) > LIMITE_MS ? [{ rotulo, desde }] : []);
      const catalogoMaisVelho = catalogos.filter((em): em is string => Boolean(em)).sort()[0] ?? null;
      return [
        {
          titulo: "Rotina que parou de rodar",
          itens: [
            ...todoDia("Leitura do VIOS no SAMA", vios),
            ...todoDia("Busca no DJEN", djen),
            ...emDiaUtil("Importação da Kurier", kurier),
            ...emDiaUtil("Leitura das audiências no PJe", pauta),
            ...todoDia("Atualização do Controle Processual", processos),
            // A lista do dia sai às 6h15: esta rodada é em dia útil, depois das 12h.
            ...(prazos[0] && prazos[0].dia !== hojeEmSaoPaulo() ? [{ rotulo: "Lista de hoje da Gestão de Prazos, que não saiu às 6h15", desde: String(prazos[0].atualizado_em) }] : []),
            ...emDiaUtil("Captura das peças para a Fênix", fenix),
            ...(catalogoMaisVelho && agora.getTime() - Date.parse(catalogoMaisVelho) > CATALOGO_VALE_MS ? [{ rotulo: "Atualização do catálogo do VIOS (fluxos, tipos, matérias e feriados)", desde: catalogoMaisVelho }] : []),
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
    const [parado, erros] = await Promise.all([coletarParados(agora), coletarErros(new Date(agora.getTime() - DIA_MS))]);
    const { grupos } = parado;
    // Fonte de erro que não responde também é um silêncio: entra na mesma lista do dia.
    const semResposta = [...new Set([...parado.semResposta, ...erros.semResposta])];
    const parados = grupos.reduce((soma, grupo) => soma + grupo.itens.length, 0);
    const mensagem = mensagemDosParados(grupos, agora, semResposta);
    const envio = rodada ? await fecharRodada(rodada, { resumo: { parados, semResposta, grupos: grupos.map((grupo) => ({ titulo: grupo.titulo, itens: grupo.itens.length })) }, mensagem }) : null;
    return { diaUtil: true, parados, semResposta, mensagem, enviado: Boolean(envio?.enviado) };
  } catch (erro) {
    if (rodada) await avisarRodadaComErro(rodada, "o aviso do que está parado", erro);
    throw erro;
  }
}
