/**
 * Árvore de tarefas do VIOS (fluxo automático): o que cada tipo de tarefa cria
 * sozinho ao ser criado ou concluído. Vem da tabela vios_fluxos_tarefas do SAMA,
 * que o robô relê toda semana na tela processos-etapas-tree.php do VIOS.
 */

import type { EtiquetaAgendamento } from "./agendamento";

/** Quem o robô coloca em cada tarefa criada junto (mesma regra do sama-rpa). */
export type PapelNoFluxo = "revisor" | "protocolar" | "responsavel";

/** O robô mantém essa pessoa no 3. PROTOCOLAR, junto do responsável. */
export const PESSOA_FIXA_PROTOCOLAR = "Samuel Willian Silva";

/**
 * De onde a tarefa filha conta a data (aba "Fluxo Automático - Criação" do tipo pai no VIOS): do dia em que
 * o VIOS a cria (atual), da data para conclusão da tarefa pai (pai) ou da data base da tarefa pai (pai_base).
 */
export type BaseDaData = "atual" | "pai" | "pai_base" | "outro";

/** Aba "Prazos" do tipo no VIOS: N dias, "Prazo Negativo" (conta para trás) e dias úteis ou corridos. */
export interface RegraDePrazo {
  dias: number;
  negativo: boolean;
  corridos: boolean;
}

/** Um tipo de tarefa na árvore (linha de vios_fluxos_tarefas). */
export interface TipoNaArvore {
  nome: string;
  prazo: string | null;
  criacao: number[];
  conclusao: number[];
  /** Null: o robô ainda não leu a aba Prazos deste tipo. */
  regraPrazo?: RegraDePrazo | null;
  /** De onde cada filha (id) conta a data; null: o robô ainda não leu a aba de criação. */
  baseDasFilhas?: Map<number, BaseDaData> | null;
  /** Quem o VIOS põe nas tarefas do tipo (SAMA vios_tipos_tarefa); null: o catálogo não leu. */
  responsabilidade?: ResponsabilidadeDoTipo | null;
  /** Prazo, Providência ou Compromisso pelas etiquetas do tipo (vios_tipos_tarefa); null: sem etiqueta de classe. */
  classe?: EtiquetaAgendamento | null;
  /** Dias úteis que o Enviar e o Revisar vêm antes nesta área (`ANTECIPACAO_INSOLVENCIA`); posto por `arvoreDaArea`. */
  antecipaEnviar?: number;
  /** Dias úteis que o Enviar e o Revisar vêm depois no prazo curto (`PRAZO_CURTO_INSOLVENCIA`); posto por `arvoreDaArea`. */
  adiaEnviar?: number;
}

/**
 * Cadastro do tipo no VIOS › Responsabilidade: quem o VIOS põe em toda tarefa desse tipo. O robô usa no lançamento
 * para decidir quem fica em cada tarefa do fluxo (sama-rpa regras-fluxo.js); o Orquestra, para prever o mesmo.
 */
export interface ResponsabilidadeDoTipo {
  /** Pessoas fixas do tipo (ex.: VERIFICAR ATA = Larissa). */
  fixos: string[];
  /** Marcações do cadastro; null enquanto o catálogo só leu os fixos (SAMA sem a 0060 ou sem a nova leitura). */
  regras: { advogado: boolean; auxiliar: boolean; estagiario: boolean; coordenador: boolean; grupo: boolean } | null;
  /**
   * O fixo veio da regra da área do Orquestra (`RESPONSAVEL_FIXO_DA_AREA`, posta por `arvoreComResponsavelDaArea`), e não do cadastro
   * do VIOS: o VIOS não sabe dele, então o robô recebe a pessoa como escolhida (`responsaveisFixosDoFluxo`).
   */
  daArea?: boolean;
}

