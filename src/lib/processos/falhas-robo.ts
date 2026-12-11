/**
 * O agente das falhas do robô de autos, a parte sem IA: reconhece a causa de cada pedido que terminou em erro pelo
 * texto que o robô deixou, diz o que fazer agora e o que mudar no robô para não acontecer de novo. O que o catálogo
 * não reconhece fica como "causa desconhecida" e vai para a análise da IA.
 */

/** Quem resolve: tentar de novo pelo ORQESTRAI, a equipe (anexar PDF, conferir o número) ou uma mudança no robô. */
export type AcaoDaFalha = "tentar_de_novo" | "equipe" | "robo";

export interface CausaDaFalha {
  chave: string;
  titulo: string;
  /** O que aconteceu, em linguagem da equipe. */
  explicacao: string;
  /** O que fazer agora com esses processos. */
  resolucao: string;
  /** O que mudar no robô (ou no ORQESTRAI) para não acontecer de novo; null quando não é falha do robô. */
  melhoria: string | null;
  acao: AcaoDaFalha;
  /** Falha passageira: tentar de novo tende a resolver. */
  passageira: boolean;
}

interface Regra extends CausaDaFalha {
  padrao: RegExp;
}

const REGRAS: Regra[] = [
  {
    // Antes da pasta digital: o e-SAJ embrulha o travamento em "O download dos autos não terminou… Target crashed".
    chave: "navegador_travou",
    padrao: /\b(Page|Target) crashed\b|navegador do robô travou/i,
    titulo: "A página do robô travou",
    explicacao:
      "A aba do navegador do robô caiu no meio do pedido, quase sempre por falta de memória ao abrir autos muito grandes (pasta digital de milhares de peças). Não tem a ver com o processo. Até 11/12/2026, os pedidos seguintes do e-SAJ também falhavam, com a página já morta; agora o robô abre outro navegador e repete o pedido uma vez.",
    resolucao: "Tentar de novo. Se travar outra vez no mesmo processo, os autos são grandes demais para o PDF único: anexar à mão as peças que interessam.",
    melhoria: "Robô: mais memória para o serviço dos autos (ou o e-SAJ num serviço separado do Jus.br) e o PDF das pastas gigantes pedido em partes.",
    acao: "tentar_de_novo",
    passageira: true,
  },
  {
    chave: "arquivo_grande",
    padrao: /greater than 2 ?GiB|File size \(\d+\) is greater/i,
    titulo: "PDF maior que 2 GB",
    explicacao: "O tribunal entregou os autos inteiros num PDF de mais de 2 GB, e o robô não consegue ler um arquivo desse tamanho de uma vez para enviar.",
    resolucao: "Pedir de novo só as peças mais recentes (o robô já baixa por seleção nas falências grandes) ou anexar à mão as peças que interessam.",
    melhoria: "Robô: enviar o PDF em partes (streaming) em vez de ler o arquivo inteiro na memória, e usar a seleção de peças também em processos comuns com muitos documentos.",
    acao: "robo",
    passageira: false,
  },
  {
    chave: "pasta_digital_demorou",
    padrao: /download dos autos não terminou na pasta digital/i,
    titulo: "A pasta digital demorou a responder",
    explicacao:
      "O robô esperou um passo da pasta digital do e-SAJ (marcar os documentos ou abrir o pedido do PDF) e a tela não reagiu: 30 segundos na pasta comum e, desde 11/12/2026, até 2 minutos (com uma segunda espera) na pasta de 300 documentos ou mais. Acontece em processos antigos e grandes, ou com o e-SAJ lento.",
    resolucao: "Tentar de novo fora do horário de pico. Se falhar outra vez, o processo é grande demais para o PDF único: pedir só as peças novas ou anexar à mão.",
    melhoria: "Robô: pedir o PDF das pastas gigantes em partes (blocos de peças), em vez de um arquivo único.",
    acao: "tentar_de_novo",
    passageira: true,
  },
  {
    chave: "navegador_fechou",
    padrao: /Target page, context or browser has been closed|browser has been closed|Browser closed|Navegador fechado/i,
    titulo: "O navegador do robô fechou no meio",
    explicacao: "O navegador do robô caiu ou foi reiniciado enquanto o pedido rodava (atualização do robô, falta de memória ou outro pedido derrubou a sessão). Não tem a ver com o processo.",
    resolucao: "Tentar de novo: costuma baixar na próxima vez.",
    melhoria: "Feito em 11/12/2026: o robô reabre o navegador e repete o pedido uma vez antes de marcar erro.",
    acao: "tentar_de_novo",
    passageira: true,
  },
  {
    chave: "jusbr_fora_do_ar",
    padrao: /Jus\.br não entregou \d+ documentos seguidos|integração do tribunal parece fora do ar/i,
    titulo: "Jus.br sem os documentos do tribunal",
    explicacao: "O processo aparece no Jus.br, mas o tribunal não entregou os documentos (a integração do tribunal com o Jus.br estava fora do ar ou lenta).",
    resolucao: "Tentar de novo mais tarde. Se repetir no mesmo tribunal, buscar direto no sistema do tribunal.",
    melhoria: "Robô: quando o Jus.br falha por tribunal, ir direto ao sistema do tribunal (PJe, eproc) em vez de esperar a próxima tentativa.",
    acao: "tentar_de_novo",
    passageira: true,
  },
  {
    chave: "jusbr_negou_acesso",
    padrao: /Jus\.br negou o acesso/i,
    titulo: "Jus.br negou o acesso",
    explicacao: "O Jus.br recusou a consulta: processo em segredo de justiça (comum na Justiça do Trabalho) ou o limite de consultas seguidas do Jus.br foi atingido.",
    resolucao: "Tentar de novo mais tarde (se foi o limite de consultas). Se repetir, é sigiloso: buscar no PJe do tribunal com o certificado do advogado habilitado, ou anexar à mão.",
    melhoria: "Robô: espaçar as consultas ao Jus.br quando ele começa a negar, e ir ao PJe do tribunal com o certificado nos sigilosos.",
    acao: "tentar_de_novo",
    passageira: true,
  },
  {
    chave: "jusbr_sem_documentos",
    padrao: /Jus\.br não trouxe documentos|nenhum documento do Jus\.br pôde ser baixado/i,
    titulo: "Jus.br sem documentos para baixar",
    explicacao: "O processo está no Jus.br, mas nenhum documento veio (integração do tribunal incompleta ou fora do ar na hora).",
    resolucao: "Tentar de novo mais tarde; se repetir, buscar direto no sistema do tribunal ou anexar à mão.",
    melhoria: "Robô: com o Jus.br sem documentos, ir direto ao sistema do tribunal (e-SAJ, eproc, PJe).",
    acao: "tentar_de_novo",
    passageira: true,
  },
  {
    chave: "eproc_sem_acesso",
    padrao: /Nenhum documento do processo veio como PDF do eproc|não tem documentos na tabela de eventos do eproc/i,
    titulo: "eproc sem acesso aos documentos",
    explicacao: "O eproc mostrou o processo, mas não liberou os documentos em PDF: o advogado do certificado não está habilitado nos autos (processo que chegou de outro escritório) ou os documentos são restritos.",
    resolucao: "Habilitar o advogado no processo (petição de juntada de procuração) e pedir de novo; enquanto isso, anexar o PDF à mão.",
    melhoria: "ORQESTRAI: marcar esses processos como 'falta habilitação' na entrada do cliente, para a equipe peticionar a juntada da procuração.",
    acao: "equipe",
    passageira: false,
  },
  {
    chave: "esaj_tela_desconhecida",
    padrao: /Não reconheci a página de consulta do e-SAJ/i,
    titulo: "e-SAJ mostrou uma tela inesperada",
    explicacao: "A consulta do e-SAJ abriu uma página que o robô não conhece (mudança no site, aviso, ou mais de um processo com o mesmo número).",
    resolucao: "Tentar de novo; se repetir, ver a captura de diagnóstico do robô.",
    melhoria: "Robô: reconhecer a nova tela do e-SAJ a partir da captura de diagnóstico guardada.",
    acao: "robo",
    passageira: false,
  },
  {
    chave: "jusbr_sem_tribunal",
    padrao: /não foi encontrado no Jus\.br/i,
    titulo: "Tribunal fora do Jus.br",
    explicacao: "O Jus.br não tem o processo: o tribunal ou o sistema dele ainda não está integrado (ex.: Projudi do TJPR, PJe de alguns TJs), ou o processo é sigiloso.",
    resolucao: "Anexar o PDF à mão na ficha, ou pedir de novo quando houver robô para o sistema desse tribunal.",
    melhoria: "Robô: conector direto para o sistema desse tribunal (o mais frequente na lista), sem passar pelo Jus.br.",
    acao: "robo",
    passageira: false,
  },
  {
    chave: "eproc_nao_encontrado",
    padrao: /eproc do \w+ não mostrou o processo/i,
    titulo: "Processo fora do eproc",
    explicacao: "O eproc do tribunal não tem o processo: é de um sistema antigo que ainda não migrou (no TJRJ, o DCP/PJe), ou o número está errado.",
    resolucao: "Conferir o número e o sistema na capa; se for do sistema antigo, anexar o PDF à mão.",
    melhoria: "Robô: quando o eproc não acha, tentar o sistema antigo do mesmo tribunal antes de dar erro.",
    acao: "equipe",
    passageira: false,
  },
  {
    chave: "esaj_nao_mostrou",
    padrao: /e-SAJ do \w+ não mostrou o processo|Não existem informações disponíveis para os parâmetros/i,
    titulo: "e-SAJ não achou o processo",
    explicacao: "A consulta do e-SAJ não trouxe o processo: número de outro sistema (eproc), segredo de justiça sem acesso do advogado, ou mais de um processo com o mesmo número.",
    resolucao: "Conferir o número e o sistema; em segredo de justiça, anexar o PDF à mão.",
    melhoria: null,
    acao: "equipe",
    passageira: false,
  },
  {
    chave: "sem_pasta_digital",
    padrao: /não tem pasta digital/i,
    titulo: "Sem pasta digital",
    explicacao: "O processo não tem autos digitais no tribunal (processo físico ou ainda sem peças disponíveis).",
    resolucao: "Pedir cópia no cartório ou anexar à mão o que o cliente mandou.",
    melhoria: null,
    acao: "equipe",
    passageira: false,
  },
  {
    chave: "login",
    padrao: /certificado|senha|login|autentica|token|segundo fator|2FA/i,
    titulo: "Acesso do robô recusado",
    explicacao: "O tribunal recusou o acesso do robô (certificado, senha ou segundo fator).",
    resolucao: "Conferir o certificado e o segundo fator no painel do robô e tentar de novo.",
    melhoria: "Robô: avisar no painel quando o certificado ou o segundo fator vencem, antes de os pedidos falharem.",
    acao: "equipe",
    passageira: false,
  },
  {
    chave: "captcha",
    padrao: /captcha/i,
    titulo: "O tribunal pediu CAPTCHA",
    explicacao: "O tribunal mostrou um CAPTCHA, que o robô não resolve.",
    resolucao: "Tentar de novo mais tarde (o CAPTCHA costuma aparecer depois de muitas consultas seguidas) ou anexar à mão.",
    melhoria: "Robô: espaçar as consultas a esse tribunal.",
    acao: "tentar_de_novo",
    passageira: true,
  },
  {
    chave: "tempo_esgotado",
    padrao: /Timeout \d+ms exceeded|timed? ?out|ETIMEDOUT|ECONNRESET|socket hang up|net::ERR_/i,
    titulo: "O tribunal não respondeu a tempo",
    explicacao: "O site do tribunal demorou demais ou a conexão caiu durante o pedido.",
    resolucao: "Tentar de novo.",
    melhoria: "Robô: repetir sozinho uma vez as falhas de rede antes de marcar erro.",
    acao: "tentar_de_novo",
    passageira: true,
  },
];

