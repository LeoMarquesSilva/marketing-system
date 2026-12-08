import "server-only";

import { timingSafeEqual } from "node:crypto";
import { MalaDiretaError, db, falhou, subirNoBucket, texto } from "./server";
import { SITUACOES_JUSBR, type SituacaoJusbr } from "./tipos";

/**
 * O lado do Orquestra da sondagem do Jus.br (robos/autos, serviço do Jus.br). O robô entra no portal com a sessão do
 * advogado e só LÊ: a ficha do processo e os dados que o portal usa para montar o rascunho. Ele fala só com estas
 * rotas, com o mesmo token do robô de autos (ROBO_AUTOS_TOKEN); não recebe a chave do banco.
 */

export function exigirRobo(request: Request): void {
  const esperado = process.env.ROBO_AUTOS_TOKEN?.trim() ?? "";
  if (esperado.length < 24) throw new MalaDiretaError("O robô não está habilitado neste ambiente (ROBO_AUTOS_TOKEN).", 503);
  const recebido = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const [a, b] = [Buffer.from(recebido), Buffer.from(esperado)];
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new MalaDiretaError("Não autorizado.", 401);
}

/** Malas diretas cujos processos o robô consulta: da conferência até o protocolo. */
const STATUS_QUE_SONDAM = ["conferencia", "validacao", "validado"];
/** Um processo entregue a um robô só volta à fila depois disso (o robô caiu no meio). */
const RESERVA_MS = 15 * 60_000;
const POR_VEZ = 5;
/** Erros seguidos na consulta de um processo antes de desistir dele (fica "consulta falhou" na tela). */
const TENTATIVAS = 3;
/** O JSON de uma sondagem não passa disso no banco. */
const LIMITE_JSON = 40_000;

export interface ProcessoParaSondar {
  id: string;
  cnj: string;
}

/**
 * Até 5 processos para o robô consultar no Jus.br, já reservados para ele (dois robôs não pegam o mesmo). Vale todo
 * processo com CNJ que ainda pode receber (inclusive os da rota manual: a sondagem diz se o Jus.br atende).
 */
export async function proximasSondagens(corpo: Record<string, unknown>): Promise<{ itens: ProcessoParaSondar[] }> {
  const robo = texto(corpo.robo, 80) || "robô";
  const { data: lotes, error: erroLotes } = await db().from("mala_direta_lotes").select("id").in("status", STATUS_QUE_SONDAM).order("criado_em").limit(50);
  if (erroLotes) falhou("ler as malas diretas", erroLotes);
  if (!lotes?.length) return { itens: [] };
  const limite = `jusbr_reservado_em.is.null,jusbr_reservado_em.lt."${new Date(Date.now() - RESERVA_MS).toISOString()}"`;
  const { data: candidatos, error } = await db()
    .from("mala_direta_itens")
    .select("id")
    .in("lote_id", lotes.map((l) => l.id as string))
    .is("jusbr_sondado_em", null)
    .not("cnj", "is", null)
    .neq("decisao", "nao_recebe")
    .or(limite)
    .order("lote_id")
    .order("cnj")
    .limit(POR_VEZ);
  if (error) falhou("ler os processos a consultar no Jus.br", error);
  if (!candidatos?.length) return { itens: [] };
  // A reserva confere de novo a condição: o que outro robô pegou no meio do caminho não volta.
  const { data: reservados, error: erroReserva } = await db()
    .from("mala_direta_itens")
    .update({ jusbr_reservado_em: new Date().toISOString(), jusbr_robo: robo })
    .in("id", candidatos.map((c) => c.id as string))
    .is("jusbr_sondado_em", null)
    .or(limite)
    .select("id, cnj");
  if (erroReserva) falhou("reservar os processos para o robô", erroReserva);
  return { itens: (reservados ?? []).filter((r) => typeof r.cnj === "string").map((r) => ({ id: r.id as string, cnj: r.cnj as string })) };
}

/** Tira do JSON o que pesa (listas longas) até caber no limite; o resumo (tribunal, grau, órgão…) sempre fica. */
export function sondagemQueCabe(sondagem: Record<string, unknown>, limite = LIMITE_JSON): Record<string, unknown> {
  if (JSON.stringify(sondagem).length <= limite) return sondagem;
  const enxuta: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(sondagem)) {
    enxuta[chave] = Array.isArray(valor) ? valor.slice(0, 5) : valor;
  }
  if (JSON.stringify(enxuta).length <= limite) return { ...enxuta, cortado: true };
  const resto = { ...enxuta };
  delete resto.peticao;
  delete resto.fases;
  return { ...resto, cortado: true };
}

