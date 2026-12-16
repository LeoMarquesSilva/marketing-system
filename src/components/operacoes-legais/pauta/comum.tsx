"use client";

import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleCheck, CircleHelp, CircleX, Clock, Copy, ExternalLink, ListFilter, LoaderCircle, MapPin, MessageCircle, Mail, Search, Video, X } from "lucide-react";
import { Avatar as AvatarUi, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/auth-context";
import { hasPautaAccess } from "@/lib/access-control";
import { authFetch } from "@/lib/auth-fetch";
import { cidadeDoOrgao, local, opcoesDeTroca, type Contexto } from "@/lib/audiencias/agenda";
import { ROTULO_MODALIDADE, ROTULO_TIPO, grupoDoCompromisso, rotuloDoCompromisso, type Audiencia, type GrupoDoCompromisso, type Papel, type PessoaPauta, type RespostaConvite } from "@/lib/audiencias/tipos";
import type { DadosDaPauta } from "@/lib/audiencias/pauta-server";
import { cn } from "@/lib/utils";
import { consultaProcessual } from "@/lib/vistagem/consulta-processual";
import { linkPastaVios, linkTarefaVios } from "@/lib/vistagem/vios-links";
import { LogoGrupo } from "../vistagem/marcas";
import { Aviso, Selo } from "../vistagem/ui";

/* ------------------------------------------------------------------ API */

const BASE = "/api/operacoes-legais/pauta";

async function ler<T>(resposta: Response): Promise<T> {
  const corpo = (await resposta.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!resposta.ok) throw new Error(corpo?.error ?? "Não foi possível concluir a operação.");
  return corpo as T;
}

function comCorpo(metodo: string, corpo?: unknown): RequestInit {
  return { method: metodo, headers: corpo === undefined ? undefined : { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) };
}

export const pautaApi = {
  get: async <T,>(caminho = "") => ler<T>(await authFetch(`${BASE}${caminho}`)),
  post: async <T,>(caminho: string, corpo?: unknown) => ler<T>(await authFetch(`${BASE}${caminho}`, comCorpo("POST", corpo))),
  patch: async <T,>(caminho: string, corpo: unknown) => ler<T>(await authFetch(`${BASE}${caminho}`, comCorpo("PATCH", corpo))),
  put: async <T,>(caminho: string, corpo: unknown) => ler<T>(await authFetch(`${BASE}${caminho}`, comCorpo("PUT", corpo))),
  enviarArquivo: async <T,>(arquivo: File) => {
    const formulario = new FormData();
    formulario.append("arquivo", arquivo);
    return ler<T>(await authFetch(`${BASE}/importacao`, { method: "POST", body: formulario }));
  },
};

export function mensagemDeErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : "Não foi possível concluir a operação.";
}

export type { DadosDaPauta };

/* ------------------------------------------------------------------ acesso */

