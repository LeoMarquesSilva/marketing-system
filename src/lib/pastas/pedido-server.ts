import "server-only";

import {
  CAMPOS_DA_CAPA,
  TAREFA_DA_PASTA_NOVA,
  capaParaOVios,
  ciDaPastaAberta,
  ehChaveDaCapa,
  lerCnj,
  montarCapa,
  problemasParaOVios,
  resumoDaCapa,
  tarefasDaAbertura,
  type AjustesDaCapa,
  type CapaDoDataJud,
  type DefinicaoDoCampo,
  type PedidoDeAbertura,
} from "@/lib/vistagem/capa-abertura";
import { capaDosDados, capaNoDataJud, ESPERA_DATAJUD_ROBO_MS, grupoDoCliente, listasDaCapa, type CapaSemListas } from "@/lib/vistagem/capa-abertura-server";
import { lerConfiguracoes } from "@/lib/vistagem/configuracoes-server";
import { criarCalendario } from "@/lib/vistagem/dias-uteis";
import { agendamentosDaTela } from "@/lib/vistagem/entrada-da-tela";
import { carregarFeriados } from "@/lib/vistagem/feriados";
import { publicacaoDoPedido, validarTarefasDaPublicacao, vistagemDoPedido, type ProcessoDoPedido } from "@/lib/vistagem/juridico-server";
import { aberturasDoPedido, enfileirarAberturaDePasta, envioSimulado, sama, tipoDeTarefaPorNome } from "@/lib/vistagem/sama";
import { hojeEmSaoPaulo } from "@/lib/vistagem/server";
import { buscarPastasPorCnj, documentoDoCliente } from "@/lib/vistagem/sioe";
import { ESCRITORIOS, pastaAtiva, type PastaSioe } from "@/lib/vistagem/triagem";
import { paraDataVios } from "@/lib/vistagem/agendamento";
import type { AgendamentoResumo, VistagemDetalhe } from "@/lib/vistagem/types";
import { andamentoNoRobo, cabecalhoDoPedido, cnjDoPedido, departamentoDoPedido, descricaoDasTarefas, lerPedido, linhaDasTarefas, type LinhaDoRobo } from "./pedido";
import { ehDoSolicitante } from "./regras";
import { db, falhou, PastasError } from "./server";
import type { AtorPastas, ListasDoPedido, RoboDoPedido, TarefaDoPedido } from "./tipos";

type Linha = Record<string, unknown>;

async function registrar(id: string, por: string | null, acao: string, detalhe: string | null = null): Promise<void> {
  const { error } = await db().from("pastas_historico").insert({ solicitacao_id: id, por, acao, detalhe });
  if (error) console.error("[pastas] histórico:", error.message);
}

/** A pasta do processo no SIOE (a ativa, se houver mais de uma). Sem resposta do SIOE, null (o robô confere no VIOS). */
async function pastaDoCnj(digitos: string): Promise<PastaSioe | null> {
  const pastas = (await buscarPastasPorCnj([digitos]).catch(() => new Map<string, PastaSioe[]>())).get(digitos) ?? [];
  return pastas.find(pastaAtiva) ?? pastas[0] ?? null;
}

function processoDoPedido(dados: { processo: string; escritorio: string; dataReferencia: string | null }, pasta: PastaSioe | null): ProcessoDoPedido {
  const cnj = lerCnj(dados.processo);
  if (!cnj) throw new PastasError("Número de processo inválido: o CNJ tem 20 dígitos.", 400);
  return { escritorio: dados.escritorio, cnj: cnj.digitos, tribunal: cnj.tribunal, estado: cnj.uf, dataReferencia: dados.dataReferencia, pasta };
}

