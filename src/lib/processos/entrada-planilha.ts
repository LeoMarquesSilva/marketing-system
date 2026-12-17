import { perfilDaArea, ROTULO_DO_PERFIL, type PerfilArea } from "./areas";
import { campoPorChave, formatarValor, type Valores } from "./campos";
import { celulasDoProcesso, colunasDoPerfil, type ColunaPlanilha, type ProcessoDaPlanilha, type ValorDaCelula } from "./planilha";
import { ROTULO_ORIGEM_DIAS, ROTULO_SITUACAO_PRAZO } from "./prazos";
import { SITUACOES_PEDIDO } from "./rec-credito";
import { acaoDaClasse } from "./entrada";
import type { ItemDaEntrada } from "./entrada-server";
import type { PrazoDoProcesso } from "./prazos-server";

/**
 * As linhas do Excel da entrada de cliente: as 19 colunas do modelo de saneamento de entrada (comuns a todas as áreas),
 * as da conferência da entrada e, depois, as colunas do perfil da área (as mesmas da exportação de Processos). Sem
 * servidor, para dar para testar.
 */

export interface LinhaDaEntrada {
  item: Pick<
    ItemDaEntrada,
    "linha" | "cnj" | "numeroOriginal" | "cnjCorrigido" | "cor" | "area" | "areaOrigem" | "areaMotivo" | "areaConfirmadaEm" | "polo" | "classe" | "situacao" | "pendencia" | "envio" | "dadosOriginais" | "repetidaDe" | "problema"
  > & { assuntos?: string[]; pastaVios?: ItemDaEntrada["pastaVios"] };
  /** O que a leitura achou e ninguém aprovou ainda, por campo (sai "a conferir" na aba Saneamento). */
  sugeridos?: Record<string, string>;
  /** Pedidos de execução já gravados (SISBAJUD, penhora…). */
  pedidos?: { tipo: string; situacao: string; pedidoEm: string | null; resultado: string | null; valorObtido: number | null }[];
  /** O cliente da entrada, quando foi informado. */
  clienteDaEntrada?: string | null;
  processo: ProcessoDaPlanilha | null;
  prazos: Pick<
    PrazoDoProcesso,
    | "etiqueta"
    | "ato"
    | "tarefaNome"
    | "dataIntimacao"
    | "formaIntimacao"
    | "dias"
    | "contagem"
    | "origemDias"
    | "fundamento"
    | "dataFatal"
    | "dataEnviar"
    | "dataRevisar"
    | "dataProtocolar"
    | "situacao"
    | "pagina"
    | "trecho"
    | "motivo"
    | "semManifestacao"
    | "calculo"
    | "responsavel"
    | "revisor"
    | "envio"
    | "origem"
    | "confianca"
  >[];
}

const novo = (chave: string, rotulo: string, formato?: ColunaPlanilha["formato"]): ColunaPlanilha => ({ chave, rotulo, origem: "novo", ...(formato ? { formato } : {}) });
const vios = (chave: string, rotulo: string, formato?: ColunaPlanilha["formato"]): ColunaPlanilha => ({ chave, rotulo, origem: "vios", ...(formato ? { formato } : {}) });

/** As 19 colunas do modelo de saneamento de entrada, na ordem dele. */
export const COLUNAS_DO_MODELO: ColunaPlanilha[] = [
  vios("ci", "Pasta"),
  vios("cnj", "Processo"),
  vios("cliente", "Cliente"),
  novo("contrario_principal", "Contrário principal"),
  vios("acao", "Ação"),
  vios("uf", "UF"),
  vios("cidade", "Comarca/Foro"),
  vios("orgao_julgador", "Vara"),
  vios("valor_acao", "Valor da causa", "moeda"),
  vios("objeto", "Objeto da ação"),
  novo("_bloqueio", "Pedido de bloqueio / penhora"),
  novo("bens_penhorados", "Bens penhorados"),
  novo("defesas_adotadas", "Defesas adotadas"),
  novo("_ultima_movimentacao", "Última movimentação"),
  novo("renuncia_comunicada", "Renúncia comunicada?"),
  novo("renuncia_data", "Data da comunicação da renúncia"),
  novo("_prazo_em_curso", "Prazo em curso para o cliente?"),
  novo("_prazo_ato", "Prazo em curso – ato / providência"),
  novo("_prazo_fatal", "Prazo em curso – data final"),
];

