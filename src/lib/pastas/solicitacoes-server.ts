import "server-only";

import { carregarCatalogoProcessos } from "@/lib/vistagem/sama";
import { itensMudadosDesde, linkDoItem, opcoesDaCentral, pessoasDoSite } from "./central-server";
import {
  STATUS_DA_ACAO,
  acoesPermitidas,
  chavePessoa,
  daCentral,
  ehDoSolicitante,
  lerFormulario,
  linkDoVios,
  usuarioDoEmail,
  type DaCentral,
  type ErrosDoFormulario,
} from "./regras";
import { db, falhou, PastasError, type AtorDaSessao } from "./server";
import {
  AREAS,
  DEPARTAMENTOS,
  ERROS_DO_CHECK,
  INCONSISTENCIAS,
  ROTULO_STATUS,
  STATUS_ABERTOS,
  type AcaoSolicitacao,
  type AtorPastas,
  type DadosDaSolicitacao,
  type ErroDoCheck,
  type EstadoDaCentral,
  type EventoDaSolicitacao,
  type ListasDoFormulario,
  type Solicitacao,
  type RoboDoPedido,
  type StatusSolicitacao,
  type TarefaDoPedido,
} from "./tipos";

/* ------------------------------------------------------------------ linhas do banco */

type Linha = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
const quando = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);

/** Sem a observação, que pode ter a publicação inteira: a lista não precisa dela (o detalhe lê). As tarefas vão: o Check
 * compara o pedido com o VIOS já na lista. */
const COLUNAS_LISTA =
  "id, tipo, status, origem, processo, descricao, departamento, area, tipo_acao, cliente, demanda_risco, enviar_responsavel, enviar_data, revisar_responsavel, revisar_data, protocolo_responsavel, protocolo_data, solicitante, solicitante_user_id, assumido_por, assumido_em, inconsistencia, inconsistencia_motivo, devolvido_em, devolvido_por, corrigido_em, link_vios, feito_em, feito_por, conferido_em, conferido_por, cancelado_em, cancelado_por, cancelado_motivo, sharepoint_id, sharepoint_status, sharepoint_modificado_em, sharepoint_pendente_desde, sharepoint_erro, sharepoint_anexos, criado_em, atualizado_em, escritorio, data_referencia, pasta_ci, robo, publicacao_id, check_erro, check_nota, tarefas";
/** O detalhe traz também a observação. */
const COLUNAS = `${COLUNAS_LISTA}, observacao`;

export function paraSolicitacao(l: Linha): Solicitacao {
  return {
    id: String(l.id),
    tipo: l.tipo as Solicitacao["tipo"],
    status: l.status as StatusSolicitacao,
    origem: l.origem as Solicitacao["origem"],
    processo: String(l.processo ?? ""),
    descricao: String(l.descricao ?? ""),
    observacao: String(l.observacao ?? ""),
    departamento: s(l.departamento),
    area: s(l.area),
    tipoAcao: s(l.tipo_acao),
    cliente: s(l.cliente),
    demandaRisco: Boolean(l.demanda_risco),
    enviar: { responsavel: s(l.enviar_responsavel), data: s(l.enviar_data) },
    revisar: { responsavel: s(l.revisar_responsavel), data: s(l.revisar_data) },
    protocolo: { responsavel: s(l.protocolo_responsavel), data: s(l.protocolo_data) },
    solicitante: s(l.solicitante),
    solicitanteUserId: s(l.solicitante_user_id),
    criadoEm: quando(l.criado_em) ?? new Date(0).toISOString(),
    atualizadoEm: quando(l.atualizado_em) ?? new Date(0).toISOString(),
    assumidoPor: s(l.assumido_por),
    assumidoEm: quando(l.assumido_em),
    inconsistencia: s(l.inconsistencia),
    inconsistenciaMotivo: s(l.inconsistencia_motivo),
    devolvidoEm: quando(l.devolvido_em),
    devolvidoPor: s(l.devolvido_por),
    corrigidoEm: quando(l.corrigido_em),
    linkVios: s(l.link_vios),
    feitoEm: quando(l.feito_em),
    feitoPor: s(l.feito_por),
    conferidoEm: quando(l.conferido_em),
    conferidoPor: s(l.conferido_por),
    canceladoEm: quando(l.cancelado_em),
    canceladoPor: s(l.cancelado_por),
    canceladoMotivo: s(l.cancelado_motivo),
    sharepointId: s(l.sharepoint_id),
    sharepointStatus: s(l.sharepoint_status),
    sharepointErro: s(l.sharepoint_erro),
    sharepointAnexos: Boolean(l.sharepoint_anexos),
    escritorio: s(l.escritorio),
    dataReferencia: s(l.data_referencia),
    tarefas: Array.isArray(l.tarefas) ? (l.tarefas as TarefaDoPedido[]) : null,
    pastaCi: s(l.pasta_ci),
    robo: l.robo && typeof l.robo === "object" ? (l.robo as RoboDoPedido) : null,
    publicacaoId: s(l.publicacao_id),
    checkErro: l.check_erro && typeof l.check_erro === "object" ? (l.check_erro as ErroDoCheck) : null,
    checkNota: s(l.check_nota),
  };
}

