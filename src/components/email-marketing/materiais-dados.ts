"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/utils/supabase/client";
import { classificarAcessos, engajamentoPorDestinatario, type AcessoRastreado } from "@/lib/email-marketing-bots";
import type { Temperatura } from "@/lib/leads/qualificacao";
import type { MaterialProduto } from "@/lib/leads/produtos";
import type { Origem, Perfil } from "@/lib/leads/materiais";

export type Periodo = "7" | "30" | "tudo";

/** Caminho da página do material: é por ele que achamos as campanhas que levam ao e-book. */
export const caminhoDoMaterial = (material: MaterialProduto) => `materiais/${material.slug}`;
/** Visita vinda do e-mail até 5 min depois de um envio, sem nenhuma interação, conta como robô de segurança. */
const ROBO_JANELA_MS = 5 * 60 * 1000;
const PAGE = 1000;

export interface LeadRow {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  company: string | null;
  profile: Perfil | null;
  source: Origem;
  temperature: Temperatura | null;
  score: number | null;
  reason: string | null;
  answers: Record<string, string> | null;
  download_count: number;
  first_download_at: string | null;
  qualified_at: string | null;
  created_at: string;
  recipient_id: string | null;
  campaign_id: string | null;
  visitor_id: string | null;
  /** Feito por alguém logado no ORQESTRAI (teste da equipe). */
  internal: boolean;
}

interface EventRow {
  event: string;
  source: string;
  visitor_id: string | null;
  created_at: string;
  internal: boolean;
}

export interface CampanhaDoMaterial {
  id: string;
  name: string;
  sentAt: string | null;
  fromName: string;
  fromEmail: string;
  enviados: number;
}

/** Uma pessoa no caminho do material: cliente do e-mail ou quem chegou por outro canal. */
export interface Pessoa {
  key: string;
  origem: Origem;
  nome: string | null;
  email: string;
  telefone: string | null;
  cargo: string | null;
  grupo: string | null;
  empresa: string | null;
  campanha: CampanhaDoMaterial | null;
  recebeuEm: string | null;
  abriuEm: string | null;
  clicouEm: string | null;
  /** O e-mail só foi aberto pelo filtro de segurança do servidor (a pessoa ainda não). */
  soRobo: boolean;
  lead: LeadRow | null;
  /** Até onde chegou: 0 recebeu · 1 abriu · 2 clicou · 3 respondeu/cadastrou · 4 baixou. */
  etapa: number;
  ultimaAtividade: string | null;
}

export interface FunilEmail {
  enviados: number;
  abriram: number;
  clicaram: number;
  responderam: number;
  baixaram: number;
  pediramContato: number;
  aberturasRobo: number;
  cliquesRobo: number;
  soRobo: number;
}

export interface FunilCanais {
  visitas: number;
  visitasRobo: number;
  pessoas: number;
  comecaram: number;
  cadastros: number;
  baixaram: number;
  responderam: number;
  pediramContato: number;
}

export interface DadosMaterial {
  campanhas: CampanhaDoMaterial[];
  pessoas: Pessoa[];
  funilEmail: FunilEmail | null;
  funilCanais: FunilCanais;
  /** Instagram (link da bio) e WhatsApp do Dr. Daniel separados; LinkedIn, site e direto em "outros". */
  funisPorCanal: { instagram: FunilCanais; whatsapp: FunilCanais; outros: FunilCanais };
  porOrigem: { origem: string; pessoas: number; cadastros: number; baixaram: number }[];
  serie: { dia: Date; visitas: number; cadastros: number }[];
  /** Visitas e cadastros de quem estava logado no ORQESTRAI (testes da equipe), fora da conta. */
  equipe: { visitas: number; cadastros: number };
}

function inicioDoPeriodo(periodo: Periodo): Date | null {
  if (periodo === "tudo") return null;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (Number(periodo) - 1));
  return d;
}

const diaChave = (iso: string) => new Date(iso).toLocaleDateString("sv-SE");
const maisRecente = (...datas: (string | null | undefined)[]) =>
  datas.filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;

type Contato = {
  name: string | null;
  email: string;
  phone: string | null;
  cargo: string | null;
  company: string | null;
  custom_fields: Record<string, unknown> | null;
  email_companies: { name: string } | { name: string }[] | null;
  email_client_groups: { name: string } | { name: string }[] | null;
};

type Destinatario = {
  id: string;
  campaign_id: string;
  sent_at: string | null;
  email_contacts: Contato | Contato[] | null;
  email_events: { id: string; event_type: string; occurred_at: string; event_data: { user_agent?: string | null } | null }[];
};

const um = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