/** O que a conferência da entrada acrescenta ao modelo. */
export const COLUNAS_DA_CONFERENCIA: ColunaPlanilha[] = [
  novo("_area", "Área"),
  novo("_area_situacao", "Área: confirmada?"),
  novo("_area_motivo", "Por que essa área"),
  novo("_polo", "Polo do cliente"),
  novo("_classe", "Classe (DataJud)"),
  novo("_prazo_fluxo", "Prazo – Enviar / Revisar / Protocolar"),
  novo("_prazo_situacao", "Prazo – situação"),
  novo("_prazo_referencia", "Prazo – de onde veio"),
  novo("_linha", "Linha na lista do cliente"),
  novo("_cor", "Cor na lista do cliente"),
  novo("_situacao", "Situação da conferência"),
  novo("_pendencia", "Pendência"),
  novo("_envio", "Robô de agendamento"),
];

function dataBr(iso: string | null | undefined): string {
  if (!iso) return "";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

/** Colunas da aba de uma área: o modelo, a conferência e o perfil (sem repetir). */
export function colunasDaAbaDaEntrada(perfil: PerfilArea): ColunaPlanilha[] {
  const usadas = new Set([...COLUNAS_DO_MODELO, ...COLUNAS_DA_CONFERENCIA].map((coluna) => coluna.chave));
  return [...COLUNAS_DO_MODELO, ...COLUNAS_DA_CONFERENCIA, ...colunasDoPerfil(perfil).filter((coluna) => !usadas.has(coluna.chave))];
}

/**
 * Os prazos que contam como "em curso": sugeridos ou aceitos, pela fatal mais próxima. A Providência e o Compromisso não
 * têm fatal nem conta de dias: ficam no painel e vão ao robô, mas não entram nas colunas de prazo do Excel.
 */
export function prazosEmCurso(prazos: LinhaDaEntrada["prazos"]): LinhaDaEntrada["prazos"] {
  return prazos.filter((prazo) => prazo.etiqueta === "PRAZO" && (prazo.situacao === "sugerido" || prazo.situacao === "aceito")).sort((a, b) => String(a.dataFatal ?? "9").localeCompare(String(b.dataFatal ?? "9")));
}

const ROTULO_SITUACAO_LINHA: Record<string, string> = { a_conferir: "A conferir", conferido: "Conferido", pendencia: "Pendência" };

function textoDoEnvio(envio: Record<string, unknown> | null): string {
  if (!envio) return "";
  const situacao = String(envio.situacao ?? "");
  const rotulo = { fila: "Na fila do robô", feito: "Feito", erro: "Erro", pendente: "Não foi ao robô" }[situacao] ?? situacao;
  return [rotulo, envio.pastaCi ? `CI ${envio.pastaCi}` : null, envio.erro ? String(envio.erro) : null].filter(Boolean).join(" · ");
}

/**
 * Os valores do processo com as sugestões da IA ainda não decididas nos campos vazios: o Excel da entrada é o
 * pré-cadastro da pasta e mostra tudo o que se sabe, aprovado ou não.
 */
export function valoresComSugestoes(valores: Valores, sugeridos: Record<string, string> | undefined): Valores {
  if (!sugeridos) return valores;
  const juntos: Valores = { ...valores };
  for (const [chave, valor] of Object.entries(sugeridos)) {
    const atual = juntos[chave];
    if (atual === null || atual === undefined || atual === "" || (Array.isArray(atual) && !atual.length)) juntos[chave] = valor;
  }
  return juntos;
}

export function celulasDaEntrada(colunas: ColunaPlanilha[], linha: LinhaDaEntrada): ValorDaCelula[] {
  const valores: Valores = valoresComSugestoes(linha.processo?.valores ?? {}, linha.sugeridos);
  const emCurso = prazosEmCurso(linha.prazos);
  const varios = (montar: (prazo: LinhaDaEntrada["prazos"][number]) => string) => emCurso.map(montar).filter(Boolean).join("\n");
  const original = linha.item.dadosOriginais ?? {};
  const especiais: Record<string, () => ValorDaCelula> = {
    cnj: () => linha.item.cnj ?? linha.item.numeroOriginal ?? "",
    contrario_principal: () => {
      const lido = valores.contrario_principal;
      if (typeof lido === "string" && lido) return lido;
      // Sem a leitura: a outra parte da lista do cliente.
      const outro = linha.item.polo === "ativo" ? original.reu : linha.item.polo === "passivo" ? original.autor : null;
      return typeof outro === "string" ? outro : "";
    },
    acao: () => (typeof valores.acao === "string" && valores.acao) || acaoDaClasse(linha.item.classe) || "",
    valor_acao: () => {
      const valor = valores.valor_acao ?? original.valor_causa;
      return typeof valor === "number" ? valor : valor ? Number(valor) || String(valor) : "";
    },
    _bloqueio: () => [formatarValor(campoPorChave("pedido_bloqueio"), valores.pedido_bloqueio), valores.pedido_bloqueio_detalhe].filter(Boolean).join(" — "),
    _ultima_movimentacao: () => {
      const data = valores.ultima_movimentacao_data ?? valores.ultimo_andamento_data;
      const texto = valores.ultima_movimentacao ?? valores.ultimo_andamento_texto;
      return [data ? dataBr(String(data)) : null, texto].filter(Boolean).join(" — ");
    },
    _prazo_em_curso: () => (emCurso.length ? "Sim" : linha.processo ? "Não" : ""),
    _prazo_ato: () => varios((prazo) => `${prazo.ato}${prazo.tarefaNome ? ` [${prazo.tarefaNome}]` : ""}`),
    _prazo_fatal: () => varios((prazo) => dataBr(prazo.dataFatal)),
    _area: () => linha.item.area ?? "",
    _area_situacao: () => (linha.item.areaConfirmadaEm ? "Confirmada" : linha.item.area ? "Sugerida" : ""),
    _area_motivo: () => linha.item.areaMotivo ?? "",
    _polo: () => (linha.item.polo === "ativo" ? "Ativo" : linha.item.polo === "passivo" ? "Passivo" : ""),
    _classe: () => linha.item.classe ?? "",
    _prazo_fluxo: () => varios((prazo) => [prazo.dataEnviar && `Enviar ${dataBr(prazo.dataEnviar)}`, prazo.dataRevisar && `Revisar ${dataBr(prazo.dataRevisar)}`, prazo.dataProtocolar && `Protocolar ${dataBr(prazo.dataProtocolar)}`].filter(Boolean).join(", ")),
    _prazo_situacao: () => varios((prazo) => ROTULO_SITUACAO_PRAZO[prazo.situacao]),
    _prazo_referencia: () => varios((prazo) => [prazo.origem === "ia" ? "IA" : "Equipe", prazo.pagina ? `p. ${prazo.pagina}` : null, prazo.dataIntimacao ? `intimação ${dataBr(prazo.dataIntimacao)}` : null].filter(Boolean).join(", ")),
    _linha: () => linha.item.linha,
    _cor: () => linha.item.cor,
    _situacao: () => ROTULO_SITUACAO_LINHA[linha.item.situacao] ?? linha.item.situacao,
    _pendencia: () => linha.item.pendencia ?? "",
    _envio: () => textoDoEnvio(linha.item.envio),
  };
  // O percentual e o que falta do saneamento contam só o aprovado; o resto mostra também as sugestões.
  const aprovado = linha.processo ? celulasDoProcesso(colunas, linha.processo) : colunas.map(() => "");
  const comSugestoes = linha.processo ? celulasDoProcesso(colunas, { ...linha.processo, valores }) : aprovado;
  const doPerfil = colunas.map((coluna, c) => (coluna.chave === "_percentual" || coluna.chave === "_faltando" ? aprovado[c] : comSugestoes[c]));
  return colunas.map((coluna, c) => {
    const especial = especiais[coluna.chave];
    if (especial) return especial();
    if (["renuncia_comunicada", "renuncia_data", "bens_penhorados", "defesas_adotadas", "objeto", "ci", "cliente", "uf", "cidade", "orgao_julgador"].includes(coluna.chave)) {
      return formatarValor(campoPorChave(coluna.chave), valores[coluna.chave]);
    }
    return doPerfil[c] ?? "";
  });
}

export const COLUNAS_PRAZOS: ColunaPlanilha[] = [
  vios("cnj", "Processo"),
  novo("_area", "Área"),
  novo("ato", "Ato / providência"),
  novo("tarefa", "Tipo de tarefa no VIOS"),
  novo("intimacao", "Intimação"),
  novo("forma", "Como"),
  novo("dias", "Dias"),
  novo("contagem", "Contagem"),
  novo("origem_dias", "De onde vêm os dias"),
  novo("fatal", "Data fatal"),
  novo("enviar", "Enviar"),
  novo("revisar", "Revisar"),
  novo("protocolar", "Protocolar"),
  novo("faixa", "Faixa"),
  novo("situacao", "Situação"),
  novo("referencia", "Página"),
  novo("trecho", "Trecho dos autos"),
  novo("sem_manifestacao", "Por que está em curso"),
  novo("detalhe", "Memória do cálculo"),
  novo("responsavel", "Responsável"),
  novo("revisor", "Revisor"),
  novo("envio", "Robô de agendamento"),
];

const FAIXA: Record<string, string> = { vencido: "Vencido", ate_5_dias: "Em até 5 dias úteis", em_curso: "Em curso" };

/** Uma linha por prazo em curso (sugerido ou aceito), pela fatal. */
export function linhasDePrazos(linhas: LinhaDaEntrada[]): ValorDaCelula[][] {
  return linhas
    .flatMap((linha) => prazosEmCurso(linha.prazos).map((prazo) => ({ linha, prazo })))
    .sort((a, b) => String(a.prazo.dataFatal ?? "9").localeCompare(String(b.prazo.dataFatal ?? "9")))
    .map(({ linha, prazo }) => [
      linha.item.cnj ?? "",
      linha.item.area ?? "",
      prazo.ato,
      prazo.tarefaNome ?? "",
      dataBr(prazo.dataIntimacao),
      prazo.formaIntimacao ?? "",
      prazo.dias ?? "",
      prazo.contagem === "corridos" ? "Corridos" : prazo.contagem === "uteis" ? "Úteis" : "",
      [prazo.origemDias ? ROTULO_ORIGEM_DIAS[prazo.origemDias] : null, prazo.fundamento].filter(Boolean).join(" — "),
      dataBr(prazo.dataFatal),
      dataBr(prazo.dataEnviar),
      dataBr(prazo.dataRevisar),
      dataBr(prazo.dataProtocolar),
      prazo.calculo?.faixa ? FAIXA[prazo.calculo.faixa] ?? "" : "",
      ROTULO_SITUACAO_PRAZO[prazo.situacao],
      prazo.pagina ?? "",
      prazo.trecho ?? "",
      prazo.semManifestacao ?? "",
      (prazo.calculo?.explicacao ?? []).join("\n"),
      prazo.responsavel ?? "",
      prazo.revisor ?? "",
      textoDoEnvio(prazo.envio),
    ]);
}

export const COLUNAS_PENDENCIAS: ColunaPlanilha[] = [novo("linha", "Linha na lista"), vios("cnj", "Número"), novo("problema", "Pendência"), novo("situacao", "Situação")];

export function linhasDePendencias(linhas: LinhaDaEntrada[]): ValorDaCelula[][] {
  return linhas
    .filter((linha) => linha.item.pendencia || linha.item.problema || linha.item.repetidaDe !== null || linha.item.cnjCorrigido)
    .map((linha) => [
      linha.item.linha,
      linha.item.cnj ?? linha.item.numeroOriginal ?? "",
      [
        linha.item.pendencia,
        linha.item.cnjCorrigido ? `Número corrigido pelo dígito verificador (na lista: ${linha.item.numeroOriginal}).` : null,
      ]
        .filter(Boolean)
        .join(" "),
      ROTULO_SITUACAO_LINHA[linha.item.situacao] ?? linha.item.situacao,
    ]);
}

export const COLUNAS_RESUMO: ColunaPlanilha[] = [novo("indicador", "Indicador"), novo("quantidade", "Processos"), novo("valor", "Valor da causa", "moeda")];

/** O resumo: por área (com o valor), polo, prazos por faixa, renúncia e pendências. */
export function linhasDoResumo(linhas: LinhaDaEntrada[]): ValorDaCelula[][] {
  const unicas = linhas.filter((linha) => linha.item.cnj && linha.item.repetidaDe === null);
  const valor = (linha: LinhaDaEntrada) => {
    const bruto = linha.processo?.valores.valor_acao ?? linha.item.dadosOriginais?.valor_causa;
    return typeof bruto === "number" ? bruto : Number(bruto) || 0;
  };
  const somar = (grupo: LinhaDaEntrada[]) => grupo.reduce((total, linha) => total + valor(linha), 0);
  const saida: ValorDaCelula[][] = [["Processos na lista", unicas.length, somar(unicas)]];
  const porArea = new Map<string, LinhaDaEntrada[]>();
  for (const linha of unicas) porArea.set(linha.item.area ?? "Sem área", [...(porArea.get(linha.item.area ?? "Sem área") ?? []), linha]);
  for (const [area, grupo] of [...porArea.entries()].sort((a, b) => b[1].length - a[1].length)) {
    const confirmadas = grupo.filter((linha) => linha.item.areaConfirmadaEm).length;
    saida.push([`Área: ${area} (${confirmadas} confirmada${confirmadas === 1 ? "" : "s"})`, grupo.length, somar(grupo)]);
  }
  const polo = (valor: string | null) => unicas.filter((linha) => linha.item.polo === valor);
  saida.push(["Cliente no polo ativo", polo("ativo").length, somar(polo("ativo"))]);
  saida.push(["Cliente no polo passivo", polo("passivo").length, somar(polo("passivo"))]);
  saida.push(["Polo a conferir", polo(null).length, somar(polo(null))]);
  const comPrazo = unicas.filter((linha) => prazosEmCurso(linha.prazos).length);
  saida.push(["Com prazo em curso", comPrazo.length, ""]);
  for (const faixa of ["vencido", "ate_5_dias", "em_curso"]) {
    const n = comPrazo.filter((linha) => prazosEmCurso(linha.prazos).some((prazo) => prazo.calculo?.faixa === faixa)).length;
    saida.push([`  Prazo ${FAIXA[faixa].toLowerCase()}`, n, ""]);
  }
  saida.push(["Renúncia comunicada", unicas.filter((linha) => linha.processo?.valores.renuncia_comunicada === "sim").length, ""]);
  saida.push(["Pendências", linhas.filter((linha) => linha.item.situacao === "pendencia").length, ""]);
  saida.push(["Conferidos", unicas.filter((linha) => linha.item.situacao === "conferido").length, ""]);
  return saida;
}

/** As áreas da entrada como abas: uma por perfil de saneamento (com o nome da área quando é uma só). */
export function abasDaEntrada(linhas: LinhaDaEntrada[]): { titulo: string; perfil: PerfilArea; linhas: LinhaDaEntrada[] }[] {
  const porArea = new Map<string, LinhaDaEntrada[]>();
  for (const linha of linhas) {
    if (!linha.item.cnj || linha.item.repetidaDe !== null) continue;
    const area = linha.item.area ?? "Sem área";
    porArea.set(area, [...(porArea.get(area) ?? []), linha]);
  }
  return [...porArea.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([area, grupo]) => {
      const perfil = perfilDaArea(area === "Sem área" ? null : area);
      return { titulo: area === "Sem área" ? `Sem área (${ROTULO_DO_PERFIL[perfil]})` : area, perfil, linhas: grupo };
    });
}

// ------------------------------------------------------------------- aba Saneamento (o modelo, uma linha por processo)

const A_CONFERIR = " (a conferir)";

/** As colunas do modelo de saneamento de entrada, com os nomes dele, mais a área e o polo do cliente. */
export const COLUNAS_SANEAMENTO: ColunaPlanilha[] = [
  ...COLUNAS_DO_MODELO.map((coluna) => ({ ...coluna, rotulo: coluna.rotulo.toUpperCase(), origem: "vios" as const })),
  { chave: "_area", rotulo: "ÁREA", origem: "vios" },
  { chave: "_polo", rotulo: "POLO DO CLIENTE", origem: "vios" },
];

const SITUACAO_DO_PEDIDO: Record<string, string> = Object.fromEntries(SITUACOES_PEDIDO.map((item) => [item.valor, item.rotulo]));

function real(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/**
 * Uma linha da aba Saneamento: o que está aprovado no cadastro; sem isso, o que a leitura achou e ninguém aprovou
 * (com "(a conferir)"); sem isso, o que já se sabe por outro caminho (partes, classe, assuntos, pedidos de execução).
 */
export function celulasDoSaneamento(linha: LinhaDaEntrada): ValorDaCelula[] {
  const valores: Valores = linha.processo?.valores ?? {};
  const sugeridos = linha.sugeridos ?? {};
  const original = linha.item.dadosOriginais ?? {};
  const partes = linha.processo?.partes ?? [];
  const polo = linha.item.polo;
  const campo = (chave: string): string => {
    const aprovado = formatarValor(campoPorChave(chave), valores[chave]);
    if (aprovado) return aprovado;
    const sugerido = sugeridos[chave] ? formatarValor(campoPorChave(chave), sugeridos[chave]) : "";
    return sugerido ? `${sugerido}${A_CONFERIR}` : "";
  };
  const nomes = (doPolo: string | null) => (doPolo ? partes.filter((parte) => parte.papel === "parte" && parte.polo === doPolo).map((parte) => parte.nome) : []);
  const daLista = (chave: "autor" | "reu") => (typeof original[chave] === "string" ? (original[chave] as string) : "");
  const contrario = polo === "ativo" ? "passivo" : polo === "passivo" ? "ativo" : null;
  const pedidos = (linha.pedidos ?? []).filter((pedido) => pedido.tipo);
  const emCurso = prazosEmCurso(linha.prazos);
  const aConferir = (prazo: LinhaDaEntrada["prazos"][number]) => (prazo.situacao === "sugerido" ? A_CONFERIR : "");

  const bloqueio = (() => {
    const houve = campo("pedido_bloqueio");
    const detalhe = campo("pedido_bloqueio_detalhe");
    const lista = pedidos.map((pedido) => `${pedido.pedidoEm ? `${dataBr(pedido.pedidoEm)} ` : ""}${pedido.tipo}: ${SITUACAO_DO_PEDIDO[pedido.situacao] ?? pedido.situacao}${pedido.resultado ? ` (${pedido.resultado})` : ""}`);
    if (!houve && !detalhe && !lista.length) return "";
    return [houve || (lista.length ? "Sim" : ""), detalhe, ...lista].filter(Boolean).join("\n");
  })();
  const bens = (() => {
    const lido = campo("bens_penhorados");
    const obtidos = pedidos.filter((pedido) => pedido.valorObtido && pedido.valorObtido > 0).map((pedido) => `${pedido.tipo}: ${real(pedido.valorObtido as number)}`);
    return [lido, ...obtidos].filter(Boolean).join("\n");
  })();
  const vara = (() => {
    const aprovada = [valores.orgao_julgador, valores.tipo_orgao_julgador].filter((valor) => typeof valor === "string" && valor).join(" ");
    if (aprovada) return aprovada;
    const sugerida = [sugeridos.orgao_julgador, sugeridos.tipo_orgao_julgador].filter(Boolean).join(" ");
    return sugerida ? `${sugerida}${A_CONFERIR}` : "";
  })();
  const ultima = (() => {
    const data = campo("ultima_movimentacao_data");
    const texto = campo("ultima_movimentacao");
    if (data || texto) {
      const marcado = data.endsWith(A_CONFERIR) || texto.endsWith(A_CONFERIR);
      return [data.replace(A_CONFERIR, ""), texto.replace(A_CONFERIR, "")].filter(Boolean).join(" — ") + (marcado ? A_CONFERIR : "");
    }
    const andamento = valores.ultimo_andamento_texto;
    const dataAndamento = valores.ultimo_andamento_data;
    return [dataAndamento ? dataBr(String(dataAndamento)) : null, andamento ? String(andamento) : null].filter(Boolean).join(" — ");
  })();

  const celulas: Record<string, () => ValorDaCelula> = {
    // A pasta que o processo já tem no VIOS (pelo CNJ), mesmo sem o cadastro do ORQESTRAI saber a CI ainda.
    ci: () => campo("ci") || (linha.item.pastaVios ? `${linha.item.pastaVios.ci} (já no VIOS${linha.item.pastaVios.ativa ? "" : `, ${linha.item.pastaVios.situacao ?? "encerrada"}`})` : ""),
    cnj: () => linha.item.cnj ?? linha.item.numeroOriginal ?? "",
    cliente: () => campo("cliente") || nomes(polo).join("; ") || linha.clienteDaEntrada || (polo === "ativo" ? daLista("autor") : polo === "passivo" ? daLista("reu") : ""),
    contrario_principal: () => campo("contrario_principal") || nomes(contrario).join("; ") || (polo === "ativo" ? daLista("reu") : polo === "passivo" ? daLista("autor") : ""),
    acao: () => campo("acao") || acaoDaClasse(linha.item.classe) || "",
    uf: () => campo("uf"),
    cidade: () => campo("cidade"),
    orgao_julgador: () => vara,
    valor_acao: () => {
      const valor = valores.valor_acao ?? original.valor_causa;
      return typeof valor === "number" ? valor : valor ? Number(valor) || String(valor) : "";
    },
    objeto: () => campo("objeto") || (linha.item.assuntos ?? []).join("; "),
    _bloqueio: () => bloqueio,
    bens_penhorados: () => bens,
    defesas_adotadas: () => campo("defesas_adotadas"),
    _ultima_movimentacao: () => ultima,
    renuncia_comunicada: () => campo("renuncia_comunicada"),
    renuncia_data: () => campo("renuncia_data"),
    _prazo_em_curso: () => (emCurso.length ? `Sim${emCurso.every((prazo) => prazo.situacao === "sugerido") ? A_CONFERIR : ""}` : linha.processo ? "Não" : ""),
    _prazo_ato: () => emCurso.map((prazo) => `${prazo.ato}${aConferir(prazo)}`).join("\n"),
    _prazo_fatal: () => emCurso.map((prazo) => `${dataBr(prazo.dataFatal)}${aConferir(prazo)}`).join("\n"),
    _area: () => (linha.item.area ? `${linha.item.area}${linha.item.areaConfirmadaEm ? "" : A_CONFERIR}` : ""),
    _polo: () => (polo === "ativo" ? "Ativo" : polo === "passivo" ? "Passivo" : ""),
  };
  return COLUNAS_SANEAMENTO.map((coluna) => celulas[coluna.chave]?.() ?? "");
}

/** As linhas da aba Saneamento: um processo por linha (sem as repetidas), por área e pela ordem da lista. */
export function linhasDoSaneamento(linhas: LinhaDaEntrada[]): ValorDaCelula[][] {
  const ordem = new Map(abasDaEntrada(linhas).map((aba, i) => [aba.titulo, i]));
  return linhas
    .filter((linha) => linha.item.cnj && linha.item.repetidaDe === null)
    .sort((a, b) => (ordem.get(a.item.area ?? "") ?? 99) - (ordem.get(b.item.area ?? "") ?? 99) || a.item.linha - b.item.linha)
    .map(celulasDoSaneamento);
}