/** A tarefa guardada no pedido no formato que o editor da Vistagem preenche (para editar ou corrigir o pedido). */
function paraResumo(tarefa: TarefaDoPedido, indice: number): AgendamentoResumo {
  return {
    id: String(indice + 1),
    ordem: indice + 1,
    etiqueta: tarefa.etiqueta,
    tarefa: tarefa.tarefa,
    tarefaId: tarefa.tarefaId,
    data: tarefa.data,
    dataFatal: tarefa.dataFatal,
    diasPrazo: tarefa.diasPrazo,
    contagemPrazo: tarefa.contagemPrazo,
    origemPrazo: (tarefa.origemPrazo as AgendamentoResumo["origemPrazo"]) ?? null,
    hora: tarefa.hora,
    horaFim: tarefa.horaFim,
    dataLimite: tarefa.dataLimite,
    responsavel: tarefa.responsavel,
    revisor: tarefa.revisor,
    observacao: tarefa.observacao,
    viosTarefas: null,
    fluxoDatas: tarefa.fluxoDatas,
    envioStatus: "nao_enviado",
    envioSimulado: null,
    viosTarefaId: null,
    envioErro: null,
    enviadoEm: null,
  };
}

async function lerPedidoDoBanco(id: string): Promise<Linha> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PastasError("Pedido não encontrado.", 404);
  const { data, error } = await db().from("pastas_solicitacoes").select("*").eq("id", id).maybeSingle();
  if (error) falhou("carregar o pedido", error);
  if (!data) throw new PastasError("Pedido não encontrado.", 404);
  return data;
}

function garantirQuePodeVer(linha: Linha, ator: AtorPastas): void {
  const dono = ehDoSolicitante({ solicitante: (linha.solicitante as string | null) ?? null, solicitanteUserId: (linha.solicitante_user_id as string | null) ?? null }, ator);
  if (!ator.trata && !dono) throw new PastasError("Este pedido é de outra pessoa.", 403);
}

/* ------------------------------------------------------------------ editor e listas */

export interface DadosDoEditor {
  detalhe: VistagemDetalhe;
  /** O processo já tem pasta no VIOS (SIOE): o robô só lança as tarefas nela. */
  pasta: { ci: string; cliente: string | null; grupo: string | null; area: string | null; situacao: string | null; advogado: string | null } | null;
}

/**
 * Os dados do editor de tarefas para o pedido: a lista do VIOS da área, o fluxo, os feriados do tribunal do CNJ e as
 * pessoas. Com `pedidoId` (editar ou corrigir), as tarefas que o pedido já tem.
 */
export async function dadosDoEditor(
  parametros: { escritorio: string; processo: string; dataReferencia: string | null; pedidoId: string | null },
  ator: AtorPastas
): Promise<DadosDoEditor> {
  if (!(ESCRITORIOS as readonly string[]).includes(parametros.escritorio)) throw new PastasError("Escolha a área.", 400);
  const cnj = lerCnj(parametros.processo);
  if (!cnj) throw new PastasError("Número de processo inválido: o CNJ tem 20 dígitos.", 400);
  const pasta = await pastaDoCnj(cnj.digitos);
  const detalhe = await vistagemDoPedido(processoDoPedido(parametros, pasta));
  if (parametros.pedidoId) {
    const linha = await lerPedidoDoBanco(parametros.pedidoId);
    garantirQuePodeVer(linha, ator);
    const tarefas = Array.isArray(linha.tarefas) ? (linha.tarefas as TarefaDoPedido[]) : [];
    detalhe.agendamentos = tarefas.map(paraResumo);
  }
  return {
    detalhe,
    pasta: pasta
      ? { ci: pasta.ci, cliente: pasta.cliente, grupo: pasta.grupoCliente, area: pasta.area, situacao: pasta.situacao, advogado: pasta.advogadoResponsavel }
      : null,
  };
}

/** Clientes e ações como o VIOS grava (Processos Completo do SIOE) e as áreas da Vistagem. */
export async function listasDoPedido(): Promise<ListasDoPedido> {
  const listas = await listasDaCapa().catch(() => null);
  return {
    escritorios: [...ESCRITORIOS],
    clientes: (listas?.clientes ?? []).map((cliente) => ({ nome: cliente.nome, grupo: cliente.grupo ?? null })),
    acoes: listas?.acoes ?? [],
  };
}