export interface TarefaDoFluxo {
  id: string;
  nome: string;
  /** Prazo como o VIOS mostra na árvore ("2 dias"). */
  prazo: string | null;
  papel: PapelNoFluxo;
  /** Outras tarefas que esta cria junto (o VIOS encadeia). */
  tambemCria: string[];
  /** Tarefas que esta cria quando for concluída (ex.: 4. VALIDAR PROTOCOLO). */
  aoConcluir: string[];
  /** Como o VIOS data esta tarefa; null quando a regra não foi lida (o Orquestra usa a conta antiga). */
  regra: (RegraDePrazo & { base: BaseDaData }) | null;
  /** Quem o VIOS põe neste tipo; null quando não foi lido (fica o responsável da vistagem, como o robô faz). */
  responsabilidade: ResponsabilidadeDoTipo | null;
  /** Classe do tipo no VIOS (dá a cor no fluxo: Providência azul-claro); ausente ou null quando não foi lida. */
  classe?: EtiquetaAgendamento | null;
  /** As que esta cria junto, com as regras delas (fluxo dentro do fluxo: Embargos › 2. REVISAR). */
  filhas: TarefaDoFluxo[];
}

export interface FluxoDaTarefa {
  /** Criadas junto com a tarefa; o robô troca os responsáveis destas. */
  criacao: TarefaDoFluxo[];
  /** Criadas pelo VIOS quando a tarefa for concluída (responsável padrão do VIOS). */
  conclusao: { id: string; nome: string; prazo: string | null }[];
  /**
   * Regra da insolvência (`ANTECIPACAO_INSOLVENCIA`): o Enviar e o Revisar vêm estes dias úteis antes da conta do
   * VIOS, e o Protocolar continua 1 dia útil antes da fatal (o robô grava no VIOS). Ausente nas outras tarefas.
   */
  antecipaEnviar?: number;
  /**
   * Prazo curto na insolvência (`PRAZO_CURTO_INSOLVENCIA`): o Enviar e o Revisar vêm estes dias úteis depois da conta
   * do VIOS, e o Protocolar continua 1 dia útil antes da fatal (o robô grava no VIOS). Ausente nas outras tarefas.
   */
  adiaEnviar?: number;
}

/** Dias úteis do Enviar até o Revisar e o Protocolar, conforme o fluxo da tarefa. */
export interface CadeiaDoPrazo {
  revisar: number | null;
  protocolar: number;
  /** Dias úteis que o Enviar e o Revisar vieram antes da conta do VIOS (regra da insolvência); o Protocolar não muda. */
  antecipada?: number;
  /** Dias úteis que o Enviar e o Revisar vieram depois da conta do VIOS (prazo curto na insolvência); o Protocolar não muda. */
  adiada?: number;
}

/** Fluxo padrão (2. REVISAR em 1 dia e 3. PROTOCOLAR em 2): Enviar D-3, Revisar D-2, Protocolar D-1. */
export const CADEIA_PADRAO: CadeiaDoPrazo = { revisar: 1, protocolar: 2 };

/**
 * Regra da insolvência (pedido de 11/11/2026): o tipo de tarefa compartilhado com outras áreas segue no VIOS o fluxo
 * comum (Revisar 1 dia útil e Protocolar 2 depois do Enviar: Enviar D-3, Revisar D-2, Protocolar D-1). Numa pasta de
 * Insolvência ou Cível | Insolvência, quando o prazo do tipo no VIOS é de 10 dias ou mais E o prazo marcado na
 * vistagem também (correção de 11/11/2026: com 5 dias, nada muda), o Enviar e o Revisar vão 2 dias úteis antes e o
 * Protocolar e a fatal ficam: Enviar D-5, Revisar D-4, Protocolar D-1, igual às tarefas próprias da insolvência
 * (MANIFESTAÇÃO - FLUXO D5, Protocolar 4 dias depois do Enviar), que já vêm certas do VIOS.
 * A árvore da área marca o tipo (`antecipaEnviar`); o prazo marcado decide em `fluxoDoPrazo` (fluxo-previsto.ts).
 */
