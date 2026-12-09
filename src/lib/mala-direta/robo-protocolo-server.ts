import "server-only";

import { randomUUID } from "node:crypto";
import { lerLoteRow, type ItemRow } from "./lotes-server";
import { ehEprocDoTjsp, nomeDoComprovante } from "./regras";
import { sondagemQueCabe } from "./robo-server";
import { MalaDiretaError, db, falhou, registrar, subirNoBucket, texto, urlAssinada } from "./server";
import { concluirSePronto, enviarComprovante } from "./sharepoint-server";
import type { ModoDoProtocolo } from "./tipos";

/**
 * O lado do Orquestra do protocolo pelo robô (fase 2). Duas filas, uma por robô: a do Jus.br (robo-mala-direta) e a do
 * eproc do TJSP (robo-autos-eproc-tjsp, que já entra no eproc com o login do advogado; um login por tribunal). O robô
 * diz a sua no pedido ({ sistema }); sem ela, é o do Jus.br. O robô só pega o que a controladoria mandou (fila),
 * um processo por vez, e conta cada passo: o id do rascunho assim que ele existe (para nunca protocolar duas vezes:
 * na volta, o robô confere a situação desse rascunho antes de tudo), o rascunho pronto, o protocolo com o recibo, ou
 * o erro. Mesmas regras de acesso da sondagem: só o token do robô (exigirRobo).
 */

/** Um processo pego por um robô só volta à fila depois disso (o robô caiu no meio). */
const RESERVA_MS = 30 * 60_000;
/** Falhas passageiras (rede, sessão) seguidas antes de o processo virar "erro". */
const TENTATIVAS = 3;
/** O recibo vem em base64 no corpo; a Vercel aceita até ~4,5 MB por pedido. */
const LIMITE_RECIBO_BYTES = 3 * 1024 * 1024;

export interface ArquivoParaORobo {
  nome: string;
  /** Link assinado (10 min) para o robô baixar o PDF. */
  url: string;
}

/** A fila de cada robô: o do Jus.br, ou o do eproc do TJSP. */
export type SistemaDoProtocolo = "jusbr" | "eproc:TJSP";

/** O tribunal da consulta ao Jus.br guardada no processo ("TJSP"…). */
export function tribunalDaSondagem(item: Pick<ItemRow, "jusbr_sondagem">): string | null {
  const tribunal = item.jusbr_sondagem?.tribunal;
  return typeof tribunal === "string" && tribunal.trim() ? tribunal.trim() : null;
}

function ehDoEproc(item: Pick<ItemRow, "jusbr_situacao" | "jusbr_sondagem">): boolean {
  return ehEprocDoTjsp(item.jusbr_situacao, tribunalDaSondagem(item));
}

export interface ProtocoloParaORobo {
  id: string;
  /** Por onde protocolar: Jus.br ou eproc do TJSP (o robô confere que é a fila dele). */
  sistema: SistemaDoProtocolo;
  /** O que a consulta ao Jus.br disse (grau e sistema do tribunal: no eproc, a instalação onde procurar). */
  ficha: { tribunal: string | null; grau: string | null; sistema: string | null; orgao: string | null } | null;
  loteId: string;
  numeroLote: number;
  cnj: string;
  modo: ModoDoProtocolo;
  /** Rascunho já criado numa volta anterior: o robô confere a situação dele antes de criar outro. */
  peticaoIdJusbr: string | null;
  tipo: string;
  modeloNome: string;
  clientePeca: string | null;
  peca: ArquivoParaORobo;
  anexos: ArquivoParaORobo[];
  tentativas: number;
}

function reservaVencida(): string {
  return new Date(Date.now() - RESERVA_MS).toISOString();
}

/** O que está na fila ou ficou com um robô que caiu (reserva vencida). */
function filtroDaFila(): string {
  const limite = reservaVencida();
  return `protocolo_status.eq.fila,and(protocolo_status.eq.protocolando,or(protocolo_reservado_em.is.null,protocolo_reservado_em.lt."${limite}"))`;
}