function colunasDoFormulario(d: DadosDaSolicitacao): Linha {
  return {
    tipo: d.tipo,
    processo: d.processo,
    descricao: d.descricao,
    observacao: d.observacao,
    departamento: d.departamento,
    area: d.area,
    tipo_acao: d.tipoAcao,
    cliente: d.cliente,
    demanda_risco: d.demandaRisco,
    enviar_responsavel: d.enviar.responsavel,
    enviar_data: d.enviar.data,
    revisar_responsavel: d.revisar.responsavel,
    revisar_data: d.revisar.data,
    protocolo_responsavel: d.protocolo.responsavel,
    protocolo_data: d.protocolo.data,
  };
}

async function registrar(solicitacaoId: string | string[], por: string | null, acao: string, detalhe: string | null = null): Promise<void> {
  const ids = Array.isArray(solicitacaoId) ? solicitacaoId : [solicitacaoId];
  if (!ids.length) return;
  const { error } = await db()
    .from("pastas_historico")
    .insert(ids.map((id) => ({ solicitacao_id: id, por, acao, detalhe })));
  if (error) console.error("[pastas] histórico:", error.message);
}

/* ------------------------------------------------------------------ estado da ponte com a lista */

export async function estadoDaCentral(): Promise<EstadoDaCentral> {
  const { data, error } = await db().from("pastas_central").select("lida_em, erro").eq("id", 1).maybeSingle();
  if (error) falhou("ler o estado da Central", error);
  return { lidaEm: s(data?.lida_em), erro: s(data?.erro) };
}

/* ------------------------------------------------------------------ usuários do Orquestra */

type UsuarioDoOrquestra = { id: string; nome: string; email: string | null };
let usuariosGuardados: { em: number; lista: UsuarioDoOrquestra[] } | null = null;

async function usuariosDoOrquestra(): Promise<UsuarioDoOrquestra[]> {
  if (usuariosGuardados && Date.now() - usuariosGuardados.em < 10 * 60 * 1000) return usuariosGuardados.lista;
  const { data, error } = await db().from("users").select("id, name, email, is_active").limit(2000);
  if (error) falhou("ler os usuários", error);
  const lista = (data ?? [])
    .filter((u) => u.name)
    // Ativos primeiro: o mesmo nome numa conta antiga não fica com o pedido.
    .sort((a, b) => Number(b.is_active !== false) - Number(a.is_active !== false))
    .map((u) => ({ id: String(u.id), nome: String(u.name), email: (u.email as string | null) ?? null }));
  usuariosGuardados = { em: Date.now(), lista };
  return lista;
}

function usuarioDe(lista: UsuarioDoOrquestra[], nome: string | null, email: string | null): string | null {
  const usuario = usuarioDoEmail(email);
  if (usuario) {
    const achado = lista.find((u) => usuarioDoEmail(u.email) === usuario);
    if (achado) return achado.id;
  }
  const chave = chavePessoa(nome);
  return chave ? (lista.find((u) => chavePessoa(u.nome) === chave)?.id ?? null) : null;
}

/* ------------------------------------------------------------------ leitura da lista do SharePoint */

/** Entre duas leituras automáticas (ao abrir a tela); "Atualizar" lê na hora. */
const INTERVALO_LEITURA_MS = 3 * 60 * 1000;
/** Volta um pouco na data da última leitura: um item gravado no mesmo segundo não fica para trás. */
const MARGEM_MS = 5 * 60 * 1000;
/** A primeira leitura traz os pedidos mexidos nos últimos 90 dias (os abertos e o histórico recente). */
const PRIMEIRA_LEITURA_DIAS = 90;