/* ------------------------------------------------------------------ gravação */

/** Lê o pedido da tela e valida as tarefas como a vistagem valida (lista do VIOS, fluxo, feriados, revisor…). */
async function pedidoValidado(corpo: Record<string, unknown>) {
  const { dados, erros } = lerPedido(corpo.dados);
  if (Object.keys(erros).length) throw new PastasError("Confira os campos destacados.", 400, erros as Record<string, string>);
  const cnj = lerCnj(dados.processo)!;
  const pasta = await pastaDoCnj(cnj.digitos);
  const agendamentos = agendamentosDaTela(corpo.agendamentos);
  let tarefas: TarefaDoPedido[] = [];
  if (agendamentos.length) {
    const { itensParaGravar } = await validarTarefasDaPublicacao(publicacaoDoPedido(processoDoPedido(dados, pasta)), { agendamentos }, { esocial: false });
    tarefas = itensParaGravar as TarefaDoPedido[];
  }
  // A primeira tarefa de Prazo (ou a primeira) aparece na lista como o "Enviar" do pedido.
  const principal = tarefas.find((tarefa) => tarefa.etiqueta === "PRAZO") ?? tarefas[0] ?? null;
  const colunas: Linha = {
    tipo: tarefas.length ? "abertura_agendamentos" : "abertura",
    processo: cnjDoPedido(dados.processo),
    descricao: descricaoDasTarefas(tarefas),
    observacao: dados.observacao,
    departamento: departamentoDoPedido(dados.escritorio),
    area: dados.escritorio,
    escritorio: dados.escritorio,
    tipo_acao: dados.tipoAcao,
    cliente: dados.cliente,
    demanda_risco: dados.demandaRisco,
    data_referencia: dados.dataReferencia,
    tarefas,
    pasta_ci: pasta?.ci ?? null,
    enviar_responsavel: principal?.responsavel ?? null,
    enviar_data: principal?.data ?? null,
    revisar_responsavel: principal?.revisor ?? null,
    revisar_data: null,
    protocolo_responsavel: null,
    protocolo_data: null,
  };
  return { colunas, tarefas, pasta };
}

/** Pedido novo, com as tarefas do editor. Quem chama manda ao robô depois de responder (`mandarAoRobo`). */
export async function criarPedido(corpo: Record<string, unknown>, ator: AtorPastas): Promise<{ id: string }> {
  const { colunas, tarefas, pasta } = await pedidoValidado(corpo);
  const agora = new Date().toISOString();
  const { data, error } = await db()
    .from("pastas_solicitacoes")
    .insert({ ...colunas, status: "pendente", origem: "orquestra", solicitante: ator.nome, solicitante_user_id: ator.userId, criado_em: agora, atualizado_em: agora })
    .select("id")
    .single();
  if (error) falhou("criar o pedido", error);
  const id = String(data.id);
  await registrar(
    id,
    ator.nome,
    "Pedido feito no ORQESTRAI",
    [tarefas.length ? `${tarefas.length} tarefa(s)` : "só abrir a pasta", pasta ? `o processo já tem pasta no VIOS (CI ${pasta.ci})` : null].filter(Boolean).join(" · ")
  );
  return { id };
}

/**
 * Editar (pendente, antes de alguém assumir) ou corrigir (o cadastro devolveu) um pedido novo, com as tarefas do editor.
 * A correção volta para a fila e para o robô.
 */