/** O próximo processo para o robô, já reservado para ele. { robo } → { item } (null: fila vazia). */
export async function proximoProtocolo(corpo: Record<string, unknown>): Promise<{ item: ProtocoloParaORobo | null }> {
  const robo = texto(corpo.robo, 80) || "robô";
  const sistema: SistemaDoProtocolo = texto(corpo.sistema, 20) === "eproc:TJSP" ? "eproc:TJSP" : "jusbr";
  // Só malas com a pasta no SharePoint: o comprovante do robô vai para a subpasta do processo.
  const { data: validados, error: erroLotes } = await db().from("mala_direta_lotes").select("id, sharepoint").eq("status", "validado").limit(200);
  if (erroLotes) falhou("ler as malas diretas", erroLotes);
  const lotes = (validados ?? []).filter((l) => Boolean((l.sharepoint as { pastaId?: string } | null)?.pastaId));
  if (!lotes.length) return { item: null };
  const consulta = db()
    .from("mala_direta_itens")
    .select("id")
    .in("lote_id", lotes.map((l) => l.id as string))
    .or(filtroDaFila());
  // eproc do TJSP: só o robô do eproc. Jus.br: o resto, depois da consulta ao Jus.br (sem ela, não se sabe se o
  // processo termina no eproc; a consulta sai em poucos minutos).
  const doSistema =
    sistema === "eproc:TJSP"
      ? consulta.eq("jusbr_situacao", "eproc").eq("jusbr_sondagem->>tribunal", "TJSP")
      : consulta.not("jusbr_situacao", "is", null).or("jusbr_situacao.neq.eproc,jusbr_sondagem->>tribunal.neq.TJSP,jusbr_sondagem->>tribunal.is.null");
  const { data: candidatos, error } = await doSistema.order("atualizado_em").limit(1);
  if (error) falhou("ler a fila do robô", error);
  const candidato = candidatos?.[0];
  if (!candidato) return { item: null };
  // A reserva confere de novo a condição: o que outro robô pegou no meio do caminho não volta.
  const { data: reservados, error: erroReserva } = await db()
    .from("mala_direta_itens")
    .update({ protocolo_status: "protocolando", protocolo_reservado_em: new Date().toISOString(), protocolo_robo: robo })
    .eq("id", candidato.id as string)
    .or(filtroDaFila())
    .select("*");
  if (erroReserva) falhou("reservar o processo para o robô", erroReserva);
  const item = (reservados?.[0] ?? null) as ItemRow | null;
  if (!item) return { item: null };
  try {
    return { item: await paraORobo(item) };
  } catch (erro) {
    // Sem a peça ou o CNJ, o robô não teria o que fazer: o processo vira "erro" com o motivo.
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    await db().from("mala_direta_itens").update({ protocolo_status: "erro", protocolo_erro: mensagem, protocolo_reservado_em: null }).eq("id", item.id);
    await registrar(item.lote_id, sistema === "eproc:TJSP" ? "Robô do eproc" : "Robô do Jus.br", "Protocolo não começou", mensagem, item.id);
    return { item: null };
  }
}

async function paraORobo(item: ItemRow): Promise<ProtocoloParaORobo> {
  const lote = await lerLoteRow(item.lote_id);
  if (!item.cnj) throw new MalaDiretaError("O processo não tem CNJ.", 409);
  if (!item.peca_path) throw new MalaDiretaError("A peça ainda não foi gerada.", 409);
  const anexos = Array.isArray(lote.anexos) ? lote.anexos : [];
  const s = item.jusbr_sondagem ?? {};
  const campo = (valor: unknown) => (typeof valor === "string" && valor.trim() ? valor.trim() : null);
  return {
    id: item.id,
    sistema: ehDoEproc(item) ? "eproc:TJSP" : "jusbr",
    ficha: item.jusbr_situacao ? { tribunal: campo(s.tribunal), grau: campo(s.grau), sistema: campo(s.sistema), orgao: campo(s.orgao) } : null,
    loteId: lote.id,
    numeroLote: Number(lote.numero),
    cnj: item.cnj,
    modo: item.protocolo_modo === "rascunho" ? "rascunho" : "protocolar",
    peticaoIdJusbr: item.peticao_id_jusbr,
    tipo: lote.tipo,
    modeloNome: lote.modelo_nome,
    clientePeca: item.cliente_peca,
    peca: { nome: `${item.cnj}.pdf`, url: await urlAssinada(item.peca_path) },
    anexos: await Promise.all(anexos.map(async (a) => ({ nome: a.nome, url: await urlAssinada(a.path) }))),
    tentativas: item.tentativas,
  };
}