export interface ResultadoDaLeitura {
  lidos: number;
  novos: number;
  atualizados: number;
  pulou: boolean;
  erro: string | null;
}

function marcasDaEtapa(x: DaCentral, antes: StatusSolicitacao | null): Linha {
  if (x.status === antes) return {};
  const em = x.modificadoEm || new Date().toISOString();
  switch (x.status) {
    case "conferir":
      return { feito_em: em, feito_por: x.editor ?? x.assumidoPor };
    case "cumprido":
      return { conferido_em: em, conferido_por: x.editor };
    case "corrigir":
      return { devolvido_em: em, devolvido_por: x.editor ?? x.assumidoPor };
    case "cancelado":
      return { cancelado_em: em, cancelado_por: x.editor };
    case "pendente":
      return antes === "corrigir" ? { corrigido_em: em } : {};
    case "robo":
    case "revisar":
      return {};
  }
}

function colunasDaCentral(x: DaCentral): Linha {
  return {
    ...colunasDoFormulario(x),
    status: x.status,
    assumido_por: x.assumidoPor,
    link_vios: x.linkVios,
    inconsistencia: x.inconsistencia,
    inconsistencia_motivo: x.inconsistenciaMotivo,
    sharepoint_status: x.sharepointStatus,
    sharepoint_modificado_em: x.modificadoEm || null,
    sharepoint_anexos: x.anexos,
  };
}

/**
 * Lê da lista o que mudou desde a última leitura: pedido novo (Power Apps, fluxos do Power Automate, Vistagem) entra na
 * esteira; pedido que já está aqui recebe o que mudou por lá, a não ser que tenha mudança daqui ainda não gravada.
 */
