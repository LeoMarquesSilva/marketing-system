import "server-only";

import { tokenGraph } from "@/lib/vistagem/sharepoint";
import { local } from "./agenda";
import { tribunalDoCnj } from "./conferencia-vios";
import { pastasPorCnj } from "./pastas-server";
import { ehPrevia, instanteDoGraph, previaDoCliente, processoDaPrevia, type EventoDaAgenda } from "./previas";
import { carregarAudiencias, carregarPessoas, db, falhou, registrarHistorico } from "./server";
import { ROTULO_TIPO } from "./tipos";

const GRAPH = "https://graph.microsoft.com/v1.0";
/** Quantos dias à frente a leitura olha nas agendas. */
const DIAS = 30;
const CAMPOS = "iCalUId,subject,bodyPreview,start,end,isCancelled,isOnlineMeeting,onlineMeeting,organizer";

export interface ResumoPrevias {
  agendas: number;
  previas: number;
  novas: number;
  atualizadas: number;
  canceladas: number;
  /** Prévias que não deu para ligar a um processo (sem CNJ e sem reclamante com audiência). */
  semProcesso: string[];
  erros: string[];
}

async function eventosDaAgenda(token: string, email: string, de: string, ate: string): Promise<EventoDaAgenda[]> {
  const eventos: EventoDaAgenda[] = [];
  let url: string | null =
    `${GRAPH}/users/${encodeURIComponent(email)}/calendarView?startDateTime=${de}&endDateTime=${ate}&$select=${CAMPOS}&$top=200`;
  while (url) {
    const resposta: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Prefer: 'outlook.timezone="UTC"' }, cache: "no-store" });
    const corpo = (await resposta.json().catch(() => null)) as { value?: EventoDaAgenda[]; "@odata.nextLink"?: string; error?: { message?: string } } | null;
    if (!resposta.ok) throw new Error(`Graph ${resposta.status}: ${String(corpo?.error?.message ?? "").slice(0, 160)}`);
    eventos.push(...(corpo?.value ?? []));
    url = corpo?.["@odata.nextLink"] ?? null;
  }
  return eventos;
}

const hora = (iso: string) => `${local(iso).dia.slice(8, 10)}/${local(iso).dia.slice(5, 7)}/${local(iso).dia.slice(0, 4)} ${local(iso).hora}`;

/**
 * Lê nas agendas do Outlook da equipe da pauta (quem faz audiência) as prévias dos próximos 30 dias e põe na pauta como
 * "Prévia", com a dupla da audiência ligada. A mesma reunião aparece na agenda de várias pessoas: vale uma só (iCalUId).
 * Prévia que muda de horário é acertada; a que some de todas as agendas é cancelada (só quando todas foram lidas).
 */