type Etapa = "rascunho_criado" | "rascunho" | "protocolada" | "adiar" | "erro";
const ETAPAS: Etapa[] = ["rascunho_criado", "rascunho", "protocolada", "adiar", "erro"];

function detalheValido(valor: unknown): Record<string, unknown> {
  return valor && typeof valor === "object" && !Array.isArray(valor) ? sondagemQueCabe(valor as Record<string, unknown>) : {};
}

/**
 * O robô conta um passo: { robo, id, etapa, peticaoId?, numero?, protocoladoEm?, recibo? (PDF em base64), mensagem?,
 * detalhe? }. Etapas: rascunho_criado (só o id, logo que existe) · rascunho (montado e parado: modo rascunho, ou o tribunal pede um formulário que o robô não preenche) · protocolada
 * (número e recibo) · adiar (falha passageira: volta à fila depois da reserva; na 3ª vira erro) · erro.
 */
export async function gravarProtocolo(corpo: Record<string, unknown>): Promise<{ status: string }> {
  const robo = texto(corpo.robo, 80) || "robô";
  const id = texto(corpo.id, 40);
  const etapa = texto(corpo.etapa, 20) as Etapa;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new MalaDiretaError("Processo sem id.", 400);
  if (!ETAPAS.includes(etapa)) throw new MalaDiretaError(`Etapa desconhecida: ${etapa}.`, 400);
  const { data, error } = await db().from("mala_direta_itens").select("*").eq("id", id).maybeSingle();
  if (error) falhou("ler o processo", error);
  const item = data as ItemRow | null;
  if (!item) throw new MalaDiretaError("Processo não encontrado.", 404);
  if (item.protocolo_status !== "protocolando") throw new MalaDiretaError(`O processo não está com o robô (está como "${item.protocolo_status}").`, 409);

  const agora = new Date().toISOString();
  const peticaoId = texto(corpo.peticaoId, 80) || item.peticao_id_jusbr;
  const mensagem = texto(corpo.mensagem, 600);
  const detalhe = { ...(item.protocolo_detalhe ?? {}), ...detalheValido(corpo.detalhe), ultimaEtapa: etapa, em: agora, robo };
  const base = { peticao_id_jusbr: peticaoId, protocolo_detalhe: detalhe, protocolo_robo: robo, atualizado_em: agora };
  const doEproc = ehDoEproc(item);
  const quem = doEproc ? "Robô do eproc" : "Robô do Jus.br";
  const processo = item.cnj ?? item.ci ?? "";

  const atualizar = async (campos: Record<string, unknown>) => {
    const { error: erro } = await db().from("mala_direta_itens").update({ ...base, ...campos }).eq("id", id).eq("protocolo_status", "protocolando");
    if (erro) falhou("gravar o passo do robô", erro);
  };

  switch (etapa) {
    case "rascunho_criado": {
      if (!peticaoId) throw new MalaDiretaError("Mande o id do rascunho.", 400);
      // A reserva recomeça: o robô está trabalhando neste processo.
      await atualizar({ protocolo_reservado_em: agora });
      return { status: "protocolando" };
    }
    case "rascunho": {
      if (!peticaoId) throw new MalaDiretaError("Mande o id do rascunho.", 400);
      // Com mensagem: o robô parou no rascunho por um motivo (ex.: o tribunal pede um formulário que ele não preenche).
      await atualizar({ protocolo_status: "rascunho", protocolo_reservado_em: null, protocolo_erro: mensagem || null });
      await registrar(item.lote_id, quem, "Rascunho montado no Jus.br", `${processo}: petição ${peticaoId}, pronta para conferir e protocolar no portal.${mensagem ? ` ${mensagem}` : ""}`, id);
      return { status: "rascunho" };
    }
    case "protocolada": {
      const numero = texto(corpo.numero, 80);
      if (!numero) throw new MalaDiretaError("Mande o número do protocolo.", 400);
      const protocoladoEm = texto(corpo.protocoladoEm, 40);
      let reciboPath: string | null = null;
      let bytes: Uint8Array | null = null;
      const recibo = texto(corpo.recibo, LIMITE_RECIBO_BYTES * 2);
      if (recibo) {
        bytes = new Uint8Array(Buffer.from(recibo, "base64"));
        if (bytes.length > LIMITE_RECIBO_BYTES || !Buffer.from(bytes.subarray(0, 5)).toString("latin1").startsWith("%PDF")) {
          throw new MalaDiretaError("O recibo não é um PDF válido.", 400);
        }
        reciboPath = `comprovantes/${randomUUID()}/${nomeDoComprovante(numero)}`;
        await subirNoBucket(reciboPath, bytes, "application/pdf");
      }
      const campos = {
        protocolo_status: "protocolada",
        protocolo_numero: numero,
        protocolo_em: protocoladoEm && !Number.isNaN(Date.parse(protocoladoEm)) ? new Date(protocoladoEm).toISOString() : agora,
        protocolo_por: quem,
        protocolo_erro: reciboPath
          ? null
          : doEproc
            ? "O comprovante não veio do eproc: baixe no evento do processo e registre o comprovante."
            : "O recibo não veio do Jus.br: baixe em Minhas petições e registre o comprovante.",
        protocolo_reservado_em: null,
        ...(reciboPath ? { recibo_path: reciboPath } : {}),
      };
      await atualizar(campos);
      await registrar(item.lote_id, quem, "Protocolo pelo robô", `${processo}: ${numero}${reciboPath ? "" : " (sem o recibo)"}`, id);
      if (bytes && reciboPath) {
        const lote = await lerLoteRow(item.lote_id);
        const atualizado = await enviarComprovante(lote, { ...item, ...base, ...campos, recibo_path: reciboPath } as ItemRow, bytes).catch((e: unknown) => {
          console.error("[mala-direta] comprovante do robô ao SharePoint:", e);
          return null;
        });
        if (!atualizado || atualizado.sharepoint_erro) {
          await registrar(item.lote_id, "Orquestra", "Comprovante não foi ao SharePoint", atualizado?.sharepoint_erro ?? "erro ao enviar", id);
        }
        await concluirSePronto(item.lote_id);
      }
      return { status: "protocolada" };
    }
    case "adiar": {
      const tentativas = item.tentativas + 1;
      if (tentativas >= TENTATIVAS) {
        await atualizar({ protocolo_status: "erro", protocolo_erro: mensagem || "O robô não conseguiu terminar.", tentativas, protocolo_reservado_em: null });
        await registrar(item.lote_id, quem, "Protocolo com erro", `${processo}: ${mensagem} (${tentativas} tentativas)`, id);
        return { status: "erro" };
      }
      // A reserva fica com a hora de agora: o processo volta à fila quando ela vencer.
      await atualizar({ protocolo_erro: mensagem || null, tentativas, protocolo_reservado_em: agora });
      return { status: "protocolando" };
    }
    case "erro": {
      await atualizar({ protocolo_status: "erro", protocolo_erro: mensagem || "Erro no robô.", tentativas: item.tentativas + 1, protocolo_reservado_em: null });
      await registrar(item.lote_id, quem, "Protocolo com erro", `${processo}: ${mensagem}`, id);
      return { status: "erro" };
    }
  }
}
