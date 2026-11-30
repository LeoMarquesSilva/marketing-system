import "server-only";

import { carregarCatalogoProcessos } from "@/lib/vistagem/sama";
import { atualizarItem, criarItem, itensMudadosDesde, linkDoItem, opcoesDaCentral, pessoasDoSite } from "./central-server";
import {
  STATUS_DA_ACAO,
  acoesPermitidas,
  chavePessoa,
  daCentral,
  ehDoSolicitante,
  lerFormulario,
  linkDoVios,
  paraCentral,
  usuarioDoEmail,
  type DaCentral,
  type ErrosDoFormulario,
} from "./regras";
import { db, falhou, PastasError, type AtorDaSessao } from "./server";
import {
  AREAS,
  DEPARTAMENTOS,
  INCONSISTENCIAS,
  ROTULO_STATUS,
  STATUS_ABERTOS,
  type AcaoSolicitacao,
  type AtorPastas,
  type DadosDaSolicitacao,
  type EstadoDaCentral,
  type EventoDaSolicitacao,
  type ListasDoFormulario,
  type Solicitacao,
  type StatusSolicitacao,
} from "./tipos";

/* ------------------------------------------------------------------ linhas do banco */

type Linha = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
const quando = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);

/** Sem a observação, que pode ter a publicação inteira: a lista não precisa dela (o detalhe lê). */
const COLUNAS_LISTA =
  "id, tipo, status, origem, processo, descricao, departamento, area, tipo_acao, cliente, demanda_risco, enviar_responsavel, enviar_data, revisar_responsavel, revisar_data, protocolo_responsavel, protocolo_data, solicitante, solicitante_user_id, assumido_por, assumido_em, inconsistencia, inconsistencia_motivo, devolvido_em, devolvido_por, corrigido_em, link_vios, feito_em, feito_por, conferido_em, conferido_por, cancelado_em, cancelado_por, cancelado_motivo, sharepoint_id, sharepoint_status, sharepoint_modificado_em, sharepoint_pendente_desde, sharepoint_erro, sharepoint_anexos, criado_em, atualizado_em";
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
    sharepointPendente: Boolean(l.sharepoint_pendente_desde),
    sharepointAnexos: Boolean(l.sharepoint_anexos),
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
  const [{ data, error }, pendentes] = await Promise.all([
    db().from("pastas_central").select("lida_em, erro, gravar").eq("id", 1).maybeSingle(),
    db().from("pastas_solicitacoes").select("id", { count: "exact", head: true }).not("sharepoint_pendente_desde", "is", null),
  ]);
  if (error) falhou("ler o estado da Central", error);
  return { lidaEm: s(data?.lida_em), erro: s(data?.erro), gravar: data?.gravar === true, pendentes: pendentes.count ?? 0 };
}

export async function mudarGravacao(ligar: boolean, ator: AtorPastas): Promise<EstadoDaCentral> {
  if (!ator.admin) throw new PastasError("Só administradores ligam ou desligam a gravação na Central.", 403);
  const { error } = await db()
    .from("pastas_central")
    .update({ gravar: ligar, gravar_mudado_por: ator.nome, gravar_mudado_em: new Date().toISOString() })
    .eq("id", 1);
  if (error) falhou("mudar a gravação na Central", error);
  return estadoDaCentral();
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
  enviados: number;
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
 * Depois, grava na lista o que estiver pendente (se a gravação estiver ligada).
 */
export async function sincronizarComCentral({ forcar = false }: { forcar?: boolean } = {}): Promise<ResultadoDaLeitura> {
  const vazio: ResultadoDaLeitura = { lidos: 0, novos: 0, atualizados: 0, enviados: 0, pulou: true, erro: null };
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
    const enviados = await enviarParaCentral();
    return { lidos: daLista.length, novos, atualizados, enviados, pulou: false, erro: null };
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    await db().from("pastas_central").update({ erro: mensagem.slice(0, 500) }).eq("id", 1);
    console.error("[pastas] leitura da Central:", mensagem);
    return { ...vazio, pulou: false, erro: mensagem };
  }
}

/* ------------------------------------------------------------------ gravação na lista */

/**
 * Grava na lista o que mudou aqui (`ids`, ou todos os pendentes): cria o item do pedido feito no Orquestra e devolve o
 * andamento (status, quem assumiu, link, devolução). Com a gravação desligada, os pendentes esperam. Devolve quantos foram.
 */