export const CAUSA_DESCONHECIDA: CausaDaFalha = {
  chave: "desconhecida",
  titulo: "Causa ainda não reconhecida",
  explicacao: "O robô deixou um erro que o catálogo ainda não conhece.",
  resolucao: "Pedir a análise do agente, ou ver o erro completo e tentar de novo.",
  melhoria: null,
  acao: "tentar_de_novo",
  passageira: false,
};

/**
 * O Jus.br falhou no mesmo processo em dias diferentes: não é queda passageira (11/12/2026: cinco processos do TJMG
 * com o Jus.br respondendo 503 a cada documento em 08 e 11/12). Tentar de novo não resolve; a equipe anexa os autos.
 */
const CAUSA_JUSBR_RECUSA_O_TRIBUNAL: CausaDaFalha = {
  chave: "jusbr_recusa_o_tribunal",
  titulo: "Jus.br recusa os documentos deste processo",
  explicacao:
    "O mesmo processo falhou em dias diferentes com o Jus.br recusando os documentos (erro 503 a cada peça). Não é queda passageira: a integração do tribunal com o Jus.br não entrega esses autos, e o robô não tem outro caminho para esse tribunal.",
  resolucao: "Parar de tentar de novo: baixar o PDF dos autos no sistema do tribunal e anexar à mão na ficha.",
  melhoria: "Robô: conector do sistema do tribunal (ex.: PJe do TJMG) como segundo caminho quando o Jus.br recusa os documentos.",
  acao: "equipe",
  passageira: false,
};