export async function lerPreviasDoOutlook(agora = new Date()): Promise<ResumoPrevias> {
  const de = agora.toISOString();
  const ate = new Date(agora.getTime() + DIAS * 24 * 60 * 60 * 1000).toISOString();
  const resumo: ResumoPrevias = { agendas: 0, previas: 0, novas: 0, atualizadas: 0, canceladas: 0, semProcesso: [], erros: [] };
  const { data: leitura } = await db().from("aud_leituras").insert({ fonte: "outlook", origem: "rotina" }).select("id").single();
  try {
    const pessoas = (await carregarPessoas()).filter((p) => p.ativo && p.fazAudiencia && p.email);
    const token = await tokenGraph();
    const previas = new Map<string, EventoDaAgenda>();
    for (const pessoa of pessoas) {
      try {
        for (const evento of await eventosDaAgenda(token, pessoa.email!, de, ate))
          if (evento.iCalUId && !evento.isCancelled && ehPrevia(evento.subject) && previaDoCliente(evento)) previas.set(evento.iCalUId, evento);
        resumo.agendas += 1;
      } catch (erro) {
        resumo.erros.push(`${pessoa.nomeCurto}: ${erro instanceof Error ? erro.message : String(erro)}`);
      }
    }
    resumo.previas = previas.size;

    const pauta = await carregarAudiencias(new Date(agora.getTime() - 24 * 60 * 60 * 1000).toISOString(), new Date(Date.parse(ate) + DIAS * 24 * 60 * 60 * 1000).toISOString());
    const guardadas = new Map(pauta.filter((a) => a.origem === "outlook").map((a) => [a.chave, a]));

    for (const [id, evento] of previas) {
      const chave = `outlook:${id}`;
      const inicio = instanteDoGraph(evento.start);
      const fim = instanteDoGraph(evento.end);
      const link = evento.onlineMeeting?.joinUrl ?? null;
      const antes = guardadas.get(chave);
      if (antes) {
        const campos: Record<string, unknown> = {};
        if (Date.parse(antes.inicio) !== Date.parse(inicio) || (antes.fim && Date.parse(antes.fim) !== Date.parse(fim))) Object.assign(campos, { inicio, fim });
        if (link && link !== antes.linkSala && antes.linkFonte !== "manual") Object.assign(campos, { link_sala: link });
        if (antes.situacao !== "designada") campos.situacao = "designada";
        if (!Object.keys(campos).length) continue;
        const { error } = await db().from("aud_audiencias").update({ ...campos, lida_em: agora.toISOString() }).eq("id", antes.id);
        if (error) falhou("acertar a prévia", error);
        resumo.atualizadas += 1;
        await registrarHistorico(antes.id, "mudou na agenda do Outlook", { de: hora(antes.inicio), para: hora(inicio), feitoPor: "leitura do Outlook" });
        continue;
      }

      const ligacao = processoDaPrevia(evento, pauta);
      if (!ligacao) {
        resumo.semProcesso.push(`${hora(inicio)} · ${(evento.subject ?? "").slice(0, 90)}`);
        continue;
      }
      const alvo = ligacao.audiencia;
      const pasta = alvo ? null : (await pastasPorCnj([ligacao.cnj])).get(ligacao.cnj) ?? null;
      const { data, error } = await db()
        .from("aud_audiencias")
        .insert({
          chave,
          origem: "outlook",
          tribunal: alvo?.tribunal ?? tribunalDoCnj(ligacao.cnj),
          cnj: ligacao.cnj,
          inicio,
          fim,
          tipo: "previa",
          tipo_descricao: (evento.subject ?? "Prévia").slice(0, 300),
          modalidade_tribunal: evento.isOnlineMeeting || link ? "video" : null,
          situacao: "designada",
          link_sala: link,
          link_fonte: link ? "manual" : null,
          cliente: alvo?.cliente ?? pasta?.cliente ?? null,
          grupo_cliente: alvo?.grupoCliente ?? pasta?.grupoCliente ?? null,
          ci_processo: alvo?.ciProcesso ?? pasta?.ci ?? null,
          reclamante_iniciais: alvo?.reclamanteIniciais ?? null,
          ex_cliente: alvo?.exCliente ?? pasta?.exCliente ?? false,
          titular_id: alvo?.titularId ?? null,
          backup_id: alvo?.backupId ?? null,
          lida_em: agora.toISOString(),
        })
        .select("id")
        .single();
      if (error) falhou("pôr a prévia na pauta", error);
      resumo.novas += 1;
      if (data)
        await registrarHistorico(String(data.id), "incluída pela agenda do Outlook", {
          para: alvo ? `${ROTULO_TIPO[alvo.tipo]} de ${hora(alvo.inicio)}` : ligacao.cnj,
          feitoPor: "leitura do Outlook",
        });
    }

    // Some de todas as agendas: cancelada. Só com todas as agendas lidas, para um erro de leitura não cancelar nada.
    if (!resumo.erros.length) {
      for (const a of guardadas.values()) {
        const quando = Date.parse(a.inicio);
        if (a.situacao !== "designada" || quando < agora.getTime() || quando > Date.parse(ate) || previas.has(a.chave.slice("outlook:".length))) continue;
        const { error } = await db().from("aud_audiencias").update({ situacao: "cancelada", lida_em: agora.toISOString() }).eq("id", a.id);
        if (error) falhou("cancelar a prévia", error);
        resumo.canceladas += 1;
        await registrarHistorico(a.id, "saiu da agenda do Outlook", { de: hora(a.inicio), feitoPor: "leitura do Outlook" });
      }
    }

    if (leitura)
      await db()
        .from("aud_leituras")
        .update({ terminada_em: new Date().toISOString(), total: resumo.previas, novas: resumo.novas, alteradas: resumo.atualizadas, canceladas: resumo.canceladas, detalhe: resumo })
        .eq("id", leitura.id);
    return resumo;
  } catch (erro) {
    if (leitura) await db().from("aud_leituras").update({ terminada_em: new Date().toISOString(), erro: erro instanceof Error ? erro.message : String(erro) }).eq("id", leitura.id);
    throw erro;
  }
}