export async function sincronizarComCentral({ forcar = false }: { forcar?: boolean } = {}): Promise<ResultadoDaLeitura> {
  const vazio: ResultadoDaLeitura = { lidos: 0, novos: 0, atualizados: 0, pulou: true, erro: null };
  const agora = new Date();
  const { data: estado, error: erroEstado } = await db().from("pastas_central").select("lida_ate, lida_em").eq("id", 1).maybeSingle();
  if (erroEstado) falhou("ler o estado da Central", erroEstado);
  if (!forcar && estado?.lida_em && agora.getTime() - Date.parse(String(estado.lida_em)) < INTERVALO_LEITURA_MS) return vazio;
  // Reserva a leitura: duas telas abertas ao mesmo tempo não leem a lista duas vezes.
  let reserva = db().from("pastas_central").update({ lida_em: agora.toISOString() }).eq("id", 1);
  if (!forcar) reserva = reserva.or(`lida_em.is.null,lida_em.lt.${new Date(agora.getTime() - INTERVALO_LEITURA_MS).toISOString()}`);
  const { data: reservada, error: erroReserva } = await reserva.select("id");
  if (erroReserva) falhou("reservar a leitura da Central", erroReserva);
  if (!reservada?.length) return vazio;

  try {
    const desde = estado?.lida_ate
      ? new Date(Date.parse(String(estado.lida_ate)) - MARGEM_MS)
      : new Date(agora.getTime() - PRIMEIRA_LEITURA_DIAS * 24 * 60 * 60 * 1000);
    const [itens, pessoas, usuarios] = await Promise.all([itensMudadosDesde(desde.toISOString()), pessoasDoSite(), usuariosDoOrquestra()]);
    const pessoa = (id: unknown) => {
      const achada = id === null || id === undefined ? null : pessoas.porId.get(String(id));
      return achada ? { nome: achada.nome, email: achada.email } : null;
    };
    const daLista = itens.map((campos) => daCentral(campos, pessoa)).filter((x): x is DaCentral => Boolean(x));
    const lidaAte = itens.reduce<string | null>((maior, campos) => {
      const modificado = typeof campos.Modified === "string" ? campos.Modified : null;
      return modificado && (!maior || modificado > maior) ? modificado : maior;
    }, s(estado?.lida_ate));

    const existentes = new Map<string, Linha>();
    for (let i = 0; i < daLista.length; i += 200) {
      const ids = daLista.slice(i, i + 200).map((x) => x.sharepointId);
      const { data, error } = await db()
        .from("pastas_solicitacoes")
        .select("id, status, assumido_por, link_vios, sharepoint_id, sharepoint_modificado_em, sharepoint_pendente_desde")
        .in("sharepoint_id", ids);
      if (error) falhou("conferir os pedidos já importados", error);
      for (const linha of data ?? []) existentes.set(String(linha.sharepoint_id), linha);
    }

    let novos = 0;
    let atualizados = 0;
    const paraInserir: { x: DaCentral; linha: Linha }[] = [];
    for (const x of daLista) {
      const atual = existentes.get(x.sharepointId);
      if (!atual) {
        paraInserir.push({
          x,
          linha: {
            ...colunasDaCentral(x),
            ...marcasDaEtapa(x, null),
            origem: "sharepoint",
            sharepoint_id: x.sharepointId,
            solicitante: x.solicitante,
            solicitante_user_id: usuarioDe(usuarios, x.solicitante, x.solicitanteEmail),
            assumido_em: x.assumidoPor ? x.modificadoEm || null : null,
            criado_em: x.criadoEm || agora.toISOString(),
            atualizado_em: x.modificadoEm || agora.toISOString(),
          },
        });
        continue;
      }
      // Mudança daqui ainda não gravada na lista: ela vale (a lista recebe na próxima gravação).
      if (atual.sharepoint_pendente_desde) continue;
      const antes = atual.sharepoint_modificado_em ? Date.parse(String(atual.sharepoint_modificado_em)) : 0;
      if (!x.modificadoEm || Date.parse(x.modificadoEm) <= antes + 1000) continue;
      const statusAntes = atual.status as StatusSolicitacao;
      const { error } = await db()
        .from("pastas_solicitacoes")
        .update({
          ...colunasDaCentral(x),
          ...marcasDaEtapa(x, statusAntes),
          ...(x.assumidoPor !== s(atual.assumido_por) ? { assumido_em: x.assumidoPor ? x.modificadoEm : null } : {}),
          atualizado_em: agora.toISOString(),
        })
        .eq("id", atual.id)
        .is("sharepoint_pendente_desde", null);
      if (error) falhou("atualizar um pedido com o que mudou na Central", error);
      atualizados++;
      const mudancas = [
        x.status !== statusAntes ? `${ROTULO_STATUS[statusAntes]} → ${ROTULO_STATUS[x.status]}` : null,
        x.assumidoPor !== s(atual.assumido_por) ? (x.assumidoPor ? `assumido por ${x.assumidoPor}` : "ninguém assumido") : null,
        x.linkVios && x.linkVios !== s(atual.link_vios) ? `link do VIOS: ${x.linkVios}` : null,
      ].filter(Boolean);
      await registrar(String(atual.id), x.editor, "Mudou na Central do SharePoint", mudancas.join(" · ") || "campos do pedido");
    }

    for (let i = 0; i < paraInserir.length; i += 100) {
      const lote = paraInserir.slice(i, i + 100);
      const { data, error } = await db()
        .from("pastas_solicitacoes")
        .upsert(
          lote.map((item) => item.linha),
          { onConflict: "sharepoint_id", ignoreDuplicates: true }
        )
        .select("id, sharepoint_id");
      if (error) falhou("importar os pedidos novos da Central", error);
      novos += data?.length ?? 0;
      const porSharepoint = new Map(lote.map((item) => [item.x.sharepointId, item.x]));
      const { error: erroHistorico } = await db()
        .from("pastas_historico")
        .insert(
          (data ?? []).map((linha) => {
            const x = porSharepoint.get(String(linha.sharepoint_id));
            return {
              solicitacao_id: linha.id,
              em: x?.criadoEm || agora.toISOString(),
              por: x?.solicitante ?? null,
              acao: "Pedido feito na Central do SharePoint",
              detalhe: `Item ${linha.sharepoint_id} da lista${x?.sharepointStatus ? `, status "${x.sharepointStatus}" na importação` : ""}`,
            };
          })
        );
      if (erroHistorico) console.error("[pastas] histórico da importação:", erroHistorico.message);
    }

    await db().from("pastas_central").update({ lida_ate: lidaAte, erro: null }).eq("id", 1);
    return { lidos: daLista.length, novos, atualizados, pulou: false, erro: null };
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    await db().from("pastas_central").update({ erro: mensagem.slice(0, 500) }).eq("id", 1);
    console.error("[pastas] leitura da Central:", mensagem);
    return { ...vazio, pulou: false, erro: mensagem };
  }
}