export async function alterarPedido(id: string, corpo: Record<string, unknown>, acao: "editar" | "corrigir", ator: AtorPastas): Promise<void> {
  const linha = await lerPedidoDoBanco(id);
  garantirQuePodeVer(linha, ator);
  const esperado = acao === "corrigir" ? "corrigir" : "pendente";
  if (linha.status !== esperado) throw new PastasError("Este pedido mudou de situação. Feche e abra de novo.", 409);
  if (acao === "editar" && !ator.trata && linha.assumido_por) throw new PastasError("O cadastro já assumiu este pedido: peça a ele a mudança.", 409);
  const { colunas } = await pedidoValidado(corpo);
  const agora = new Date().toISOString();
  const { data, error } = await db()
    .from("pastas_solicitacoes")
    .update({ ...colunas, ...(acao === "corrigir" ? { status: "pendente", corrigido_em: agora, robo: null } : {}), atualizado_em: agora })
    .eq("id", id)
    .eq("status", esperado)
    .select("id");
  if (error) falhou("gravar o pedido", error);
  if (!data?.length) throw new PastasError("Este pedido mudou de situação. Feche e abra de novo.", 409);
  const resposta = typeof corpo.resposta === "string" && corpo.resposta.trim() ? corpo.resposta.trim().slice(0, 2000) : null;
  await registrar(id, ator.nome, acao === "corrigir" ? "Corrigiu e reenviou" : "Editou o pedido", resposta);
}

/* ------------------------------------------------------------------ chave do robô */

export async function roboLigado(): Promise<boolean> {
  const { data, error } = await db().from("pastas_central").select("robo_ligado").eq("id", 1).maybeSingle();
  if (error?.code === "42703") return false;
  if (error) falhou("ler a chave do robô", error);
  return data?.robo_ligado === true;
}

export async function mudarRobo(ligar: boolean, ator: AtorPastas): Promise<boolean> {
  if (!ator.admin) throw new PastasError("Só administradores ligam ou desligam o envio ao robô.", 403);
  const { error } = await db().from("pastas_central").update({ robo_ligado: ligar, robo_mudado_por: ator.nome, robo_mudado_em: new Date().toISOString() }).eq("id", 1);
  if (error) falhou("mudar a chave do robô", error);
  return ligar;
}

/* ------------------------------------------------------------------ robô */

async function gravarRobo(id: string, robo: RoboDoPedido, extra: Linha = {}): Promise<void> {
  const { error } = await db().from("pastas_solicitacoes").update({ robo, atualizado_em: new Date().toISOString(), ...extra }).eq("id", id);
  if (error) falhou("gravar a situação no robô", error);
}

/**
 * A capa do pedido (DJEN, e-SAJ, pastas do grupo) com o que o cadastro completou. `esperarDataJudMs`: a capa que vai
 * ao robô leva também o DataJud, como a tela mostra (a tela o pede à parte).
 */
async function capaDoPedidoComListas(linha: Linha, fresco: boolean, esperarDataJudMs = 0) {
  const cliente = (linha.cliente as string | null) ?? null;
  const area = (linha.escritorio as string | null) ?? null;
  const [capa, listas] = await Promise.all([
    capaDosDados(
      {
        numero: String(linha.processo ?? ""),
        area,
        grupo: await grupoDoCliente(cliente, null).catch(() => null),
        cliente,
        demandaRisco: linha.demanda_risco === true,
      },
      // A ação escolhida no pedido entra como edição (o cadastro ainda pode trocar).
      {
        ...(linha.tipo_acao ? { acao: { valor: String(linha.tipo_acao), por: "pedido", porNome: (linha.solicitante as string | null) ?? null, em: String(linha.criado_em ?? "") } } : {}),
        ...(((linha.capa_ajustes as AjustesDaCapa | null) ?? {}) as AjustesDaCapa),
      },
      { fresco, podeEditar: linha.status === "pendente" && !linha.pasta_ci, esperarDataJudMs }
    ),
    listasDaCapa(),
  ]);
  return { ...capa, listas };
}

/**
 * Manda o pedido ao robô: com a pasta já existente, só as tarefas (lançadas nela); sem pasta, a abertura com a capa e,
 * logo atrás, as tarefas (a fila põe a CI nelas quando a abertura terminar). Com a capa incompleta, a abertura de pasta
 * desligada ou o envio automático desligado (`automatico`), o pedido fica com o cadastro e a situação diz por quê.
 */
