import { chaveNome, nomesDasPessoas } from "@/lib/vistagem/agendamento";
import { compararTarefa, dataBr, soATarefaNoViosPeloRobo } from "@/lib/vistagem/check";
import { ehCienciaNf, ehVerificarRenuncia } from "@/lib/vistagem/ciencia-agendamentos";
import type { AgendamentoResumo } from "@/lib/vistagem/types";

/**
 * Agente que confere os agendamentos (pedido de 15/12/2026): todo dia, o que a Vistagem e os pedidos de pasta mandaram
 * agendar × como está no VIOS agora (a cópia do SAMA). Aqui ficam as regras, puras; quem lê os bancos, abre o chamado
 * no Responsum e avisa no WhatsApp é `conferencia-server.ts`.
 *
 * Medidas em 20 dias de lançamentos antes de entrar: mudança feita depois por uma pessoa (data antecipada, pasta
 * redistribuída, tarefa concluída) não é inconsistência do agendamento e fica de fora; a exceção é a tarefa que ficou
 * em aberto para depois da fatal, que é risco de prazo, seja quem for que mudou.
 */

/** A tarefa como está no VIOS agora (linha da cópia). */
export interface TarefaNoViosAgora {
  ci: string;
  tarefa: string | null;
  pasta: string | null;
  cnj: string | null;
  /** AAAA-MM-DD */
  data: string | null;
  responsaveis: string[];
  /** "Aberta", "Concluída", "Cancelada"… */
  situacao: string | null;
  lidaEm: string | null;
}

/** O que foi mandado agendar numa publicação (ou num pedido de pasta). */
export interface LancamentoParaConferir {
  id: string;
  processo: string | null;
  pasta: string | null;
  area: string | null;
  /** Saiu da esteira como agendada: não pode faltar tarefa nem envio. */
  encerrado: boolean;
  /** As tarefas foram canceladas de propósito (devolução do Check). */
  devolvido: boolean;
  tarefas: AgendamentoResumo[];
  /** Quando o robô terminou cada tarefa (id da tarefa → instante). */
  gravadaEm: Record<string, string | null>;
  avisosDoRobo: string[];
}

/** Publicação que foi para a Central do SharePoint abrir a pasta: quem agenda é a equipe, e não há tarefa no Orquestra. */
export interface AberturaParaConferir {
  id: string;
  processo: string | null;
  area: string | null;
  situacao: string;
  linkVios: string | null;
  feitoEm: string | null;
}

export interface ContextoDaConferencia {
  noVios: Map<string, TarefaNoViosAgora>;
  naPasta: Map<string, TarefaNoViosAgora[]>;
  /** AAAA-MM-DD (São Paulo). */
  hoje: string;
  /** Instante da última leitura do VIOS: o que foi gravado depois dela ainda não está na cópia. */
  copiaAte: string;
  ehDiaUtil: (iso: string) => boolean;
}

export type RegraDaConferencia =
  | "sem_agendamento"
  | "envio_incompleto"
  | "fora_do_vios"
  | "diferente_do_pedido"
  | "sem_responsavel"
  | "pasta_errada"
  | "depois_da_fatal"
  | "dia_nao_util"
  | "sem_protocolar"
  | "repetida"
  | "tudo_cancelado"
  | "responsavel_do_fluxo";

export interface Inconsistencia {
  /** Identifica a inconsistência entre as rodadas: cada uma vira chamado uma vez só. */
  chave: string;
  regra: RegraDaConferencia;
  processo: string | null;
  pasta: string | null;
  area: string | null;
  cis: string[];
  /** O que aconteceu, numa frase. */
  texto: string;
}

/** Atendimento da controladoria: recebe tarefas de muitos processos, e tarefa igual nele é normal. */
const PASTA_DA_CONTROLADORIA = "51762";
/** Folga entre a gravação pelo robô e a leitura do VIOS. */
const FOLGA_DA_COPIA_MS = 60 * 60_000;
/** A cópia só relê o que está em aberto: linha que parou de ser lida pode estar com a situação antiga. */
const LEITURA_RECENTE_MS = 3 * 24 * 60 * 60_000;

/** O robô avisa quando não conseguiu pôr (ou conferir) o responsável de uma tarefa do fluxo, com as CIs. */
const FLUXO_SEM_CONFERIR = /Nem toda tarefa do fluxo ficou com o responsável certo/i;