export function AcessoPauta({ children }: { children: ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const permitido = Boolean(user) && hasPautaAccess(profile);
  useEffect(() => {
    if (!loading && !permitido) router.replace("/");
  }, [loading, permitido, router]);
  if (loading || !permitido) {
    return (
      <div className="flex min-h-[48vh] items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-label="Carregando" />
      </div>
    );
  }
  return <>{children}</>;
}

/* ------------------------------------------------------------------ datas */

const DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function diaPorExtenso(diaIso: string): string {
  const d = new Date(`${diaIso}T12:00:00Z`);
  return `${DIAS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}

export function diaCurto(diaIso: string): string {
  const d = new Date(`${diaIso}T12:00:00Z`);
  return `${DIAS[d.getUTCDay()]!.slice(0, 3).toLowerCase()} ${diaIso.slice(8, 10)}/${diaIso.slice(5, 7)}/${diaIso.slice(0, 4)}`;
}

/** Hora de Brasília; meia-noite é "sem horário" (tarefa do VIOS só com o dia). */
export function hora(iso: string): string {
  const h = local(iso).hora;
  return h === "00:00" ? "--:--" : h;
}

export function quando(iso: string | null): string {
  if (!iso) return "—";
  const { dia, hora: h } = local(iso);
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)} às ${h}`;
}

/* ------------------------------------------------------------------ pessoas */

const CORES = ["bg-[#347796]", "bg-[#48466e]", "bg-[#2f8f92]", "bg-[#5b6b7a]", "bg-[#7a5c3e]", "bg-[#3e84a8]", "bg-[#6b5b95]", "bg-[#2d6a4f]"];

export function iniciaisDe(nome: string): string {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** Miniatura da pessoa: a foto (RH, organograma ou cadastro de usuários) ou, sem foto ou se ela não carregar, as iniciais. */
export function Avatar({ pessoa, className }: { pessoa: PessoaPauta | null | undefined; className?: string }) {
  if (!pessoa) return <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border border-dashed border-red-400 text-[10px] font-semibold text-red-600", className)}>?</span>;
  let h = 0;
  for (const c of pessoa.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <AvatarUi className={cn("size-6 shrink-0 ring-1 ring-black/5", className)} aria-hidden title={pessoa.nomeCurto}>
      {pessoa.foto ? <AvatarImage src={pessoa.foto} alt="" className="object-cover" /> : null}
      <AvatarFallback className={cn("text-[10px] font-semibold text-white", CORES[h % CORES.length])}>{iniciaisDe(pessoa.nomeCurto)}</AvatarFallback>
    </AvatarUi>
  );
}

const RESPOSTA: Record<RespostaConvite, { icone: typeof CircleCheck; classe: string; texto: string }> = {
  aceito: { icone: CircleCheck, classe: "text-emerald-600", texto: "Aceitou o convite do Outlook" },
  recusado: { icone: CircleX, classe: "text-red-600", texto: "Recusou o convite do Outlook" },
  provisorio: { icone: CircleHelp, classe: "text-amber-600", texto: "Aceitou como provisório no Outlook" },
  sem_resposta: { icone: Clock, classe: "text-slate-400", texto: "Ainda não respondeu ao convite do Outlook" },
};

/** Ícone da resposta ao convite do Outlook, ao lado do nome (só quando o convite saiu de verdade). */
export function IconeResposta({ resposta }: { resposta: RespostaConvite | undefined }) {
  if (!resposta) return null;
  const { icone: Icone, classe, texto } = RESPOSTA[resposta];
  return (
    <span className="inline-flex shrink-0" title={texto}>
      <Icone className={cn("size-3.5", classe)} aria-hidden />
      <span className="sr-only">{texto}</span>
    </span>
  );
}

export function Dupla({
  aud,
  pessoas,
  compacto = false,
  respostas,
}: {
  aud: Audiencia;
  pessoas: Map<string, PessoaPauta>;
  compacto?: boolean;
  /** Resposta de cada papel ao convite do Outlook (contexto.respostas da audiência). */
  respostas?: Partial<Record<Papel, RespostaConvite>>;
}) {
  const titular = aud.titularId ? pessoas.get(aud.titularId) : null;
  const backup = aud.backupId ? pessoas.get(aud.backupId) : null;
  const correspondente = !titular && aud.correspondente?.trim() ? aud.correspondente.trim() : null;
  const nome = (p: PessoaPauta) => (compacto ? p.nomeCurto.split(" ")[0] : p.nomeCurto);
  return (
    <div className={cn("flex min-w-0 gap-x-4 gap-y-1", compacto ? "flex-row flex-wrap" : "flex-col")}>
      <span className="flex min-w-0 items-center gap-1.5 text-sm">
        <span className={cn("shrink-0 text-xs font-semibold text-muted-foreground", compacto ? undefined : "w-12")}>Titular</span>
        {correspondente ? (
          <>
            <span
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-[10px] font-semibold text-amber-800"
              title="Correspondente: contratação externa"
              aria-hidden
            >
              C
            </span>
            <span className="truncate" title={`Correspondente: ${correspondente}`}>
              {compacto ? correspondente.split(" ")[0] : correspondente}
            </span>
            <span className="shrink-0 rounded-full bg-amber-50 px-1.5 text-xs font-semibold text-amber-800">Correspondente</span>
          </>
        ) : (
          <>
            <Avatar pessoa={titular} />
            {titular ? <span className="truncate">{nome(titular)}</span> : <span className="font-semibold text-red-700">Sem titular</span>}
            {titular ? <IconeResposta resposta={respostas?.titular} /> : null}
          </>
        )}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
        <span className={cn("shrink-0 text-xs font-semibold", compacto ? undefined : "w-12")}>Backup</span>
        <Avatar pessoa={backup} className={backup ? undefined : "border-slate-300 text-slate-400"} />
        <span className="truncate">{backup ? nome(backup) : "—"}</span>
        {backup ? <IconeResposta resposta={respostas?.backup} /> : null}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ selos */

export function cliente(aud: Audiencia): string {
  return aud.grupoCliente?.replace(/^grupo\s+/i, "") || aud.cliente || "Cliente não identificado";
}

/** Logo do grupo do cliente (a mesma do ICP e da Vistagem); sem logo, as iniciais do grupo. */
export function LogoCliente({ aud, tamanho = "sm", className }: { aud: Pick<Audiencia, "grupoCliente" | "cliente">; tamanho?: ComponentProps<typeof LogoGrupo>["tamanho"]; className?: string }) {
  return <LogoGrupo grupo={aud.grupoCliente || aud.cliente} tamanho={tamanho} className={className} />;
}

/**
 * Cor de cada compromisso, igual em todas as telas (pedido da equipe, 01/12/2026; mais forte no mesmo dia, porque as
 * claras ficavam parecidas): azul para as audiências (UNA, inicial, instrução, conciliação), roxo para sessão e
 * julgamento, vermelho para perícia médica, laranja para perícia técnica, cinza para a perícia sem o tipo e verde para
 * a prévia. Fundo cheio com letra branca.
 */
export const COR_DO_COMPROMISSO: Record<GrupoDoCompromisso, string> = {
  audiencia: "border-[#1d5fa8] bg-[#1d5fa8] text-white",
  sessao: "border-[#7339b8] bg-[#7339b8] text-white",
  pericia_medica: "border-[#c0213f] bg-[#c0213f] text-white",
  pericia_tecnica: "border-[#e07a0c] bg-[#e07a0c] text-white",
  pericia: "border-[#5f717a] bg-[#5f717a] text-white",
  previa: "border-[#5a8a12] bg-[#5a8a12] text-white",
};

export function SeloTipo({ aud, className }: { aud: Audiencia; className?: string }) {
  const cancelada = aud.situacao === "cancelada";
  return (
    <span
      title={aud.tipoDescricao ?? undefined}
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs font-semibold leading-tight",
        cancelada ? "border-[#e1e7ea] bg-[#f4f6f7] text-muted-foreground line-through" : COR_DO_COMPROMISSO[grupoDoCompromisso(aud)],
        className
      )}
    >
      {rotuloDoCompromisso(aud)}
    </span>
  );
}

/** De onde veio, quando não foi da Minha Pauta do PJe. */
export function textoDaOrigem(aud: Pick<Audiencia, "origem" | "chave" | "viosTarefaCi">): string | null {
  if (aud.origem === "outlook")
    return "Prévia marcada na agenda do Outlook da equipe (pelo cliente ou pelo escritório), ligada ao processo da audiência. Não leva convite: já está no calendário.";
  if (aud.origem === "jusbr") return "Veio do Jus.br: o processo não está na Minha Pauta do PJe do certificado. Quando o PJe passar a mostrar a audiência, a do PJe vale.";
  if (aud.origem !== "vios") return null;
  const deOnde = aud.chave.startsWith("vistagem:") ? "de um agendamento da Vistagem que ainda não chegou ao VIOS" : `da tarefa${aud.viosTarefaCi ? ` CI ${aud.viosTarefaCi}` : ""} do VIOS`;
  return `A confirmar no tribunal: veio ${deOnde}, e o robô ainda não a achou no PJe nem no Jus.br (data mais distante do que ele lê, sessão de 2º grau, perícia, outro tribunal ou processo fora da Minha Pauta). Quando o tribunal mostrar, a do tribunal vale e herda a dupla.`;
}

/** Processo encerrado como Ex-Cliente no VIOS: a audiência fica na pauta, mas fora da distribuição e dos avisos. */
export function SeloExCliente({ aud }: { aud: Pick<Audiencia, "exCliente"> }) {
  if (!aud.exCliente) return null;
  return (
    <Selo tom="perigo" titulo="A pasta deste processo está encerrada como Ex-Cliente no VIOS (em geral por substabelecimento). A audiência continua na Minha Pauta do PJe, mas fica fora da distribuição, do WhatsApp e do Outlook.">
      Ex-Cliente
    </Selo>
  );
}

/** "Não compareceremos (BP)": a audiência fica na pauta, mas fora da distribuição, do WhatsApp e do Outlook. */
export function SeloNaoComparecer({ aud }: { aud: Pick<Audiencia, "naoComparecer"> }) {
  if (!aud.naoComparecer) return null;
  return (
    <Selo tom="neutro" titulo="Marcada como 'Não compareceremos (BP)': fica na pauta, mas fora da distribuição, do WhatsApp e do Outlook. Dá para desmarcar na audiência.">
      Não compareceremos (BP)
    </Selo>
  );
}

/** Audiência que não veio da Minha Pauta do PJe: lida no Jus.br, ou só no VIOS ou na Vistagem ("a confirmar"). Leva junto os selos Ex-Cliente e Não compareceremos. */
export function SeloOrigem({ aud }: { aud: Audiencia }) {
  return (
    <>
      <SeloNaoComparecer aud={aud} />
      <SeloExCliente aud={aud} />
      <SeloDaOrigem aud={aud} />
    </>
  );
}

function SeloDaOrigem({ aud }: { aud: Audiencia }) {
  if (aud.origem === "outlook")
    return (
      <Selo tom="etiqueta" titulo={textoDaOrigem(aud) ?? undefined}>
        Da agenda do Outlook
      </Selo>
    );
  if (aud.origem === "vios")
    return (
      <Selo tom="alerta" titulo={textoDaOrigem(aud) ?? undefined}>
        {aud.chave.startsWith("vistagem:") ? "Da Vistagem · a confirmar" : "Do VIOS · a confirmar"}
      </Selo>
    );
  if (aud.origem !== "jusbr") return null;
  return (
    <Selo tom="etiqueta" titulo="O processo não está na Minha Pauta do PJe do certificado: a audiência foi lida no Jus.br (Portal de Serviços do CNJ).">
      Do Jus.br
    </Selo>
  );
}

export function Modalidade({ aud }: { aud: Audiencia }) {
  const m = aud.modalidadeTribunal;
  if (!m) return <span className="text-xs font-semibold text-amber-800">A completar</span>;
  const Icone = m === "presencial" ? MapPin : Video;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <Icone className="size-3.5 text-[#3e84a8]" aria-hidden />
      {ROTULO_MODALIDADE[m]}
      {m === "hibrida" ? <span className="text-xs text-muted-foreground">{aud.modalidadeEquipe ? `· vamos ${aud.modalidadeEquipe === "video" ? "online" : "presencial"}` : "· escolher"}</span> : null}
    </span>
  );
}

const MINUSCULAS = new Set(["de", "do", "da", "dos", "das", "e"]);

/**
 * A cidade da vara para mostrar ("Fórum de São José dos Campos"): `cidadeDoOrgao` devolve sem acento e em minúscula
 * (serve para comparar), então o nome é recortado do texto original da vara e posto em maiúsculas iniciais.
 */
export function cidadeParaExibir(orgao: string | null | undefined): string | null {
  const cidade = cidadeDoOrgao(orgao);
  if (!cidade || !orgao) return null;
  // Normaliza letra a letra (cada uma continua com um caractere) para achar a cidade no texto original.
  const normal = [...orgao].map((c) => c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().slice(0, 1) || " ").join("");
  const i = normal.indexOf(cidade);
  const trecho = i >= 0 ? [...orgao].slice(i, i + cidade.length).join("") : cidade;
  return trecho
    .toLowerCase()
    .split(/\s+/)
    .map((p, n) => (n > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

/** Liga/desliga no padrão do sistema (sem o checkbox do navegador). */
export function Chave({ ligado, aoMudar, desabilitado, rotulo }: { ligado: boolean; aoMudar: (v: boolean) => void; desabilitado?: boolean; rotulo: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      title={rotulo}
      disabled={desabilitado}
      onClick={() => aoMudar(!ligado)}
      className="relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/60 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={cn("absolute inset-0 rounded-full transition-colors duration-150", ligado ? "bg-[#347796]" : "bg-slate-300")} aria-hidden />
      <span className={cn("absolute left-0 top-0.5 size-5 rounded-full bg-white shadow transition-transform duration-150", ligado ? "translate-x-[22px]" : "translate-x-0.5")} aria-hidden />
    </button>
  );
}

export function Local({ aud }: { aud: Audiencia }) {
  const cidade = cidadeParaExibir(aud.orgao);
  return (
    <div className="min-w-0">
      <p className="truncate text-sm">{aud.orgao ?? "—"}</p>
      <p className="truncate text-xs text-muted-foreground">{[aud.ritoSumarissimo ? "Rito sumaríssimo" : null, aud.juizoDigital ? "Juízo 100% Digital" : null].filter(Boolean).join(" · ") || (cidade ? `Fórum de ${cidade}` : "")}</p>
    </div>
  );
}

export function LinkDaSala({ aud }: { aud: Audiencia }) {
  if (aud.modalidadeTribunal === "presencial") return <span className="text-xs text-muted-foreground">Presencial, sem link</span>;
  if (!aud.linkSala) return <span className="text-xs font-medium text-amber-800">Sem link ainda</span>;
  let curto = aud.linkSala;
  try {
    const u = new URL(aud.linkSala);
    curto = `${u.hostname.replace(/^www\./, "")}${u.pathname}`;
  } catch {
    // mostra como veio
  }
  const fonte = aud.linkFonte === "pje" ? "No PJe" : aud.linkFonte === "djen" ? `Da intimação${aud.linkFonteData ? ` de ${aud.linkFonteData.slice(8, 10)}/${aud.linkFonteData.slice(5, 7)}/${aud.linkFonteData.slice(0, 4)}` : ""}` : "Colocado à mão";
  return (
    <div className="min-w-0">
      {/* Dentro de linhas clicáveis (Check): abrir a sala não abre a audiência junto. */}
      <a
        href={aud.linkSala}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="block truncate font-mono text-xs text-[#0f5f9e] hover:underline"
      >
        {curto}
      </a>
      <p className="text-xs text-muted-foreground">{fonte}</p>
    </div>
  );
}

const pararClique = (e: { stopPropagation: () => void }) => e.stopPropagation();

/**
 * Toda CI da pauta é link para o VIOS, como na vistagem: CI de tarefa abre a tarefa, CI de processo abre a pasta. O
 * clique no link não abre o detalhe da linha onde ele está.
 */
export function CiDoVios({ ci, tipo = "tarefa", className }: { ci: string; tipo?: "tarefa" | "processo"; className?: string }) {
  return (
    <a
      href={tipo === "tarefa" ? linkTarefaVios(ci) : linkPastaVios(ci)}
      target="_blank"
      rel="noreferrer"
      onClick={pararClique}
      onKeyDown={pararClique}
      title={tipo === "tarefa" ? `Abrir a tarefa ${ci} no VIOS` : `Abrir o processo ${ci} no VIOS`}
      className={cn("font-mono tabular-nums text-[#0f5f9e] underline underline-offset-2 hover:text-[#0b4677]", className)}
    >
      {ci}
    </a>
  );
}

/** Texto com CIs de tarefa ("CI 882502", "Tarefa 882502"): cada número vira link para a tarefa no VIOS. */
export function TextoComCi({ texto }: { texto: string }) {
  const partes: ReactNode[] = [];
  let ultimo = 0;
  for (const m of texto.matchAll(/(CI|Tarefa) (\d{4,})/g)) {
    const inicio = m.index ?? 0;
    partes.push(texto.slice(ultimo, inicio), `${m[1]} `, <CiDoVios key={inicio} ci={m[2]!} />);
    ultimo = inicio + m[0].length;
  }
  partes.push(texto.slice(ultimo));
  return <>{partes}</>;
}

/**
 * Link para o VIOS, como na vistagem: a tarefa da audiência (CI casado na conferência) ou, sem tarefa, o processo.
 * Fica dentro de linhas clicáveis: o clique no link não abre o detalhe.
 */
export function LinkDoVios({ aud, className }: { aud: Audiencia; className?: string }) {
  const parar = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const classe = cn("inline-flex items-center gap-1 text-xs font-medium text-[#0f5f9e] underline-offset-2 hover:underline", className);
  if (aud.viosTarefaCi)
    return (
      <a href={linkTarefaVios(aud.viosTarefaCi)} target="_blank" rel="noreferrer" onClick={parar} onKeyDown={parar} className={classe} title="Abrir a tarefa da audiência no VIOS">
        Tarefa <span className="font-mono tabular-nums">{aud.viosTarefaCi}</span> no VIOS
        <ExternalLink className="size-3" aria-hidden />
      </a>
    );
  if (aud.ciProcesso)
    return (
      <a href={linkPastaVios(aud.ciProcesso)} target="_blank" rel="noreferrer" onClick={parar} onKeyDown={parar} className={classe} title="Sem tarefa de audiência casada: abre o processo no VIOS">
        Processo <span className="font-mono tabular-nums">{aud.ciProcesso}</span> no VIOS
        <ExternalLink className="size-3" aria-hidden />
      </a>
    );
  return null;
}

/**
 * O número do processo que abre a consulta pública do tribunal em nova aba, como na Vistagem (lupa + número). Onde
 * a consulta é só por formulário, o clique também copia o número para colar. Ao lado, o botão de copiar o número
 * (pedido da equipe, 02/12/2026: com o número virando link, ficou difícil selecionar). Dentro de linha clicável: nem
 * o link nem o botão abrem a audiência. Sem endereço conhecido, fica só o número, também com o botão de copiar.
 */
export function CnjNoTribunal({ cnj, tribunal = null, className }: { cnj: string; tribunal?: string | null; className?: string }) {
  const consulta = consultaProcessual(tribunal, cnj);
  if (!consulta)
    return (
      <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
        <span className={cn("font-mono tabular-nums", className)}>{cnj}</span>
        <CopiarCnj cnj={cnj} />
      </span>
    );
  const dica = consulta.copiar
    ? `Abrir ${consulta.onde}: o número (${consulta.copiar}) vai copiado, é só colar no campo do processo`
    : `Abrir o processo ${consulta.onde}`;
  return (
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
      <a
        href={consulta.url}
        target="_blank"
        rel="noopener noreferrer"
        title={dica}
        onClick={(e) => {
          e.stopPropagation();
          if (consulta.copiar) void navigator.clipboard?.writeText(consulta.copiar);
        }}
        onKeyDown={(e) => e.stopPropagation()}
        className={cn(
          "inline-flex items-center gap-1 rounded-sm font-mono tabular-nums underline decoration-current/40 underline-offset-2 hover:text-[#0f5f9e] hover:decoration-[#0f5f9e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
          className
        )}
      >
        <Search className="size-3 shrink-0" aria-hidden />
        {cnj}
        <span className="sr-only"> ({consulta.copiar ? `abre ${consulta.onde} em nova aba e copia o número` : `abre ${consulta.onde} em nova aba`})</span>
      </a>
      <CopiarCnj cnj={cnj} />
    </span>
  );
}

/** Botão pequeno que copia o número do processo; vira um "✓" por 1,5 s. Não abre a linha em que está. */
function CopiarCnj({ cnj }: { cnj: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      title={copiado ? "Copiado" : "Copiar o número do processo"}
      aria-label={copiado ? "Número do processo copiado" : `Copiar o número do processo ${cnj}`}
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard?.writeText(cnj).then(() => {
          setCopiado(true);
          window.setTimeout(() => setCopiado(false), 1500);
        });
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="inline-grid size-5 shrink-0 cursor-pointer place-items-center rounded-sm text-muted-foreground transition-colors duration-150 hover:bg-[#e6eef0] hover:text-[#0f5f9e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
    >
      {copiado ? <Check className="size-3.5 text-emerald-600" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
    </button>
  );
}

/* ------------------------------------------------------------------ troca */

const MOTIVOS = ["Conflito de horário", "Deslocamento", "Ausência ou compromisso pessoal", "Equilibrar a carga do dia", "Pasta sem responsável", "Outro"];

export function TrocaDialog({
  aud,
  papel,
  dados,
  aberto,
  aoFechar,
  aoTrocar,
}: {
  aud: Audiencia | null;
  papel: Papel;
  dados: DadosDaPauta;
  aberto: boolean;
  aoFechar: () => void;
  aoTrocar: (atualizada: Audiencia) => void;
}) {
  const pessoas = useMemo(() => new Map(dados.pessoas.map((p) => [p.id, p])), [dados.pessoas]);
  const contexto: Contexto = useMemo(() => ({ pessoas, todas: dados.audiencias, duracoes: dados.duracoes }), [pessoas, dados.audiencias, dados.duracoes]);
  const opcoes = useMemo(() => (aud ? opcoesDeTroca(aud, papel, contexto) : []), [aud, papel, contexto]);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [motivo, setMotivo] = useState(MOTIVOS[0]!);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Na troca da titular, a titular atual (em geral, a dona do processo, que não pode ir) pode ficar de backup.
  const [atualParaBackup, setAtualParaBackup] = useState(false);

  useEffect(() => {
    if (aberto) {
      setEscolhida(null);
      setErro(null);
      setAtualParaBackup(false);
      setMotivo(aud && !(papel === "titular" ? aud.titularId : aud.backupId) ? "Pasta sem responsável" : MOTIVOS[0]!);
    }
  }, [aberto, aud, papel]);

  if (!aud) return null;
  const atual = papel === "titular" ? aud.titularId : aud.backupId;
  const opcao = opcoes.find((o) => o.pessoa.id === escolhida) ?? null;
  const outro = papel === "titular" ? aud.backupId : aud.titularId;

  // A titular atual pode ir para backup quando a troca é da titular, há uma titular e ela não é a escolhida.
  const podeIrParaBackup = papel === "titular" && Boolean(atual) && Boolean(escolhida) && escolhida !== atual;

  async function confirmar() {
    if (!escolhida || !aud) return;
    setSalvando(true);
    setErro(null);
    try {
      let { audiencia } = await pautaApi.post<{ audiencia: Audiencia }>(`/${aud.id}/troca`, { papel, pessoaId: escolhida, motivo });
      if (podeIrParaBackup && atualParaBackup && atual) {
        ({ audiencia } = await pautaApi.post<{ audiencia: Audiencia }>(`/${aud.id}/troca`, {
          papel: "backup",
          pessoaId: atual,
          motivo: "Responsável pelo processo fica de backup",
        }));
      }
      aoTrocar(audiencia);
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => (!v ? aoFechar() : null)}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="border-b border-[#e6eef0] px-5 py-4 text-left">
          <DialogTitle>{atual ? (papel === "titular" ? "Trocar titular" : "Trocar backup") : papel === "titular" ? "Definir titular" : "Definir backup"}</DialogTitle>
          <DialogDescription>
            {ROTULO_TIPO[aud.tipo]} · {cliente(aud)} · {diaCurto(local(aud.inicio).dia)}, {hora(aud.inicio)} · {aud.orgao ?? "—"}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div role="radiogroup" aria-label="Quem vai fazer a audiência" className="space-y-1.5">
            <p className="mb-1.5 text-xs font-semibold">Quem vai fazer a audiência</p>
            {opcoes.map((o) => {
              const marcada = escolhida === o.pessoa.id;
              const Estado = o.estado === "choque" ? CircleX : o.estado === "atencao" ? CircleHelp : o.estado === "livre" ? CircleCheck : Clock;
              return (
                <button
                  key={o.pessoa.id}
                  type="button"
                  role="radio"
                  aria-checked={marcada}
                  disabled={o.estado === "atual"}
                  onClick={() => setEscolhida(o.pessoa.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md border border-[#dce9eb] bg-white px-3 py-2 text-left transition-colors duration-150 hover:border-[#3e84a8]/40",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/60",
                    marcada && "border-[#347796] bg-[#f7fcfd] ring-[3px] ring-[#47cdd0]/20",
                    o.estado === "atual" && "cursor-default opacity-60 hover:border-[#dce9eb]"
                  )}
                >
                  <Avatar pessoa={o.pessoa} className="size-9" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{o.pessoa.nomeCurto}</span>
                    <span className={cn("flex items-center gap-1 text-xs", o.estado === "choque" ? "font-medium text-red-700" : o.estado === "atencao" ? "font-medium text-amber-800" : o.estado === "livre" ? "text-emerald-700" : "text-muted-foreground")}>
                      <Estado className="size-3.5 shrink-0" aria-hidden />
                      {o.texto}
                    </span>
                  </span>
                  <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", marcada ? "border-[#347796] bg-[#347796]" : "border-[#b9cdd3] bg-white")} aria-hidden>
                    {marcada ? <span className="size-2 rounded-full bg-white" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          {opcao?.estado === "choque" ? <Aviso tom="erro">{opcao.pessoa.nomeCurto} tem outra audiência nesse horário. Escolha outra pessoa.</Aviso> : null}
          {podeIrParaBackup && atual && opcao?.estado !== "choque" ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-[#dce9eb] bg-white px-3 py-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#347796]" checked={atualParaBackup} onChange={(e) => setAtualParaBackup(e.target.checked)} />
              <span>
                <span className="font-medium">Deixar {pessoas.get(atual)?.nomeCurto ?? "a titular atual"} como backup</span>
                <span className="block text-xs text-muted-foreground">
                  Quando a responsável pelo processo não pode ir e acompanha de longe.
                  {aud.backupId && aud.backupId !== atual && aud.backupId !== escolhida ? ` Sai da backup: ${pessoas.get(aud.backupId)?.nomeCurto ?? "a backup atual"}.` : ""}
                </span>
              </span>
            </label>
          ) : null}
          {opcao?.estado === "atencao" ? <Aviso tom="alerta">{opcao.texto}. Dá para confirmar, mas vale olhar antes.</Aviso> : null}
          <div role="radiogroup" aria-label="Motivo da troca" className="space-y-1.5">
            <p className="text-xs font-semibold">Motivo</p>
            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS.map((m) => {
                const ativo = motivo === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={ativo}
                    onClick={() => setMotivo(m)}
                    className={cn(
                      "inline-flex min-h-9 items-center rounded-md border px-3 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50",
                      ativo ? "border-[#347796] bg-[#347796] font-medium text-white" : "border-input bg-white text-muted-foreground hover:bg-[#47cdd0]/10 hover:text-foreground"
                    )}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
          {opcao && opcao.estado !== "choque" ? (
            <div className="space-y-1.5 rounded-md border border-[#47cdd0]/30 bg-[#f2fbfb] px-3 py-2.5 text-xs text-[#285f7a]">
              <p className="font-semibold text-[#10293a]">Quem será avisado</p>
              {atual ? (
                <p className="flex gap-2">
                  <Mail className="size-3.5 shrink-0" aria-hidden />
                  <span>
                    <b>{pessoas.get(atual)?.nomeCurto}</b> recebe o cancelamento do convite no Outlook.
                  </span>
                </p>
              ) : null}
              <p className="flex gap-2">
                <Mail className="size-3.5 shrink-0" aria-hidden />
                <span>
                  <b>{opcao.pessoa.nomeCurto}</b> recebe o convite como {papel} ({papel === "titular" ? "ocupado" : "livre"}).
                </span>
              </p>
              {outro && outro !== opcao.pessoa.id ? (
                <p className="flex gap-2">
                  <Mail className="size-3.5 shrink-0" aria-hidden />
                  <span>
                    <b>{pessoas.get(outro)?.nomeCurto}</b> recebe a atualização do convite.
                  </span>
                </p>
              ) : null}
              <p className="flex gap-2">
                <MessageCircle className="size-3.5 shrink-0" aria-hidden />
                <span>Aviso no grupo da área marcando quem entra.</span>
              </p>
              {dados.modos.outlook !== "real" || dados.modos.whatsapp !== "real" ? <p className="text-muted-foreground">Modo teste: os avisos ficam registrados, sem envio.</p> : null}
            </div>
          ) : null}
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        </div>
        <DialogFooter className="border-t border-[#e6eef0] bg-[#f7fbfc] px-5 py-3">
          <Button variant="outline" onClick={aoFechar}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={!opcao || opcao.estado === "choque" || salvando}>
            {salvando ? <LoaderCircle className="animate-spin" /> : null}
            {atual ? "Confirmar troca" : "Confirmar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ filtros */

/**
 * Faixa acima da lista quando há filtro (cartão, pessoa, tribunal, tipo ou busca): quantas aparecem, de quantas, quais
 * filtros e o botão de limpar. Sem filtro, não mostra nada.
 */
export function ResumoDoFiltro({ mostrando, de, unidade, filtros, aoLimpar }: { mostrando: number; de: number; unidade: string; filtros: string[]; aoLimpar: () => void }) {
  if (!filtros.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-md border border-[#47cdd0]/30 bg-[#f2fbfb] px-3 py-2 text-sm text-[#285f7a]" role="status">
      <ListFilter className="size-4 shrink-0" aria-hidden />
      <span>
        Mostrando <b className="tabular-nums text-[#10293a]">{mostrando}</b> de <span className="tabular-nums">{de}</span> {unidade}
      </span>
      {filtros.map((filtro) => (
        <Selo key={filtro} tom="marca">
          {filtro}
        </Selo>
      ))}
      <Button variant="ghost" size="xs" className="ml-auto" onClick={aoLimpar}>
        <X />
        Limpar filtros
      </Button>
    </div>
  );
}