export async function enviarParaCentral(ids?: string[]): Promise<number> {
  const { data: estado } = await db().from("pastas_central").select("gravar").eq("id", 1).maybeSingle();
  if (estado?.gravar !== true) return 0;
  let consulta = db().from("pastas_solicitacoes").select(COLUNAS).not("sharepoint_pendente_desde", "is", null).order("sharepoint_pendente_desde").limit(25);
  if (ids?.length) consulta = consulta.in("id", ids);
  const { data, error } = await consulta;
  if (error) falhou("ler o que falta gravar na Central", error);
  if (!data?.length) return 0;
  const [pessoas, opcoes] = await Promise.all([pessoasDoSite(), opcoesDaCentral().catch(() => null)]);
  const tiposDeAcao = opcoes?.tiposDeAcao.length ? new Set(opcoes.tiposDeAcao) : null;
  let enviados = 0;
  for (const linha of data) {
    const agora = new Date();
    // Reserva: duas gravações ao mesmo tempo criariam o item duas vezes na lista.
    const { data: reservada } = await db()
      .from("pastas_solicitacoes")
      .update({ sharepoint_enviando_em: agora.toISOString() })
      .eq("id", linha.id)
      .or(`sharepoint_enviando_em.is.null,sharepoint_enviando_em.lt.${new Date(agora.getTime() - 2 * 60 * 1000).toISOString()}`)
      .select("id");
    if (!reservada?.length) continue;
    const pedido = paraSolicitacao(linha);
    const campos = paraCentral(pedido, { lookupId: (nome) => pessoas.idDe(nome), tiposDeAcao, agora: agora.toISOString() });
    try {
      const gravado = pedido.sharepointId ? { id: pedido.sharepointId, ...(await atualizarItem(pedido.sharepointId, campos)) } : await criarItem(campos);
      const { error: erroFim } = await db()
        .from("pastas_solicitacoes")
        .update({
          sharepoint_id: gravado.id,
          sharepoint_status: typeof campos.Status === "string" ? campos.Status : pedido.sharepointStatus,
          sharepoint_modificado_em: gravado.modificadoEm ?? agora.toISOString(),
          sharepoint_erro: null,
          sharepoint_enviando_em: null,
        })
        .eq("id", linha.id);
      if (erroFim) throw new Error(erroFim.message);
      // Outra mudança feita no meio da gravação continua pendente (o marcador dela é mais novo).
      await db().from("pastas_solicitacoes").update({ sharepoint_pendente_desde: null }).eq("id", linha.id).eq("sharepoint_pendente_desde", linha.sharepoint_pendente_desde);
      if (!pedido.sharepointId) await registrar(pedido.id, null, "Gravado na Central do SharePoint", `Item ${gravado.id} da lista`);
      enviados++;
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : String(erro);
      console.error(`[pastas] gravar ${pedido.id} na Central:`, mensagem);
      await db().from("pastas_solicitacoes").update({ sharepoint_erro: mensagem.slice(0, 500), sharepoint_enviando_em: null }).eq("id", linha.id);
    }
  }
  return enviados;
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
 * O cadastro vê todos os pedidos abertos e os encerrados dos últimos 30 dias; quem pede vê só os seus (abertos e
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
      sharepoint_pendente_desde: agora,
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
  assumir: "Assumiu",
  soltar: "Soltou o pedido",
  concluir: "Abriu no VIOS: a conferir",
  devolver: "Devolveu ao jurídico",
  conferir: "Conferiu: cumprido",
  voltar: "Voltou para o cadastro",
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
    case "assumir":
      mudanca = { assumido_por: ator.nome, assumido_em: agora };
      detalhe = pedido.assumidoPor ? `Estava com ${pedido.assumidoPor}` : null;
      break;
    case "soltar":
      mudanca = { assumido_por: null, assumido_em: null };
      break;
    case "concluir": {
      const link = linkDoVios(typeof corpo.link === "string" ? corpo.link : "", pedido.tipo);
      if (!link) throw new PastasError("Cole o link da pasta (ou da tarefa) no VIOS, ou só o CI da pasta.", 400);
      mudanca = {
        status: "conferir",
        link_vios: link,
        feito_em: agora,
        feito_por: ator.nome,
        ...(pedido.assumidoPor ? {} : { assumido_por: ator.nome, assumido_em: agora }),
      };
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
        ...(pedido.assumidoPor ? {} : { assumido_por: ator.nome, assumido_em: agora }),
      };
      detalhe = `${inconsistencia}: ${motivo}`;
      break;
    }
    case "conferir":
      mudanca = { status: "cumprido", conferido_em: agora, conferido_por: ator.nome };
      break;
    case "voltar":
      detalhe = textoObrigatorio(corpo.motivo, "o que falta");
      mudanca = { status: "pendente" };
      break;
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