/** Causas passageiras que, repetidas no mesmo processo em outro dia, viram uma causa que tentar de novo não resolve. */
const REPETIDA_EM_OUTRO_DIA: Record<string, CausaDaFalha> = { jusbr_fora_do_ar: CAUSA_JUSBR_RECUSA_O_TRIBUNAL };

/** A causa de uma falha do robô pelo texto do erro. */
export function causaDaFalha(erro: string | null | undefined): CausaDaFalha {
  const texto = String(erro ?? "");
  const regra = REGRAS.find((item) => item.padrao.test(texto));
  if (!regra) return CAUSA_DESCONHECIDA;
  return { chave: regra.chave, titulo: regra.titulo, explicacao: regra.explicacao, resolucao: regra.resolucao, melhoria: regra.melhoria, acao: regra.acao, passageira: regra.passageira };
}

/** O erro sem o caminho do arquivo de diagnóstico do robô e sem o número do processo (para agrupar e para a IA). */
export function erroResumido(erro: string | null | undefined): string {
  return String(erro ?? "Erro sem descrição")
    .replace(/\s*Diagnóstico guardado em \S+\.?/g, "")
    .replace(/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g, "[processo]")
    .replace(/\[\d{20}\]/g, "[processo]")
    .trim();
}

export interface PedidoComFalha {
  processoId: string;
  cnj: string;
  tribunal: string;
  sistema: string;
  erro: string | null;
  em: string;
  tentativas: number;
}