export async function mandarAoRobo(id: string, { autor, automatico }: { autor: string; automatico: boolean }): Promise<RoboDoPedido | null> {
  const linha = await lerPedidoDoBanco(id);
  if (linha.status !== "pendente") return null;
  const anterior = (linha.robo as RoboDoPedido | null) ?? null;
  if (anterior?.situacao === "fila") return anterior;
  if (automatico && !(await roboLigado())) return null;
  const cnj = lerCnj(String(linha.processo ?? ""));
  if (!cnj) {
    const robo: RoboDoPedido = { situacao: "erro", erro: "Sem número de processo válido (CNJ): o cadastro abre à mão." };
    await gravarRobo(id, robo);
    return robo;
  }
  const tarefas = Array.isArray(linha.tarefas) ? (linha.tarefas as TarefaDoPedido[]) : [];
  const pastaCi = (linha.pasta_ci as string | null) ?? (await pastaDoCnj(cnj.digitos))?.ci ?? null;
  const solicitante = (linha.solicitante as string | null) ?? null;
  const escritorio = (linha.escritorio as string | null) ?? "";
  // Pedido da Vistagem: as tarefas levam "Publicação de…" e o texto dela, como no lançamento da vistagem.
  const daVistagem = linha.origem === "vistagem";
  const dataReferencia = (linha.data_referencia as string | null) ?? null;
  const textos = daVistagem
    ? { cabecalho: dataReferencia ? `Publicação de ${paraDataVios(dataReferencia)}` : "Publicação", textoPublicacao: (linha.observacao as string | null) ?? null }
    : {};
  const agora = new Date().toISOString();
  const simularTarefas = envioSimulado();

  // Já tem pasta: só as tarefas (ou nada a fazer, se o pedido era só abrir).
  if (pastaCi) {
    if (!tarefas.length) {
      const robo: RoboDoPedido = { situacao: "feito", pastaJaExistia: true };
      await gravarRobo(id, robo, { pasta_ci: pastaCi, link_vios: `https://bp.vios.com.br/index.php?pag=sys/processos/processos-vis.php&processos_id=${pastaCi}`, status: "conferir", feito_em: agora, feito_por: "Robô do ORQESTRAI" });
      await registrar(id, null, "O processo já tinha pasta no VIOS", `CI ${pastaCi}: nada a abrir; confira e marque Cumprido`);
      return robo;
    }
    const linhaTarefas = linhaDasTarefas({ id, cnj: cnjDoPedido(cnj.digitos) ?? cnj.digitos, pastaCi, escritorio, solicitante, ...textos }, tarefas, { simular: simularTarefas });
    const { data, error } = await sama()
      .from("vios_agendamentos")
      .insert({ ...linhaTarefas, status: "pendente", operacao: "criar", grupo: `pastas:${id}`, origem_sistema: "orquestrai-pastas" })
      .select("id")
      .single();
    if (error || !data) throw new PastasError(`A fila do robô recusou as tarefas: ${error?.message ?? "sem retorno"}`, 502);
    const robo: RoboDoPedido = { situacao: "fila", enviadoEm: agora, simulado: simularTarefas, pastaJaExistia: true, tarefasIds: [String(data.id)] };
    await gravarRobo(id, robo, { status: "robo", pasta_ci: pastaCi });
    await registrar(id, autor, "Mandado ao robô", `O processo já tem pasta (CI ${pastaCi}): só as ${tarefas.length} tarefa(s)`);
    return robo;
  }

  // Sem pasta: a abertura de verdade depende da chave da Vistagem.
  if (!(await lerConfiguracoes()).aberturaPastaReal) {
    const robo: RoboDoPedido = { situacao: "desligado", erro: "A abertura de pasta pelo robô está desligada (Vistagem › Configurações › Robô)." };
    await gravarRobo(id, robo);
    return robo;
  }
  const capa = await capaDoPedidoComListas(linha, true, ESPERA_DATAJUD_ROBO_MS);
  const campos = montarCapa(capa.dados, { ajustes: capa.ajustes, listas: capa.listas });
  const { faltando } = resumoDaCapa(campos);
  const paraOVios = capaParaOVios(campos);
  const problemas = faltando.length ? [] : problemasParaOVios(paraOVios);
  if (faltando.length || problemas.length) {
    const robo: RoboDoPedido = { situacao: "capa", faltando: faltando.length ? faltando.map((campo) => campo.campo) : problemas };
    await gravarRobo(id, robo);
    if (anterior?.situacao !== "capa") await registrar(id, null, "Capa incompleta para o robô", `Falta: ${robo.faltando!.join(", ")}`);
    return robo;
  }
  const [tipo, feriados, clienteCpfCnpj] = await Promise.all([
    tipoDeTarefaPorNome(TAREFA_DA_PASTA_NOVA),
    carregarFeriados().catch(() => [] as string[]),
    paraOVios.cliente ? documentoDoCliente(paraOVios.cliente).catch(() => null) : Promise.resolve(null),
  ]);
  const hoje = hojeEmSaoPaulo();
  // Cada envio é um grupo novo na fila (um reenvio depois de erro não esbarra na chave do anterior).
  const grupo = `pastas:${id}:${Date.now()}`;
  const aberturaId = await enfileirarAberturaDePasta({
    pedidoId: id,
    capa: clienteCpfCnpj ? { ...paraOVios, clienteCpfCnpj } : paraOVios,
    autor,
    data: paraDataVios(hoje),
    simular: false,
    tarefas: tarefasDaAbertura(tipo, hoje, criarCalendario(feriados)).map((tarefa) => ({
      ...tarefa,
      observacao: `Pasta aberta pelo robô a partir do ${cabecalhoDoPedido(solicitante).toLowerCase()}. Conferir e completar o cadastro: partes, valor da causa e monitoramento.`,
    })),
    grupo,
  });
  let tarefasIds: string[] = [];
  if (tarefas.length) {
    const linhaTarefas = linhaDasTarefas({ id, cnj: cnjDoPedido(cnj.digitos) ?? cnj.digitos, pastaCi: null, escritorio, solicitante, ...textos }, tarefas, { simular: simularTarefas });
    const { data, error } = await sama()
      .from("vios_agendamentos")
      .insert({ ...linhaTarefas, status: "pendente", operacao: "criar", depende_de: aberturaId, grupo, chave_idempotencia: `${grupo}:t`, origem_sistema: "orquestrai-pastas" })
      .select("id")
      .single();
    if (error || !data) {
      console.error("[pastas] tarefas na fila do robô:", error?.message);
      throw new PastasError(`A abertura foi para a fila, mas as tarefas não (${error?.message ?? "sem retorno"}): lance-as no VIOS depois da pasta.`, 502);
    }
    tarefasIds = [String(data.id)];
  }
  const robo: RoboDoPedido = { situacao: "fila", enviadoEm: agora, simulado: simularTarefas && tarefas.length > 0, aberturaId, tarefasIds };
  await gravarRobo(id, robo, { status: "robo" });
  await registrar(id, autor, "Mandado ao robô", `Abrir a pasta${tarefas.length ? ` e lançar ${tarefas.length} tarefa(s)` : ""}`);
  return robo;
}