export const ANTECIPACAO_INSOLVENCIA = {
  areas: ["INSOLVENCIA", "CIVEL | INSOLVENCIA"],
  /** Prazo do tipo no VIOS (aba Prazos) a partir do qual vale. */
  prazoMinimo: 10,
  /** Prazo marcado na vistagem (dias do atalho ou, com a fatal no calendário, da publicação até ela) a partir do qual vale. */
  prazoMarcadoMinimo: 10,
  /** Dias úteis que o Enviar e o Revisar vêm antes. */
  dias: 2,
} as const;

/**
 * O outro lado da regra (pedido de 18/11/2026, 4008806-15, "está pulando 2 dias em prazo de 5 dias"): na Insolvência
 * e na Cível | Insolvência, o tipo cujo fluxo no VIOS já tem o Protocolar 4 dias úteis depois do Enviar (Enviar D-5:
 * EMBARGOS DE DECLARAÇÃO, RESPOSTA AOS EMBARGOS, AGRAVO DE INSTRUMENTO…), com prazo marcado de MENOS de 10 dias, vai
 * como o fluxo comum: o Enviar e o Revisar 2 dias úteis depois (Enviar D-3, Revisar D-2) e o Protocolar onde estava,
 * 1 dia útil antes da fatal (o robô grava no VIOS). Ex.: fatal 25/11 (feriado 20/11) → Enviar 19/11, Revisar 23/11,
 * Protocolar 24/11, em vez de Enviar 17/11. A MANIFESTAÇÃO - FLUXO D5 (612) fica sempre como o VIOS cria: o jurídico a
 * escolhe para ter o Enviar 5 dias antes. Com 10 dias ou mais, ou sem como saber o prazo marcado, nada muda.
 */
export const PRAZO_CURTO_INSOLVENCIA = {
  areas: ANTECIPACAO_INSOLVENCIA.areas,
  /** Dias úteis do Enviar ao Protocolar no fluxo do VIOS (3. PROTOCOLAR 482) que a regra corrige. */
  protocolarDoVios: 4,
  /** Vale com prazo marcado abaixo deste (o mesmo limite da antecipação). */
  prazoMarcadoLimite: ANTECIPACAO_INSOLVENCIA.prazoMarcadoMinimo,
  /** Dias úteis que o Enviar e o Revisar vêm depois. */
  dias: 2,
  /** Tipos que ficam como o VIOS cria em qualquer prazo (612: MANIFESTAÇÃO - FLUXO D5). */
  tiposQueFicam: [612] as readonly number[],
} as const;