/* ------------------------------------------------------------------ telas */

export interface DadosDaLista {
  solicitacoes: Solicitacao[];
  central: EstadoDaCentral;
  ator: AtorPastas;
}

/** Dias de pedidos encerrados (cumpridos e cancelados) que a lista traz. */
const DIAS_ENCERRADOS_CADASTRO = 30;
const DIAS_ENCERRADOS_JURIDICO = 120;

/**
 * A controladoria vê todos os pedidos abertos e os encerrados dos últimos 30 dias; quem pede vê só os seus (abertos e
 * encerrados dos últimos 120 dias), como o "Verificar solicitações" do Power Apps.
 */
export async function listarSolicitacoes(ator: AtorDaSessao): Promise<DadosDaLista> {
  const dias = ator.trata ? DIAS_ENCERRADOS_CADASTRO : DIAS_ENCERRADOS_JURIDICO;
  const desde = new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString();
  const filtroData = `status.in.(${STATUS_ABERTOS.join(",")}),atualizado_em.gte.${desde}`;
  let consulta = db().from("pastas_solicitacoes").select(COLUNAS_LISTA).or(filtroData).order("criado_em", { ascending: false }).limit(3000);
  if (!ator.trata) {
    // Pedidos importados da lista guardam o nome de quem criou; os daqui, o usuário.
    const nome = ator.nome.replace(/[,()*"\\%_]/g, " ").trim();
    consulta = consulta.or(`solicitante_user_id.eq.${ator.userId},solicitante.ilike."${nome}"`);
  }
  const [{ data, error }, central] = await Promise.all([consulta, estadoDaCentral()]);
  if (error) falhou("carregar os pedidos", error);
  return {
    solicitacoes: (data ?? []).map((linha) => paraSolicitacao(linha)),
    central,
    ator: { nome: ator.nome, userId: ator.userId, trata: ator.trata, admin: ator.admin },
  };
}

export interface DetalheDaSolicitacao {
  solicitacao: Solicitacao;
  historico: EventoDaSolicitacao[];
  acoes: AcaoSolicitacao[];
  linkCentral: string | null;
}

async function lerLinha(id: string): Promise<Linha> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PastasError("Pedido não encontrado.", 404);
  const { data, error } = await db().from("pastas_solicitacoes").select(COLUNAS).eq("id", id).maybeSingle();
  if (error) falhou("carregar o pedido", error);
  if (!data) throw new PastasError("Pedido não encontrado.", 404);
  return data;
}

function podeVer(pedido: Solicitacao, ator: AtorPastas): boolean {
  return ator.trata || ehDoSolicitante(pedido, ator);
}

export async function detalheDaSolicitacao(id: string, ator: AtorPastas): Promise<DetalheDaSolicitacao> {
  const pedido = paraSolicitacao(await lerLinha(id));
  if (!podeVer(pedido, ator)) throw new PastasError("Este pedido é de outra pessoa.", 403);
  const { data, error } = await db().from("pastas_historico").select("em, por, acao, detalhe").eq("solicitacao_id", id).order("em").order("id");
  if (error) falhou("carregar o histórico do pedido", error);
  return {
    solicitacao: pedido,
    historico: (data ?? []).map((h) => ({ em: new Date(String(h.em)).toISOString(), por: s(h.por), acao: String(h.acao), detalhe: s(h.detalhe) })),
    acoes: acoesPermitidas(pedido, ator),
    linkCentral: pedido.sharepointId ? linkDoItem(pedido.sharepointId) : null,
  };
}

export class ErroDoFormulario extends PastasError {
  constructor(erros: ErrosDoFormulario) {
    super("Confira os campos destacados.", 400, erros as Record<string, string>);
  }
}

export async function criarSolicitacao(corpo: unknown, ator: AtorPastas): Promise<{ id: string }> {
  const { dados, erros } = lerFormulario(corpo);
  if (Object.keys(erros).length) throw new ErroDoFormulario(erros);
  const agora = new Date().toISOString();
  const { data, error } = await db()
    .from("pastas_solicitacoes")
    .insert({
      ...colunasDoFormulario(dados),
      status: "pendente",
      origem: "orquestra",
      solicitante: ator.nome,
      solicitante_user_id: ator.userId,
      criado_em: agora,
      atualizado_em: agora,
    })
    .select("id")
    .single();
  if (error) falhou("criar o pedido", error);
  await registrar(String(data.id), ator.nome, "Pedido feito no ORQESTRAI");
  return { id: String(data.id) };
}

function textoObrigatorio(valor: unknown, rotulo: string): string {
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (!texto) throw new PastasError(`Escreva ${rotulo}.`, 400);
  if (texto.length > 2000) throw new PastasError(`${rotulo[0]!.toUpperCase()}${rotulo.slice(1)} longo demais.`, 400);
  return texto;
}

const ROTULO_ACAO: Record<AcaoSolicitacao, string> = {
  tirar: "Tirou do robô para seguir à mão",
  concluir: "Abriu no VIOS: vai para o Check",
  devolver: "Devolveu ao jurídico",
  conferir: "Check OK: cumprido",
  apontar: "Encontrei erro no Check: em revisão",
  voltar: "Devolveu do Check para as Pendências",
  cancelar: "Cancelou",
  reabrir: "Reabriu",
  corrigir: "Corrigiu e reenviou",
  editar: "Editou o pedido",
};

/** Uma ação da esteira. Confere o status de partida na gravação: se outra pessoa mexeu antes, avisa (409). */
export async function agir(id: string, corpo: Record<string, unknown>, ator: AtorPastas): Promise<DetalheDaSolicitacao> {
  const acao = corpo.acao as AcaoSolicitacao;
  if (!(acao in STATUS_DA_ACAO)) throw new PastasError("Ação desconhecida.", 400);
  const linha = await lerLinha(id);
  const pedido = paraSolicitacao(linha);
  if (!acoesPermitidas(pedido, ator).includes(acao)) {
    throw new PastasError(`“${ROTULO_ACAO[acao]}” não está disponível: o pedido está “${ROTULO_STATUS[pedido.status]}”.`, 409);
  }
  const agora = new Date().toISOString();
  let mudanca: Linha = {};
  let detalhe: string | null = null;
  switch (acao) {
    case "tirar":
      // Volta às Pendências; a situação no robô diz por quê (e o envio automático não o manda de novo).
      mudanca = {
        status: "pendente",
        robo: { ...(pedido.robo ?? { situacao: "erro" }), situacao: "erro", erro: `Tirado do robô por ${ator.nome} para seguir à mão.` },
      };
      break;
    case "concluir": {
      const link = linkDoVios(typeof corpo.link === "string" ? corpo.link : "", pedido.tipo);
      if (!link) throw new PastasError("Cole o link da pasta (ou da tarefa) no VIOS, ou só o CI da pasta.", 400);
      mudanca = { status: "conferir", link_vios: link, feito_em: agora, feito_por: ator.nome, check_erro: null };
      detalhe = link;
      break;
    }
    case "devolver": {
      const inconsistencia = typeof corpo.inconsistencia === "string" ? corpo.inconsistencia : "";
      if (!(INCONSISTENCIAS as readonly string[]).includes(inconsistencia)) throw new PastasError("Escolha o motivo da devolução.", 400);
      const motivo = textoObrigatorio(corpo.motivo, "o que o jurídico precisa corrigir");
      mudanca = {
        status: "corrigir",
        inconsistencia,
        inconsistencia_motivo: motivo,
        devolvido_em: agora,
        devolvido_por: ator.nome,
      };
      detalhe = `${inconsistencia}: ${motivo}`;
      break;
    }
    case "conferir": {
      const nota = typeof corpo.nota === "string" && corpo.nota.trim() ? corpo.nota.trim().slice(0, 2000) : null;
      mudanca = { status: "cumprido", conferido_em: agora, conferido_por: ator.nome, check_nota: nota };
      detalhe = [pedido.status === "revisar" ? "Corrigido depois do erro apontado" : null, nota].filter(Boolean).join(" · ") || null;
      break;
    }
    case "apontar": {
      const tipo = ERROS_DO_CHECK.find((erro) => erro.valor === corpo.tipo);
      if (!tipo) throw new PastasError("Escolha o tipo do erro.", 400);
      const descricao = textoObrigatorio(corpo.descricao, "o que está errado");
      const erro: ErroDoCheck = { tipo: tipo.valor, descricao, por: ator.nome, em: agora };
      mudanca = { status: "revisar", check_erro: erro };
      detalhe = `${tipo.rotulo}: ${descricao}`;
      break;
    }
    case "voltar": {
      detalhe = textoObrigatorio(corpo.motivo, "o que falta");
      // Nas Pendências, a situação no robô diz o que o Check encontrou (o envio automático não o manda de novo).
      mudanca = {
        status: "pendente",
        ...(pedido.robo ? { robo: { ...pedido.robo, situacao: "erro", erro: `Devolvido pelo Check: ${detalhe}` } } : {}),
      };
      break;
    }
    case "cancelar": {
      const motivo = textoObrigatorio(corpo.motivo, "o motivo do cancelamento");
      mudanca = { status: "cancelado", cancelado_em: agora, cancelado_por: ator.nome, cancelado_motivo: motivo };
      detalhe = motivo;
      break;
    }
    case "reabrir":
      mudanca = { status: "pendente" };
      detalhe = typeof corpo.motivo === "string" && corpo.motivo.trim() ? corpo.motivo.trim() : null;
      break;
    case "corrigir":
    case "editar": {
      const { dados, erros } = lerFormulario(corpo.dados);
      if (Object.keys(erros).length) throw new ErroDoFormulario(erros);
      mudanca = { ...colunasDoFormulario(dados), ...(acao === "corrigir" ? { status: "pendente", corrigido_em: agora } : {}) };
      detalhe = acao === "corrigir" && typeof corpo.resposta === "string" && corpo.resposta.trim() ? corpo.resposta.trim().slice(0, 2000) : null;
      break;
    }
  }
  const { data, error } = await db()
    .from("pastas_solicitacoes")
    .update({ ...mudanca, atualizado_em: agora, sharepoint_pendente_desde: agora })
    .eq("id", id)
    .eq("status", pedido.status)
    .in("status", STATUS_DA_ACAO[acao] as StatusSolicitacao[])
    .select("id");
  if (error) falhou("gravar a ação no pedido", error);
  if (!data?.length) throw new PastasError("Alguém mexeu neste pedido agora há pouco. Feche e abra de novo.", 409);
  await registrar(id, ator.nome, ROTULO_ACAO[acao], detalhe);
  return detalheDaSolicitacao(id, ator);
}

/* ------------------------------------------------------------------ listas do formulário */

let pessoasDoViosGuardadas: { em: number; lista: string[] } | null = null;

/** Responsáveis (Enviar, Revisar, Protocolo): os usuários do VIOS, como o cadastro vai lançar as tarefas. */
async function pessoasDoVios(): Promise<string[]> {
  if (pessoasDoViosGuardadas && Date.now() - pessoasDoViosGuardadas.em < 30 * 60 * 1000) return pessoasDoViosGuardadas.lista;
  const catalogo = await carregarCatalogoProcessos();
  const nomes = new Map<string, string>();
  for (const area of catalogo) for (const usuario of area.usuarios) if (usuario.nome) nomes.set(chavePessoa(usuario.nome), usuario.nome);
  const lista = [...nomes.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  pessoasDoViosGuardadas = { em: Date.now(), lista };
  return lista;
}

export async function listasDoFormulario(): Promise<ListasDoFormulario> {
  const [opcoes, pessoas, usuarios] = await Promise.allSettled([opcoesDaCentral(), pessoasDoVios(), usuariosDoOrquestra()]);
  const daCentral = opcoes.status === "fulfilled" ? opcoes.value : null;
  const nomesDoVios = pessoas.status === "fulfilled" ? pessoas.value : [];
  const nomesDoOrquestra = usuarios.status === "fulfilled" ? usuarios.value.map((u) => u.nome) : [];
  return {
    tiposDeAcao: daCentral?.tiposDeAcao ?? [],
    clientes: daCentral?.clientes ?? [],
    departamentos: daCentral?.departamentos ?? [...DEPARTAMENTOS],
    areas: daCentral?.areas ?? [...AREAS],
    pessoas: nomesDoVios.length ? nomesDoVios : [...new Set(nomesDoOrquestra)].sort((a, b) => a.localeCompare(b, "pt-BR")),
    inconsistencias: [...INCONSISTENCIAS],
    daCentral: Boolean(daCentral),
  };
}