/**
 * Acompanha os pedidos com o robô (ao abrir a fila): termina como "Feito, a conferir" com a CI da pasta, ou volta ao
 * cadastro com o erro. Devolve quantos mudaram.
 */
export async function acompanharRobo(): Promise<number> {
  const { data, error } = await db().from("pastas_solicitacoes").select("id, robo, pasta_ci").eq("status", "robo").limit(60);
  if (error) falhou("ler os pedidos com o robô", error);
  const pedidos = (data ?? []) as { id: string; robo: RoboDoPedido | null; pasta_ci: string | null }[];
  const ids = pedidos.flatMap((pedido) => [pedido.robo?.aberturaId, ...(pedido.robo?.tarefasIds ?? [])]).filter((id): id is string => Boolean(id));
  if (!ids.length) return 0;
  const { data: linhas, error: erroFila } = await sama().from("vios_agendamentos").select("id, status, erro, simular, resultado").in("id", ids);
  if (erroFila) throw new PastasError(`Falha ao consultar a fila do robô: ${erroFila.message}`, 502);
  const porId = new Map(((linhas ?? []) as LinhaDoRobo[]).map((linha) => [linha.id, linha]));
  let mudaram = 0;
  for (const pedido of pedidos) {
    if (!pedido.robo) continue;
    const andamento = andamentoNoRobo(
      pedido.robo,
      {
        abertura: pedido.robo.aberturaId ? porId.get(pedido.robo.aberturaId) ?? null : null,
        tarefas: pedido.robo.tarefasIds?.[0] ? porId.get(pedido.robo.tarefasIds[0]) ?? null : null,
      },
      pedido.pasta_ci
    );
    if (!andamento) continue;
    const agora = new Date().toISOString();
    const { data: atualizado, error: erroUpdate } = await db()
      .from("pastas_solicitacoes")
      .update({
        status: andamento.status,
        robo: andamento.robo,
        pasta_ci: andamento.pastaCi,
        ...(andamento.linkVios ? { link_vios: andamento.linkVios } : {}),
        ...(andamento.status === "conferir" ? { feito_em: agora, feito_por: "Robô do ORQESTRAI" } : {}),
        atualizado_em: agora,
      })
      .eq("id", pedido.id)
      .eq("status", "robo")
      .select("id");
    if (erroUpdate) falhou("gravar o resultado do robô", erroUpdate);
    if (!atualizado?.length) continue;
    mudaram++;
    const criadas = (andamento.robo.tarefas ?? []).map((tarefa) => `${tarefa.tarefa}${tarefa.ci ? ` (CI ${tarefa.ci})` : ""}`).join(", ");
    await registrar(
      pedido.id,
      "Robô do ORQESTRAI",
      andamento.status === "conferir" ? "Robô terminou: a conferir" : "Robô não conseguiu: voltou ao cadastro",
      andamento.status === "conferir" ? [`Pasta CI ${andamento.pastaCi}`, criadas || null].filter(Boolean).join(" · ") : andamento.robo.erro ?? null
    );
  }
  return mudaram;
}