function semAcento(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

/** "2. REVISAR" fica com o revisor, "3. PROTOCOLAR" com o responsável e o Samuel, o resto com o responsável. */
export function papelNoFluxo(nome: string): PapelNoFluxo {
  const n = semAcento(nome);
  if (/^\d+(\.\d+)*\.?\s*-?\s*REVISAR\b/.test(n)) return "revisor";
  if (/^\d+(\.\d+)*\.?\s*-?\s*PROTOCOLAR\b/.test(n)) return "protocolar";
  return "responsavel";
}

/** "2 dias" → 2; sem prazo → null. */
export function diasDoPrazo(prazo: string | null | undefined): number | null {
  const achado = /(\d+)\s*dias?\b/i.exec(prazo ?? "");
  return achado ? Number(achado[1]) : null;
}

/** O VIOS encadeia poucos níveis (Recurso › Embargos › Revisar); o limite só protege de ciclo na árvore. */
const NIVEIS_DO_FLUXO = 4;

/**
 * A árvore como vale para uma pasta: o VIOS só cria os tipos disponíveis para a área dela ("disponível para as áreas"
 * na árvore de tarefas). O RECURSO ESPECIAL tem dois INFORMAR CLIENTE + INTERESSE RECURSAL + GUIA, o 414 e o 426; a
 * pasta Cível só recebe o 414. `tiposDaArea` são os ids da lista de tarefas da área no catálogo; sem ela, fica a árvore inteira.
 *
 * `area` (nome da área do catálogo): na Insolvência e na Cível | Insolvência, marca os tipos com prazo de 10 dias ou
 * mais no VIOS para a antecipação do Enviar e do Revisar (`ANTECIPACAO_INSOLVENCIA`) e os outros, menos a MANIFESTAÇÃO -
 * FLUXO D5, para o prazo curto (`PRAZO_CURTO_INSOLVENCIA`). `montarFluxo` confere em qual fluxo cada uma vale.
 */
export function arvoreDaArea(
  arvore: Map<number, TipoNaArvore>,
  tiposDaArea: (string | number)[] | null,
  area: string | null = null
): Map<number, TipoNaArvore> {
  if (!tiposDaArea?.length) return arvore;
  const naArea = new Set(tiposDaArea.map(Number));
  const antecipa = (ANTECIPACAO_INSOLVENCIA.areas as readonly string[]).includes(semAcento(area ?? ""));
  return new Map(
    [...arvore].map(([id, tipo]) => [
      id,
      {
        ...tipo,
        criacao: tipo.criacao.filter((filho) => naArea.has(filho)),
        conclusao: tipo.conclusao.filter((filho) => naArea.has(filho)),
        ...(antecipa && prazoDoTipo(tipo) >= ANTECIPACAO_INSOLVENCIA.prazoMinimo ? { antecipaEnviar: ANTECIPACAO_INSOLVENCIA.dias } : {}),
        ...(antecipa && !PRAZO_CURTO_INSOLVENCIA.tiposQueFicam.includes(id) ? { adiaEnviar: PRAZO_CURTO_INSOLVENCIA.dias } : {}),
      },
    ])
  );
}

/** Dias da aba Prazos do tipo no VIOS ("12 dias" → 12); 0 sem prazo ou com prazo negativo. */
function prazoDoTipo(tipo: TipoNaArvore): number {
  if (tipo.regraPrazo) return tipo.regraPrazo.negativo ? 0 : tipo.regraPrazo.dias;
  return diasDoPrazo(tipo.prazo) ?? 0;
}

/** Fluxo de um tipo de tarefa (id do VIOS); null se o VIOS não cria nada junto nem depois. */
export function montarFluxo(id: string, arvore: Map<number, TipoNaArvore>): FluxoDaTarefa | null {
  const tipo = arvore.get(Number(id));
  if (!tipo) return null;
  const nomeDe = (filho: number) => arvore.get(filho)?.nome ?? `Tipo ${filho}`;
  const filhasDe = (pai: TipoNaArvore, nivel: number, acima: Set<number>): TarefaDoFluxo[] =>
    pai.criacao.map((filho): TarefaDoFluxo => {
      const dados = arvore.get(filho);
      const nome = nomeDe(filho);
      const base = pai.baseDasFilhas?.get(filho) ?? null;
      return {
        id: String(filho),
        nome,
        prazo: dados?.prazo ?? null,
        papel: papelNoFluxo(nome),
        tambemCria: (dados?.criacao ?? []).map(nomeDe),
        aoConcluir: (dados?.conclusao ?? []).map(nomeDe),
        regra: dados?.regraPrazo && base ? { ...dados.regraPrazo, base } : null,
        responsabilidade: dados?.responsabilidade ?? null,
        classe: dados?.classe ?? null,
        filhas:
          dados && nivel < NIVEIS_DO_FLUXO && !acima.has(filho) ? filhasDe(dados, nivel + 1, new Set([...acima, filho])) : [],
      };
    });
  const criacao = filhasDe(tipo, 1, new Set([Number(id)]));
  const conclusao = tipo.conclusao.map((filho) => ({ id: String(filho), nome: nomeDe(filho), prazo: arvore.get(filho)?.prazo ?? null }));
  if (!criacao.length && !conclusao.length) return null;
  // Regra da insolvência: só no fluxo comum (Protocolar 2 dias úteis depois do Enviar). O tipo que já tem o
  // Protocolar 4 dias depois (D-5, como os próprios da insolvência e o AGRAVO DE INSTRUMENTO) fica como o VIOS cria.
  const doVios = cadeiaDoVios({ criacao });
  const antecipa = tipo.antecipaEnviar && doVios?.protocolar === CADEIA_PADRAO.protocolar ? tipo.antecipaEnviar : 0;
  // Prazo curto na insolvência: só no fluxo com o Protocolar 4 dias depois do Enviar (o prazo marcado decide em
  // `fluxoDoPrazo`, fluxo-previsto.ts).
  const adia = tipo.adiaEnviar && doVios?.protocolar === PRAZO_CURTO_INSOLVENCIA.protocolarDoVios ? tipo.adiaEnviar : 0;
  return { criacao, conclusao, ...(antecipa ? { antecipaEnviar: antecipa } : {}), ...(adia ? { adiaEnviar: adia } : {}) };
}

/**
 * Tarefa de Prazo sem prazo próprio no VIOS: ela não cria 3. PROTOCOLAR, mas cria tarefas que têm o seu (a SENTENÇA
 * cria os Embargos e o Recurso Ordinário, cada um com Revisar e Protocolar). Essas contam da data dela: não há fatal a pedir.
 */
export function semPrazoProprio(fluxo: FluxoDaTarefa | null | undefined): boolean {
  if (!fluxo || cadeiaDoFluxo(fluxo)) return false;
  return fluxo.criacao.some((tarefa) => tarefa.filhas.some((filha) => filha.papel === "protocolar"));
}

/**
 * Tarefa de Prazo que o VIOS cria sozinha, sem 2. REVISAR nem 3. PROTOCOLAR (INDICAR ROL DE TESTEMUNHAS, INICIAR
 * CUMPRIMENTO DE SENTENÇA): no VIOS fica só ela, e ninguém revisa nem protocola até a fatal (pedido de 02/12/2026,
 * 1000332-10). `conhecido`: o tipo está na árvore lida (sem ela, não dá para afirmar). A SENTENÇA, sem prazo próprio,
 * não entra.
 */
export function prazoSoComATarefa(fluxo: FluxoDaTarefa | null | undefined, conhecido: boolean): boolean {
  return conhecido && !cadeiaDoFluxo(fluxo) && !semPrazoProprio(fluxo);
}

/** Cadeia como o VIOS cria, a partir do Enviar: null quando o VIOS não cria 3. PROTOCOLAR para a tarefa. */
export function cadeiaDoVios(fluxo: Pick<FluxoDaTarefa, "criacao"> | null | undefined): CadeiaDoPrazo | null {
  const protocolar = fluxo?.criacao.find((tarefa) => tarefa.papel === "protocolar");
  if (!protocolar) return null;
  const revisar = fluxo?.criacao.find((tarefa) => tarefa.papel === "revisor");
  return {
    protocolar: diasDoPrazo(protocolar.prazo) ?? CADEIA_PADRAO.protocolar,
    revisar: revisar ? diasDoPrazo(revisar.prazo) ?? CADEIA_PADRAO.revisar : null,
  };
}

/**
 * Cadeia do Prazo pelo fluxo, para tirar as datas da fatal (`datasDoPrazo`): null quando o VIOS não cria 3. PROTOCOLAR.
 * Com a regra da insolvência (`antecipaEnviar`), o Enviar vem N dias úteis antes e o Protocolar fica onde estava:
 * N dias a mais do Enviar até ele. O Revisar continua 1 dia depois do Enviar (também N dias antes). No prazo curto
 * (`adiaEnviar`), o contrário: o Enviar vem N dias depois e fica N dias a menos até o Protocolar.
 */
export function cadeiaDoFluxo(fluxo: FluxoDaTarefa | null | undefined): CadeiaDoPrazo | null {
  const doVios = cadeiaDoVios(fluxo);
  if (!doVios) return doVios;
  const antecipa = fluxo?.antecipaEnviar ?? 0;
  if (antecipa > 0) return { ...doVios, protocolar: doVios.protocolar + antecipa, antecipada: antecipa };
  const adia = fluxo?.adiaEnviar ?? 0;
  if (adia > 0 && doVios.protocolar - adia >= 1) return { ...doVios, protocolar: doVios.protocolar - adia, adiada: adia };
  return doVios;
}