const digitos = (texto: string | null | undefined) => String(texto ?? "").replace(/\D/g, "");
const diaEmSaoPaulo = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
const emAberto = (tarefa: TarefaNoViosAgora | undefined) => tarefa?.situacao === "Aberta";
/** O usuário do robô no VIOS ("Fênix Agendador", "Fênix Rpa - Agendador de Tarefas"): tarefa só com ele está sem dono. */
const ehORobo = (nome: string) => /^FENIX\b.*AGENDADOR/i.test(chaveNome(nome));
const lista = (itens: string[]) => (itens.length < 2 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`);

/** CIs que o robô devolveu para a tarefa (a pedida e as do fluxo); sem o relatório, só a pedida. */
function gravadasDe(tarefa: AgendamentoResumo): { ci: string; tipo: string; principal: boolean }[] {
  if (tarefa.viosTarefas?.length) return tarefa.viosTarefas.map((t) => ({ ci: digitos(t.ci), tipo: t.tipo ?? "Tarefa do fluxo", principal: t.principal }));
  return tarefa.viosTarefaId ? [{ ci: digitos(tarefa.viosTarefaId), tipo: tarefa.tarefa, principal: true }] : [];
}

/** O que ficou diferente do pedido no lançamento e continua diferente no VIOS, com a tarefa em aberto. */
function diferencasQueFicaram(tarefa: AgendamentoResumo, contexto: ContextoDaConferencia, gravadaEm: string | null): string[] {
  const comparacao = compararTarefa(tarefa);
  const agora = contexto.noVios.get(digitos(comparacao.ci));
  // O robô lança hoje o que estava vistado para um dia que já passou (a fila esperou o VIOS): é a regra, não um erro.
  const diaDaGravacao = gravadaEm ? diaEmSaoPaulo(gravadaEm) : null;
  const jaTinhaPassado = Boolean(diaDaGravacao && tarefa.data && tarefa.data < diaDaGravacao);
  // Só vale a data que continua como o robô gravou: se já é outra, uma pessoa viu e acertou.
  const doFluxo = comparacao.datasDoFluxo.flatMap((data) => {
    if (data.situacao !== "diverge" || jaTinhaPassado) return [];
    const noVios = (tarefa.viosTarefas ?? []).filter((t) => !t.principal && chaveNome(t.tipo ?? "") === chaveNome(data.nome)).map((t) => contexto.noVios.get(digitos(t.ci)));
    const aberta = noVios.find(emAberto);
    if (!aberta || !data.noVios.includes(aberta.data ?? "") || noVios.some((t) => t?.data === data.pedido)) return [];
    return [`${data.nome} (CI ${aberta.ci}): data pedida ${dataBr(data.pedido)}, no VIOS ${dataBr(aberta.data)}`];
  });
  const daTarefa = comparacao.divergencias.flatMap((divergencia) => {
    if (divergencia.campo === "fluxo" || !emAberto(agora)) return [];
    if (divergencia.campo === "data") return jaTinhaPassado || agora?.data !== comparacao.data.noVios ? [] : [`data pedida ${dataBr(tarefa.data)}, no VIOS ${dataBr(agora?.data ?? null)}`];
    if (divergencia.campo === "responsavel") {
      const atuais = new Set((agora?.responsaveis ?? []).map(chaveNome));
      const corrigido = comparacao.responsavel.pedido.length > 0 && comparacao.responsavel.pedido.every((nome) => atuais.has(chaveNome(nome)));
      return corrigido ? [] : [divergencia.texto];
    }
    return [divergencia.texto];
  });
  return [...daTarefa, ...doFluxo];
}

/** As inconsistências de uma publicação (ou de um pedido de pasta). */
export function conferirLancamento(lancamento: LancamentoParaConferir, contexto: ContextoDaConferencia): Inconsistencia[] {
  const { noVios, naPasta, hoje, ehDiaUtil } = contexto;
  const copiaAte = Date.parse(contexto.copiaAte);
  const achadas: Inconsistencia[] = [];
  const achar = (regra: RegraDaConferencia, id: string, cis: string[], texto: string) =>
    achadas.push({ chave: `${regra}:${id}`, regra, processo: lancamento.processo, pasta: lancamento.pasta, area: lancamento.area, cis, texto });

  if (lancamento.encerrado && !lancamento.tarefas.length) {
    achar("sem_agendamento", lancamento.id, [], "A publicação foi encerrada como agendada, mas não tem nenhuma tarefa.");
    return achadas;
  }
  const lidaHaPouco = (tarefa: TarefaNoViosAgora) => Boolean(tarefa.lidaEm && copiaAte - Date.parse(tarefa.lidaEm) < LEITURA_RECENTE_MS);
  const avisadasPeloRobo = new Set(lancamento.avisosDoRobo.filter((aviso) => FLUXO_SEM_CONFERIR.test(aviso)).flatMap((aviso) => [...aviso.matchAll(/\bCI (\d+)/g)].map((m) => m[1])));
  const doLancamento = new Set(lancamento.tarefas.flatMap((tarefa) => gravadasDe(tarefa).map((t) => t.ci)));

  for (const tarefa of lancamento.tarefas) {
    const gravadas = gravadasDe(tarefa);
    const concluida = tarefa.envioStatus === "concluido" && !tarefa.envioSimulado;
    if (lancamento.encerrado && (!concluida || !gravadas.length)) {
      // Marcada à mão depois de o robô cair no meio: a tarefa está na pasta, só sem o CI aqui.
      if ((naPasta.get(lancamento.pasta ?? "") ?? []).some((t) => chaveNome(t.tarefa ?? "") === chaveNome(tarefa.tarefa))) continue;
      achar("envio_incompleto", tarefa.id, [], `${tarefa.tarefa}: a publicação foi encerrada, mas o robô não confirmou esta tarefa no VIOS${tarefa.envioErro ? ` (${tarefa.envioErro.split("\n")[0].slice(0, 160)})` : ""}.`);
      continue;
    }
    if (!concluida) continue;

    const gravadaEm = lancamento.gravadaEm[tarefa.id] ?? null;
    const jaDeviaEstarNaCopia = Boolean(gravadaEm && Date.parse(gravadaEm) < copiaAte - FOLGA_DA_COPIA_MS);
    const fora = jaDeviaEstarNaCopia ? gravadas.filter((t) => !noVios.has(t.ci)) : [];
    if (fora.length) {
      achar("fora_do_vios", tarefa.id, fora.map((t) => t.ci), `O robô disse que agendou ${lista(fora.map((t) => `${t.tipo} (CI ${t.ci})`))}, mas não está no VIOS.`);
    }

    const diferencas = diferencasQueFicaram(tarefa, contexto, gravadaEm);
    if (diferencas.length) {
      const ci = digitos(compararTarefa(tarefa).ci);
      achar("diferente_do_pedido", tarefa.id, ci ? [ci] : [], `${tarefa.tarefa}${ci ? ` (CI ${ci})` : ""} ficou diferente do pedido: ${diferencas.join("; ")}.`);
    }

    const agora = gravadas.flatMap((t) => {
      const atual = noVios.get(t.ci);
      return atual ? [{ ...t, atual }] : [];
    });
    const abertas = agora.filter((t) => emAberto(t.atual) && lidaHaPouco(t.atual));

    const semDono = abertas.filter((t) => !t.atual.responsaveis.length || t.atual.responsaveis.every(ehORobo));
    if (semDono.length) achar("sem_responsavel", tarefa.id, semDono.map((t) => t.ci), `${lista(semDono.map((t) => `${t.tipo} (CI ${t.ci})`))} está no VIOS sem responsável.`);

    // Só nas que o robô avisou: nas outras, quem está diferente foi trocado depois por uma pessoa.
    const comOutro = abertas.flatMap((t) => {
      if (!avisadasPeloRobo.has(t.ci) || !t.atual.responsaveis.length) return [];
      const pedidos = /REVISAR/i.test(t.tipo) ? nomesDasPessoas(tarefa.revisor) : t.principal || /PROTOCOLAR/i.test(t.tipo) ? nomesDasPessoas(tarefa.responsavel) : [];
      const atuais = new Set(t.atual.responsaveis.map(chaveNome));
      return pedidos.length && !pedidos.some((nome) => atuais.has(chaveNome(nome))) ? [{ ci: t.ci, texto: `${t.tipo} (CI ${t.ci}) está com ${lista(t.atual.responsaveis)}, e o pedido era ${lista(pedidos)}` }] : [];
    });
    if (comOutro.length) achar("responsavel_do_fluxo", tarefa.id, comOutro.map((t) => t.ci), `O robô avisou que não conferiu o responsável do fluxo: ${comOutro.map((t) => t.texto).join("; ")}.`);

    // Duas pastas do mesmo processo no VIOS são comuns (a intimação se liga a uma delas): só vale se o processo é outro.
    const noutraPasta = agora.filter((t) => lancamento.pasta && digitos(t.atual.pasta) !== digitos(lancamento.pasta) && digitos(t.atual.cnj) !== digitos(lancamento.processo));
    if (noutraPasta.length) {
      achar("pasta_errada", tarefa.id, noutraPasta.map((t) => t.ci), `${lista(noutraPasta.map((t) => `${t.tipo} (CI ${t.ci})`))} está na pasta ${noutraPasta[0].atual.pasta ?? "sem número"}, de outro processo; a da publicação é a ${lancamento.pasta}.`);
    }

    const fatal = tarefa.dataFatal;
    const depoisDaFatal = fatal
      ? abertas.filter((t) => (t.principal || /REVISAR|PROTOCOLAR/i.test(t.tipo)) && t.atual.data !== null && t.atual.data > fatal)
      : [];
    if (fatal && depoisDaFatal.length) {
      achar(
        "depois_da_fatal",
        tarefa.id,
        depoisDaFatal.map((t) => t.ci),
        `${lista(depoisDaFatal.map((t) => `${t.tipo} em ${dataBr(t.atual.data)} (CI ${t.ci})`))}: em aberto no VIOS, e a fatal da vistagem era ${dataBr(fatal)}.`
      );
    }

    for (const t of abertas) {
      const data = t.atual.data;
      if (data && data >= hoje && !ehDiaUtil(data)) {
        achar("dia_nao_util", `${t.ci}:${data}`, [t.ci], `${t.tipo} (CI ${t.ci}) está no VIOS para ${dataBr(data)}, que não é dia útil.`);
      }
    }

    const principal = abertas.find((t) => t.principal);
    if (principal && fatal && fatal >= hoje && soATarefaNoViosPeloRobo(tarefa)) {
      const alguemProtocola = (naPasta.get(principal.atual.pasta ?? "") ?? []).some((t) => emAberto(t) && /PROTOCOLAR/i.test(t.tarefa ?? ""));
      if (!alguemProtocola) {
        achar("sem_protocolar", tarefa.id, [principal.ci], `${tarefa.tarefa} (CI ${principal.ci}) tem fatal em ${dataBr(fatal)}, mas não há 3. PROTOCOLAR em aberto na pasta.`);
      }
    }
    if (principal && tarefa.etiqueta !== "PROVIDENCIA" && principal.atual.pasta !== PASTA_DA_CONTROLADORIA) {
      const iguais = (naPasta.get(principal.atual.pasta ?? "") ?? []).filter(
        (t) => emAberto(t) && !doLancamento.has(t.ci) && t.data === principal.atual.data && chaveNome(t.tarefa ?? "") === chaveNome(principal.atual.tarefa ?? "")
      );
      if (iguais.length) {
        const cis = [principal.ci, ...iguais.map((t) => t.ci)].sort();
        achar("repetida", cis.join("+"), cis, `${tarefa.tarefa} está repetida na pasta, em aberto para o mesmo dia (${dataBr(principal.atual.data)}): CIs ${lista(cis)}.`);
      }
    }
  }

  // Só o que tem providência: a VERIFICAR RENÚNCIA o próprio VIOS fecha, e a CIÊNCIA NF não pede mais nada.
  const deVerdade = lancamento.tarefas.filter((tarefa) => !ehVerificarRenuncia(tarefa.tarefa) && !ehCienciaNf(tarefa.tarefa));
  const situacoes = deVerdade.flatMap((tarefa) => gravadasDe(tarefa).map((t) => noVios.get(t.ci)));
  if (!lancamento.devolvido && situacoes.length && situacoes.every((t) => t?.situacao === "Cancelada")) {
    const pasta = situacoes[0]?.pasta ?? "";
    if (!(naPasta.get(pasta) ?? []).some((t) => emAberto(t))) {
      achar("tudo_cancelado", lancamento.id, situacoes.map((t) => t!.ci), `Todas as tarefas da publicação foram canceladas no VIOS (${lista(deVerdade.map((t) => t.tarefa))}) e não há outra em aberto na pasta.`);
    }
  }
  return achadas;
}

/** "...&pxe_id=944575" → { tarefa }, "...&processos_id=61340" → { pasta }. */
export function destinoDoLink(link: string | null): { tarefa?: string; pasta?: string } {
  const tarefa = link?.match(/[?&]pxe_id=(\d+)/)?.[1];
  const pasta = link?.match(/[?&]processos_id=(\d+)/)?.[1];
  return tarefa ? { tarefa } : pasta ? { pasta } : {};
}

/** Publicação que foi para a Central do SharePoint: o pedido foi cumprido ou cancelado e não há tarefa no VIOS. */
export function conferirAbertura(abertura: AberturaParaConferir, contexto: ContextoDaConferencia): Inconsistencia[] {
  const achar = (texto: string, pasta: string | null): Inconsistencia[] => [
    { chave: `sem_agendamento:${abertura.id}`, regra: "sem_agendamento", processo: abertura.processo, pasta, area: abertura.area, cis: [], texto },
  ];
  if (abertura.situacao === "cancelado") return achar("O pedido de abertura de pasta foi cancelado na Central do SharePoint e a publicação ficou sem agendamento.", null);
  if (abertura.situacao !== "cumprido") return [];
  if (!abertura.feitoEm || Date.parse(abertura.feitoEm) > Date.parse(contexto.copiaAte) - FOLGA_DA_COPIA_MS) return [];
  const { tarefa, pasta } = destinoDoLink(abertura.linkVios);
  if (tarefa) return contexto.noVios.has(tarefa) ? [] : achar(`O pedido de abertura de pasta foi dado como cumprido na Central do SharePoint com a tarefa CI ${tarefa}, que não está no VIOS.`, null);
  if (pasta) return (contexto.naPasta.get(pasta) ?? []).length ? [] : achar(`O pedido foi dado como cumprido na Central do SharePoint com a pasta ${pasta}, que não tem nenhuma tarefa no VIOS.`, pasta);
  return achar("O pedido de abertura de pasta foi dado como cumprido na Central do SharePoint sem o link do VIOS.", null);
}

/** Uma vez cada (a mesma repetição aparece nas duas publicações). */
export function semRepetir(itens: Inconsistencia[]): Inconsistencia[] {
  return [...new Map(itens.map((item) => [item.chave, item])).values()];
}

export interface TotaisDaConferencia {
  publicacoes: number;
  tarefas: number;
  /** Instante da leitura do VIOS usada. */
  copiaAte: string;
}

const FUSO = "America/Sao_Paulo";
const diaCurto = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" });
const diaInteiro = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const inteiro = new Intl.NumberFormat("pt-BR");

/** Na ordem do chamado: primeiro o que não foi agendado, depois o que foi agendado errado. */
const REGRAS: { regra: RegraDaConferencia; titulo: string; oQueFazer: string }[] = [
  { regra: "fora_do_vios", titulo: "Agendada pelo robô, mas não está no VIOS", oQueFazer: "Confira na pasta e agende de novo se faltar." },
  { regra: "sem_agendamento", titulo: "Publicação sem nenhum agendamento", oQueFazer: "Confira se precisa agendar." },
  { regra: "envio_incompleto", titulo: "Tarefa que o robô não confirmou no VIOS", oQueFazer: "Confira na pasta e agende se faltar." },
  { regra: "diferente_do_pedido", titulo: "Agendada diferente do pedido", oQueFazer: "Acerte no VIOS ou confirme o que está lá." },
  { regra: "depois_da_fatal", titulo: "Em aberto para depois da fatal", oQueFazer: "Confira se o prazo mudou; se não mudou, a tarefa está atrasada." },
  { regra: "sem_protocolar", titulo: "Prazo com fatal e sem 3. PROTOCOLAR", oQueFazer: "Inclua quem protocola." },
  { regra: "sem_responsavel", titulo: "Tarefa sem responsável", oQueFazer: "Inclua o responsável no VIOS." },
  { regra: "responsavel_do_fluxo", titulo: "Responsável do fluxo diferente do pedido", oQueFazer: "Confira quem deve ficar com a tarefa." },
  { regra: "pasta_errada", titulo: "Tarefa na pasta de outro processo", oQueFazer: "Passe para a pasta certa." },
  { regra: "dia_nao_util", titulo: "Tarefa em dia que não é útil", oQueFazer: "Passe para um dia útil." },
  { regra: "repetida", titulo: "Prazo repetido na mesma pasta", oQueFazer: "Confira se uma delas deve ser cancelada." },
  { regra: "tudo_cancelado", titulo: "Todas as tarefas canceladas no VIOS", oQueFazer: "Confira se o processo ficou mesmo sem providência." },
];

function porRegra(itens: Inconsistencia[]) {
  return REGRAS.flatMap((regra) => {
    const daRegra = itens.filter((item) => item.regra === regra.regra);
    return daRegra.length ? [{ ...regra, itens: daRegra }] : [];
  });
}

const quantas = (n: number) => (n === 1 ? "1 inconsistência" : `${n} inconsistências`);
const semProcesso = "Sem número de processo";

/** Título e descrição do chamado no Responsum: o que aconteceu em cada processo. */
export function chamadoDaConferencia(itens: Inconsistencia[], totais: TotaisDaConferencia, agora: Date): { titulo: string; descricao: string } {
  const processos = new Set(itens.map((item) => item.processo ?? item.chave)).size;
  const blocos = porRegra(itens).map((grupo, indice) =>
    [
      `${indice + 1}. ${grupo.titulo.toUpperCase()} (${grupo.itens.length})`,
      grupo.oQueFazer,
      ...grupo.itens.map((item) => `- ${[item.processo ?? semProcesso, item.pasta ? `pasta ${item.pasta}` : null, item.area].filter(Boolean).join(" · ")}: ${item.texto}`),
    ].join("\n")
  );
  return {
    titulo: `ORQUESTRAI: ${quantas(itens.length)} nos agendamentos (${diaInteiro.format(agora)})`,
    descricao: [
      `Chamado aberto pelo agente do ORQUESTRAI que confere os agendamentos todos os dias, em ${diaInteiro.format(agora)} às ${hora.format(agora)}.`,
      `O que aconteceu: ${quantas(itens.length)} em ${processos === 1 ? "1 processo" : `${processos} processos`}, comparando o que foi pedido com o que está no VIOS.`,
      ...blocos,
      `Foram conferidas ${inteiro.format(totais.publicacoes)} publicações e ${inteiro.format(totais.tarefas)} tarefas, com a leitura do VIOS de ${diaCurto.format(new Date(totais.copiaAte))} às ${hora.format(new Date(totais.copiaAte))}. Cada inconsistência entra num chamado só.`,
    ].join("\n\n"),
  };
}

/** Até aqui a mensagem conta cada caso por inteiro; acima, só os processos por tipo, e o detalhe fica no chamado. */
const CABE_INTEIRO = 4;
const PROCESSOS_POR_TIPO = 5;

/** A mensagem do dia no grupo: as inconsistências novas com o link do chamado, ou que está tudo certo. */
export function mensagemDaConferencia(itens: Inconsistencia[], totais: TotaisDaConferencia, chamado: { url: string } | { erro: string } | null, agora: Date): string {
  const conferidas = `Conferi ${inteiro.format(totais.publicacoes)} publicações e ${inteiro.format(totais.tarefas)} tarefas no VIOS`;
  const titulo = `🔎 *Conferência dos agendamentos* (${diaCurto.format(agora)})`;
  if (!itens.length) return `${titulo}\n\n✅ ${conferidas}. Nenhuma inconsistência nova.`;
  const blocos = porRegra(itens).map((grupo) => {
    if (itens.length <= CABE_INTEIRO) return [`*${grupo.titulo}*`, ...grupo.itens.map((item) => `• ${item.processo ?? semProcesso}: ${item.texto}`)].join("\n");
    const linhas = grupo.itens.slice(0, PROCESSOS_POR_TIPO).map((item) => `• ${item.processo ?? semProcesso}${item.area ? ` (${item.area})` : ""}`);
    if (grupo.itens.length > PROCESSOS_POR_TIPO) linhas.push(`• … e mais ${grupo.itens.length - PROCESSOS_POR_TIPO}`);
    return [`*${grupo.titulo}*: ${grupo.itens.length}`, ...linhas].join("\n");
  });
  const rodape = !chamado ? null : "url" in chamado ? `Detalhes no chamado do Responsum: ${chamado.url}` : "Não consegui abrir o chamado no Responsum: tento de novo na próxima conferência.";
  return [titulo, `⚠️ ${conferidas}: ${quantas(itens.length)}.`, ...blocos, ...(rodape ? [rodape] : [])].join("\n\n");
}