/* ------------------------------------------------------------------ capa (cadastro) */

/** A capa do pedido para a tela (sem as listas, que a tela pede à parte). */
export async function capaDoPedido(id: string, fresco: boolean, ator: AtorPastas): Promise<CapaSemListas> {
  const linha = await lerPedidoDoBanco(id);
  garantirQuePodeVer(linha, ator);
  const capa = await capaDoPedidoComListas(linha, fresco);
  return { dados: capa.dados, fontes: capa.fontes, ajustes: capa.ajustes, podeEditar: capa.podeEditar && ator.trata, geradaEm: capa.geradaEm };
}

export async function dataJudDoPedido(id: string, fresco: boolean, ator: AtorPastas): Promise<CapaDoDataJud & { ms: number }> {
  const linha = await lerPedidoDoBanco(id);
  garantirQuePodeVer(linha, ator);
  return capaNoDataJud(String(linha.processo ?? ""), { fresco });
}

/** O cadastro completa um campo da capa (lápis), como na Triagem Manual. */
export async function editarCapaDoPedido(id: string, entrada: { chave?: unknown; valor?: unknown; desfazer?: unknown }, ator: AtorPastas): Promise<AjustesDaCapa> {
  if (!ator.trata) throw new PastasError("Só o cadastro completa a capa.", 403);
  if (!ehChaveDaCapa(entrada.chave)) throw new PastasError("Campo da capa desconhecido.", 400);
  const chave = entrada.chave;
  const desfazer = entrada.desfazer === true;
  if (!desfazer && typeof entrada.valor !== "string") throw new PastasError("Informe o valor do campo.", 400);
  const valor = desfazer ? null : (entrada.valor as string).trim();
  if (valor && valor.length > 2000) throw new PastasError("Valor longo demais (até 2.000 caracteres).", 400);
  const definicao: DefinicaoDoCampo = CAMPOS_DA_CAPA[chave];
  if (valor && definicao.opcoes && !definicao.opcoes.includes(valor)) throw new PastasError(`Escolha ${definicao.rotulo} na lista.`, 400);
  const linha = await lerPedidoDoBanco(id);
  if (linha.status !== "pendente" || linha.pasta_ci) throw new PastasError("A capa só se edita no pedido pendente, sem pasta.", 409);
  const ajustes: AjustesDaCapa = { ...((linha.capa_ajustes as AjustesDaCapa | null) ?? {}) };
  if (desfazer) delete ajustes[chave];
  else ajustes[chave] = { valor: valor || null, por: ator.userId ?? "", porNome: ator.nome, em: new Date().toISOString() };
  const { error } = await db().from("pastas_solicitacoes").update({ capa_ajustes: ajustes }).eq("id", id);
  if (error) falhou("gravar a edição da capa", error);
  return ajustes;
}