interface ResultadoDoRobo {
  id: string;
  situacao: SituacaoJusbr;
  sondagem: Record<string, unknown>;
}

function lerResultados(entrada: unknown): ResultadoDoRobo[] {
  if (!Array.isArray(entrada)) throw new MalaDiretaError("Mande { resultados: [...] }.", 400);
  return entrada.slice(0, 20).map((r) => {
    const item = (r ?? {}) as Record<string, unknown>;
    const id = texto(item.id, 40);
    const situacao = texto(item.situacao, 20) as SituacaoJusbr;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new MalaDiretaError("Processo sem id.", 400);
    if (!SITUACOES_JUSBR.includes(situacao)) throw new MalaDiretaError(`Situação desconhecida: ${situacao}.`, 400);
    const sondagem = item.sondagem && typeof item.sondagem === "object" && !Array.isArray(item.sondagem) ? (item.sondagem as Record<string, unknown>) : {};
    return { id, situacao, sondagem };
  });
}

/**
 * Grava o que o robô viu. "erro" volta para a fila (depois da reserva) até 3 vezes; aí fica como "consulta falhou".
 * { robo, resultados: [{ id, situacao, sondagem }], catalogo? } — o catálogo de tipos de documento do portal vai ao
 * bucket (jusbr/tipos-documento.json), para o protocolo escolher o tipo da petição e dos anexos.
 * `tribunais` (o mapa dos tribunais, uma vez por semana): o que cada tribunal pede na petição intercorrente, para a
 * controladoria ver antes de protocolar; vai ao bucket (jusbr/tribunais.json).
 */
export async function gravarSondagens(corpo: Record<string, unknown>): Promise<{ gravados: number }> {
  const robo = texto(corpo.robo, 80) || "robô";
  const resultados = lerResultados(corpo.resultados);
  const agora = new Date().toISOString();
  let gravados = 0;
  for (const r of resultados) {
    let tentativas = 0;
    if (r.situacao === "erro") {
      const { data } = await db().from("mala_direta_itens").select("jusbr_sondagem").eq("id", r.id).maybeSingle();
      tentativas = Number((data?.jusbr_sondagem as Record<string, unknown> | null)?.tentativas ?? 0) + 1;
    }
    const desiste = r.situacao !== "erro" || tentativas >= TENTATIVAS;
    const { error } = await db()
      .from("mala_direta_itens")
      .update({
        jusbr_situacao: r.situacao,
        jusbr_sondagem: sondagemQueCabe({ ...r.sondagem, ...(r.situacao === "erro" ? { tentativas } : {}) }),
        jusbr_sondado_em: desiste ? agora : null,
        // Erro com tentativa sobrando: a reserva fica e o processo volta à fila quando ela vencer.
        jusbr_reservado_em: desiste ? null : agora,
        jusbr_robo: robo,
        atualizado_em: agora,
      })
      .eq("id", r.id);
    if (error) falhou("gravar a consulta do Jus.br", error);
    gravados++;
  }
  if (Array.isArray(corpo.catalogo) && corpo.catalogo.length) {
    const json = JSON.stringify({ atualizadoEm: agora, robo, tipos: corpo.catalogo.slice(0, 3000) });
    if (json.length <= 2_000_000) await subirNoBucket("jusbr/tipos-documento.json", new TextEncoder().encode(json), "application/json");
  }
  const mapa = corpo.tribunais && typeof corpo.tribunais === "object" && !Array.isArray(corpo.tribunais) ? (corpo.tribunais as Record<string, unknown>) : null;
  if (mapa && Array.isArray(mapa.tribunais) && mapa.tribunais.length) {
    const json = JSON.stringify({ ...mapa, robo, recebidoEm: agora });
    if (json.length > 4_500_000) throw new MalaDiretaError("O mapa dos tribunais passou de 4,5 MB.", 413);
    await subirNoBucket("jusbr/tribunais.json", new TextEncoder().encode(json), "application/json");
  }
  return { gravados };
}

/** A controladoria pede para consultar de novo (ex.: o tribunal estava fora do ar). */
export async function sondarDeNovo(loteId: string, itemIds: string[] | null): Promise<number> {
  let consulta = db()
    .from("mala_direta_itens")
    .update({ jusbr_situacao: null, jusbr_sondagem: null, jusbr_sondado_em: null, jusbr_reservado_em: null })
    .eq("lote_id", loteId);
  if (itemIds?.length) consulta = consulta.in("id", itemIds);
  const { data, error } = await consulta.select("id");
  if (error) falhou("pedir a consulta de novo", error);
  return data?.length ?? 0;
}