async function carregar(periodo: Periodo, material: MaterialProduto): Promise<DadosMaterial> {
  const desde = inicioDoPeriodo(periodo);

  // Visitas, inícios e downloads da página do material.
  const todosEventos: EventRow[] = [];
  for (let de = 0; de < 20000; de += PAGE) {
    let q = supabase
      .from("product_material_events")
      .select("event, source, visitor_id, created_at, internal")
      .eq("product", material.id)
      .order("created_at", { ascending: true })
      .range(de, de + PAGE - 1);
    if (desde) q = q.gte("created_at", desde.toISOString());
    const { data, error } = await q;
    if (error) throw error;
    todosEventos.push(...((data ?? []) as EventRow[]));
    if (!data || data.length < PAGE) break;
  }

  let ql = supabase
    .from("product_lead_responses")
    .select(
      "id, name, email, phone, company, profile, source, temperature, score, reason, answers, download_count, first_download_at, qualified_at, created_at, recipient_id, campaign_id, visitor_id, internal"
    )
    .eq("product", material.id)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (desde) ql = ql.gte("created_at", desde.toISOString());
  const { data: leadRows, error: leadError } = await ql;
  if (leadError) throw leadError;
  const todosLeads = (leadRows ?? []) as LeadRow[];

  // Testes da equipe: o que foi feito logado no ORQESTRAI e tudo o mais daquele navegador (mesmo depois de sair).
  const navegadoresDaEquipe = new Set(
    [...todosEventos.filter((e) => e.internal), ...todosLeads.filter((l) => l.internal)]
      .map((r) => r.visitor_id)
      .filter((v): v is string => Boolean(v))
  );
  const daEquipe = (r: { internal: boolean; visitor_id: string | null }) =>
    r.internal || Boolean(r.visitor_id && navegadoresDaEquipe.has(r.visitor_id));
  const eventos = todosEventos.filter((e) => !daEquipe(e));
  const leads = todosLeads.filter((l) => !daEquipe(l));
  const equipe = {
    visitas: todosEventos.filter((e) => e.event === "visita" && daEquipe(e)).length,
    cadastros: todosLeads.length - leads.length,
  };

  // Campanhas que levam ao material (o link da página está no corpo do e-mail).
  let qc = supabase
    .from("email_campaigns")
    .select("id, name, status, sent_at, from_name, from_email")
    .ilike("html_body", `%${caminhoDoMaterial(material)}%`)
    .in("status", ["sent", "sending"]);
  if (desde) qc = qc.gte("sent_at", desde.toISOString());
  const { data: campRows } = await qc;
  const campanhas: CampanhaDoMaterial[] = ((campRows ?? []) as Record<string, string | null>[]).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    sentAt: c.sent_at,
    fromName: (c.from_name as string) ?? "",
    fromEmail: (c.from_email as string) ?? "",
    enviados: 0,
  }));
  const campanhaPorId = new Map(campanhas.map((c) => [c.id, c]));

  const destinatarios: Destinatario[] = [];
  if (campanhas.length) {
    for (let de = 0; ; de += PAGE) {
      const { data, error } = await supabase
        .from("email_campaign_recipients")
        .select(
          "id, campaign_id, sent_at, email_contacts(name, email, phone, cargo, company, custom_fields, email_companies(name), email_client_groups(name)), email_events(id, event_type, occurred_at, event_data)"
        )
        .in("campaign_id", campanhas.map((c) => c.id))
        .order("id")
        .range(de, de + PAGE - 1);
      if (error) throw error;
      destinatarios.push(...((data ?? []) as Destinatario[]));
      if (!data || data.length < PAGE) break;
    }
  }

  // Abertura e clique de pessoas (sem os filtros de segurança dos servidores dos clientes).
  const acessos: AcessoRastreado[] = [];
  const entregas = new Map<string, Date | null>();
  for (const d of destinatarios) {
    entregas.set(d.id, d.sent_at ? new Date(d.sent_at) : null);
    for (const e of d.email_events ?? []) {
      if (e.event_type !== "email.opened" && e.event_type !== "email.clicked") continue;
      acessos.push({
        id: e.id,
        destinatarioId: d.id,
        tipo: e.event_type === "email.clicked" ? "clique" : "abertura",
        em: new Date(e.occurred_at),
        navegador: e.event_data?.user_agent ?? null,
      });
    }
  }
  const classificacao = classificarAcessos(acessos, entregas);
  const engajamento = engajamentoPorDestinatario(acessos, classificacao);
  const primeiroAcesso = new Map<string, { abriu: string | null; clicou: string | null }>();
  for (const a of [...acessos].sort((x, y) => x.em.getTime() - y.em.getTime())) {
    if (classificacao.get(a.id)?.automatico) continue;
    const p = primeiroAcesso.get(a.destinatarioId) ?? { abriu: null, clicou: null };
    const iso = a.em.toISOString();
    if (!p.abriu) p.abriu = iso;
    if (a.tipo === "clique" && !p.clicou) p.clicou = iso;
    primeiroAcesso.set(a.destinatarioId, p);
  }

  const leadPorDestinatario = new Map(leads.filter((l) => l.recipient_id).map((l) => [l.recipient_id as string, l]));
  const pessoas: Pessoa[] = [];

  const funilEmail: FunilEmail | null = campanhas.length
    ? { enviados: 0, abriram: 0, clicaram: 0, responderam: 0, baixaram: 0, pediramContato: 0, aberturasRobo: 0, cliquesRobo: 0, soRobo: 0 }
    : null;

  for (const d of destinatarios) {
    const contato = um(d.email_contacts);
    if (!contato) continue;
    const campanha = campanhaPorId.get(d.campaign_id) ?? null;
    if (campanha && d.sent_at) campanha.enviados++;
    const eng = engajamento.get(d.id);
    const primeiro = primeiroAcesso.get(d.id);
    const lead = leadPorDestinatario.get(d.id) ?? null;
    const respondeu = Boolean(lead);
    const baixou = (lead?.download_count ?? 0) > 0;
    const abriu = Boolean(eng?.abriu) || respondeu;
    const clicou = Boolean(eng?.clicou) || respondeu;
    const soRobo = !abriu && Boolean(eng && (eng.aberturasAutomaticas || eng.cliquesAutomaticos));
    const etapa = baixou ? 4 : respondeu ? 3 : clicou ? 2 : abriu ? 1 : 0;

    if (funilEmail && d.sent_at) {
      funilEmail.enviados++;
      if (abriu) funilEmail.abriram++;
      if (clicou) funilEmail.clicaram++;
      if (respondeu) funilEmail.responderam++;
      if (baixou) funilEmail.baixaram++;
      if (lead?.answers?.contato === "sim") funilEmail.pediramContato++;
      funilEmail.aberturasRobo += eng?.aberturasAutomaticas ?? 0;
      funilEmail.cliquesRobo += eng?.cliquesAutomaticos ?? 0;
      if (soRobo) funilEmail.soRobo++;
    }

    pessoas.push({
      key: d.id,
      origem: "email",
      nome: contato.name,
      email: contato.email,
      telefone: lead?.phone ?? contato.phone,
      cargo: contato.cargo ?? ((contato.custom_fields?.rd_cargo_e_book as string | undefined) || null),
      grupo: um(contato.email_client_groups)?.name ?? null,
      empresa: um(contato.email_companies)?.name ?? contato.company,
      campanha,
      recebeuEm: d.sent_at,
      abriuEm: primeiro?.abriu ?? (lead ? lead.created_at : null),
      clicouEm: primeiro?.clicou ?? (lead ? lead.created_at : null),
      soRobo,
      lead,
      etapa,
      ultimaAtividade: maisRecente(d.sent_at, primeiro?.abriu, primeiro?.clicou, lead?.created_at, lead?.first_download_at),
    });
  }

  // Quem chegou por outro canal (Instagram, WhatsApp, LinkedIn, direto) ou respondeu sem o link do e-mail.
  for (const lead of leads) {
    if (lead.recipient_id && pessoas.some((p) => p.key === lead.recipient_id)) continue;
    const baixou = lead.download_count > 0;
    pessoas.push({
      key: lead.id,
      origem: lead.source,
      nome: lead.name,
      email: lead.email,
      telefone: lead.phone,
      cargo: null,
      grupo: null,
      empresa: lead.company,
      campanha: null,
      recebeuEm: null,
      abriuEm: null,
      clicouEm: null,
      soRobo: false,
      lead,
      etapa: baixou ? 4 : 3,
      ultimaAtividade: maisRecente(lead.created_at, lead.first_download_at, lead.qualified_at),
    });
  }

  // Funil dos outros canais: visitas sem os robôs que abrem o link do e-mail logo depois do envio.
  const envios = destinatarios
    .map((d) => (d.sent_at ? new Date(d.sent_at).getTime() : null))
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b);
  const interagiram = new Set(eventos.filter((e) => e.event !== "visita" && e.visitor_id).map((e) => e.visitor_id));
  const ehRobo = (e: EventRow) => {
    if (e.event !== "visita" || e.source !== "email" || (e.visitor_id && interagiram.has(e.visitor_id))) return false;
    const t = new Date(e.created_at).getTime();
    return envios.some((s) => t >= s && t - s <= ROBO_JANELA_MS);
  };
  const visitasRobo = eventos.filter(ehRobo).length;
  const visitas = eventos.filter((e) => e.event === "visita" && !ehRobo(e));
  // Um funil por canal: cada link (/instagram, /whatsapp, /linkedin…) grava a própria origem.
  const funilDo = (deste: (origem: string) => boolean): FunilCanais => {
    const doCanal = visitas.filter((e) => deste(e.source));
    const leadsDoCanal = leads.filter((l) => deste(l.source));
    return {
      visitas: doCanal.length,
      visitasRobo: 0,
      pessoas: new Set(doCanal.map((e) => e.visitor_id).filter(Boolean)).size || doCanal.length,
      comecaram: new Set(eventos.filter((e) => e.event === "inicio" && deste(e.source)).map((e, i) => e.visitor_id ?? `sem-${i}`)).size,
      cadastros: leadsDoCanal.length,
      baixaram: leadsDoCanal.filter((l) => l.download_count > 0).length,
      responderam: leadsDoCanal.filter((l) => l.qualified_at).length,
      pediramContato: leadsDoCanal.filter((l) => l.answers?.contato === "sim").length,
    };
  };
  const funilCanais: FunilCanais = { ...funilDo((o) => o !== "email"), visitasRobo };
  const funisPorCanal = {
    instagram: funilDo((o) => o === "instagram"),
    whatsapp: funilDo((o) => o === "whatsapp"),
    outros: funilDo((o) => o === "linkedin" || o === "site" || o === "direto"),
  };

  const origens = new Map<string, { pessoas: Set<string>; visitas: number; cadastros: number; baixaram: number }>();
  const linha = (o: string) => {
    let r = origens.get(o);
    if (!r) origens.set(o, (r = { pessoas: new Set(), visitas: 0, cadastros: 0, baixaram: 0 }));
    return r;
  };
  for (const e of visitas) {
    const r = linha(e.source);
    r.visitas++;
    if (e.visitor_id) r.pessoas.add(e.visitor_id);
  }
  for (const l of leads) {
    const r = linha(l.source);
    r.cadastros++;
    if (l.download_count > 0) r.baixaram++;
  }

  const dias = new Map<string, { visitas: number; cadastros: number }>();
  for (const e of visitas) {
    const d = dias.get(diaChave(e.created_at)) ?? { visitas: 0, cadastros: 0 };
    d.visitas++;
    dias.set(diaChave(e.created_at), d);
  }
  for (const l of leads) {
    const d = dias.get(diaChave(l.created_at)) ?? { visitas: 0, cadastros: 0 };
    d.cadastros++;
    dias.set(diaChave(l.created_at), d);
  }
  const primeiroDia = dias.size ? new Date([...dias.keys()].sort()[0]) : null;
  const desdeOPrimeiro = primeiroDia ? Math.ceil((new Date().getTime() - primeiroDia.getTime()) / 86400000) + 1 : 7;
  const nDias = periodo === "tudo" ? Math.min(60, Math.max(7, desdeOPrimeiro)) : Number(periodo);
  const serie = Array.from({ length: nDias }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (nDias - 1 - i));
    return { dia: d, ...(dias.get(d.toLocaleDateString("sv-SE")) ?? { visitas: 0, cadastros: 0 }) };
  });

  return {
    campanhas,
    pessoas: pessoas.sort(
      (a, b) => b.etapa - a.etapa || (b.ultimaAtividade ?? "").localeCompare(a.ultimaAtividade ?? "") || (a.nome ?? a.email).localeCompare(b.nome ?? b.email, "pt-BR")
    ),
    funilEmail,
    funilCanais,
    funisPorCanal,
    porOrigem: Array.from(origens.entries())
      .map(([origem, r]) => ({ origem, pessoas: r.pessoas.size || r.visitas, cadastros: r.cadastros, baixaram: r.baixaram }))
      .sort((a, b) => b.pessoas - a.pessoas || b.cadastros - a.cadastros),
    serie,
    equipe,
  };
}

/** Tudo o que a aba Materiais mostra, por material e período. `null` enquanto carrega a escolha atual. */
export function useMaterialData(periodo: Periodo, material: MaterialProduto) {
  const [estado, setEstado] = useState<{ chave: string; dados: DadosMaterial } | null>(null);
  const chave = `${material.id}:${periodo}`;
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    setErro(null);
    carregar(periodo, material)
      .then((dados) => !cancelado && setEstado({ chave, dados }))
      .catch((err) => !cancelado && setErro(err instanceof Error ? err.message : "Erro ao carregar os números."));
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave já junta material e período
  }, [chave]);

  return { dados: estado?.chave === chave ? estado.dados : null, erro };
}