/** O que a tela da capa mostra do robô: os pedidos de abertura, a chave da abertura de verdade e a pasta aberta. */
export async function aberturaDoPedido(
  id: string,
  ator: AtorPastas
): Promise<{ pedidos: PedidoDeAbertura[]; aberturaReal: boolean; pastaAberta: { ci: string; naTriagem: boolean; liberada: boolean } | null }> {
  const linha = await lerPedidoDoBanco(id);
  garantirQuePodeVer(linha, ator);
  const [pedidos, configuracoes] = await Promise.all([aberturasDoPedido(id), lerConfiguracoes()]);
  const ci = ciDaPastaAberta(pedidos.find((pedido) => !pedido.simulado)) ?? ((linha.pasta_ci as string | null) || null);
  return { pedidos, aberturaReal: configuracoes.aberturaPastaReal, pastaAberta: ci ? { ci, naTriagem: false, liberada: true } : null };
}

/** "Abrir a pasta no VIOS" na capa do pedido: manda ao robô na hora (com as tarefas), sem esperar a chave automática. */
export async function abrirPelaCapa(id: string, ator: AtorPastas) {
  if (!ator.trata) throw new PastasError("Só o cadastro manda ao robô.", 403);
  const robo = await mandarAoRobo(id, { autor: ator.nome, automatico: false });
  if (robo?.situacao === "capa") throw new PastasError(`Preencha os obrigatórios do VIOS: ${(robo.faltando ?? []).join(", ")}.`, 422);
  if (robo?.situacao === "desligado" || robo?.situacao === "erro") throw new PastasError(robo.erro ?? "O robô não aceitou o pedido.", 409);
  return aberturaDoPedido(id, ator);
}

/**
 * Rede de segurança do envio automático (ao abrir a fila): os pedidos novos que ainda não foram ao robô (o envio logo
 * depois de criar falhou, ou vieram da Vistagem). Poucos por vez, para não segurar a resposta da tela: cada um pode
 * esperar o DataJud (até 20 s), então depois de 25 s os que sobraram ficam para a próxima abertura da fila.
 */
export async function enviarPendentesAoRobo(): Promise<number> {
  const inicio = Date.now();
  if (!(await roboLigado())) return 0;
  const desde = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db()
    .from("pastas_solicitacoes")
    .select("id, solicitante")
    .eq("status", "pendente")
    .is("robo", null)
    .is("assumido_por", null)
    .not("escritorio", "is", null)
    .in("origem", ["orquestra", "vistagem"])
    .gte("criado_em", desde)
    .order("criado_em")
    .limit(3);
  if (error) falhou("ler os pedidos que faltam ir ao robô", error);
  let enviados = 0;
  for (const pedido of data ?? []) {
    if (Date.now() - inicio > 25_000) break;
    const robo = await mandarAoRobo(String(pedido.id), { autor: (pedido.solicitante as string | null) ?? "ORQESTRAI", automatico: true }).catch((erro: unknown) => {
      console.error("[pastas] mandar ao robô", pedido.id, erro instanceof Error ? erro.message : erro);
      return null;
    });
    if (robo) enviados++;
  }
  return enviados;
}