export interface FalhaDoProcesso extends PedidoComFalha {
  /** Pedidos anteriores do mesmo processo que também falharam, do mais recente ao mais antigo. */
  anteriores: { erro: string; em: string; causa: string }[];
}

export interface GrupoDeFalhas {
  causa: CausaDaFalha;
  processos: FalhaDoProcesso[];
  tribunais: { tribunal: string; quantidade: number }[];
  /** Processos em que a mesma causa já se repetiu (tentar de novo não resolveu). */
  repetidas: number;
}

/**
 * Agrupa pela causa os processos cujo pedido mais recente falhou (pedidos de qualquer status, em qualquer ordem):
 * processo que depois baixou não entra. Os grupos vêm do maior para o menor.
 */
export function agruparFalhas(pedidos: (PedidoComFalha & { status: string })[]): GrupoDeFalhas[] {
  const porProcesso = new Map<string, (PedidoComFalha & { status: string })[]>();
  for (const pedido of pedidos) {
    const lista = porProcesso.get(pedido.processoId) ?? [];
    lista.push(pedido);
    porProcesso.set(pedido.processoId, lista);
  }
  const grupos = new Map<string, GrupoDeFalhas>();
  for (const lista of porProcesso.values()) {
    lista.sort((a, b) => b.em.localeCompare(a.em));
    const [ultimo, ...antes] = lista;
    if (ultimo.status !== "erro") continue;
    const anteriores = antes.filter((pedido) => pedido.status === "erro").map((pedido) => ({ erro: erroResumido(pedido.erro), em: pedido.em, causa: causaDaFalha(pedido.erro).chave }));
    const doErro = causaDaFalha(ultimo.erro);
    const repetidaEmOutroDia = anteriores.some((anterior) => anterior.causa === doErro.chave && anterior.em.slice(0, 10) !== ultimo.em.slice(0, 10));
    const causa = (repetidaEmOutroDia && REPETIDA_EM_OUTRO_DIA[doErro.chave]) || doErro;
    const grupo = grupos.get(causa.chave) ?? { causa, processos: [], tribunais: [], repetidas: 0 };
    grupo.processos.push({ processoId: ultimo.processoId, cnj: ultimo.cnj, tribunal: ultimo.tribunal, sistema: ultimo.sistema, erro: ultimo.erro, em: ultimo.em, tentativas: ultimo.tentativas, anteriores });
    if (anteriores.some((anterior) => anterior.causa === doErro.chave)) grupo.repetidas += 1;
    grupos.set(causa.chave, grupo);
  }
  for (const grupo of grupos.values()) {
    const contagem = new Map<string, number>();
    for (const processo of grupo.processos) contagem.set(processo.tribunal, (contagem.get(processo.tribunal) ?? 0) + 1);
    grupo.tribunais = [...contagem].map(([tribunal, quantidade]) => ({ tribunal, quantidade })).sort((a, b) => b.quantidade - a.quantidade);
    grupo.processos.sort((a, b) => b.em.localeCompare(a.em));
  }
  return [...grupos.values()].sort((a, b) => b.processos.length - a.processos.length || a.causa.titulo.localeCompare(b.causa.titulo));
}
