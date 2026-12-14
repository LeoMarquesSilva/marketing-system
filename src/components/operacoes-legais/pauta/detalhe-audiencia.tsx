"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bot,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CircleSlash,
  CircleX,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  HardHat,
  History,
  Landmark,
  Link2,
  LoaderCircle,
  Mail,
  MapPin,
  MessageCircle,
  Newspaper,
  PencilLine,
  Repeat,
  Scale,
  Stethoscope,
  TriangleAlert,
  Undo2,
  UserRound,
  Video,
  X,
} from "lucide-react";
import { Avatar as AvatarUi, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { alertasDaAudiencia, estadoNoVios, local, mesmoHorario, pendenteNoVios, type Contexto } from "@/lib/audiencias/agenda";
import { motivosDaConferencia } from "@/lib/audiencias/check";
import { ROTULO_MODALIDADE, ROTULO_MUDANCA, ROTULO_TIPO, type Audiencia, type Papel, type PessoaPauta, type RespostaConvite } from "@/lib/audiencias/tipos";
import { cn } from "@/lib/utils";
import { consultaProcessual } from "@/lib/vistagem/consulta-processual";
import { linkPastaVios, linkTarefaVios } from "@/lib/vistagem/vios-links";
import { NA_FAIXA } from "../vistagem/faixa-processo";
import { Aviso, Selo } from "../vistagem/ui";
import { Avatar, Chave, CiDoVios, LogoCliente, cidadeParaExibir, SeloOrigem, TextoComCi, cliente, diaPorExtenso, hora, iniciaisDe, mensagemDeErro, pautaApi, quando, textoDaOrigem, type DadosDaPauta } from "./comum";

/** A tarefa do VIOS desta audiência, pela última conferência, numa linha (para listas e textos). */
export function textoDoVios(aud: Audiencia): string {
  const estado = estadoNoVios(aud);
  if (!aud.viosConferidoEm && !aud.viosInicio) return "Ainda não conferido";
  if (!aud.viosTarefaCi && !aud.viosInicio) return aud.situacao === "cancelada" ? "Nenhuma tarefa aberta" : "Nenhuma tarefa de audiência no VIOS";
  const v = aud.viosInicio ? local(aud.viosInicio) : null;
  const dia = v ? (v.hora === "00:00" ? `${v.dia.slice(8, 10)}/${v.dia.slice(5, 7)}/${v.dia.slice(0, 4)} (sem horário)` : quando(aud.viosInicio)) : "—";
  const situacao = aud.viosSituacao === "concluida" ? "concluída" : aud.viosSituacao ?? "";
  const ci = aud.viosTarefaCi ? `CI ${aud.viosTarefaCi} · ` : "";
  const nota = estado === "confere" ? " · confere" : "";
  return `${ci}${dia} · ${situacao}${nota}${aud.viosConferidoEm ? ` (cópia de ${quando(aud.viosConferidoEm)})` : ""}`;
}

/** Posição da audiência aberta na lista da tela, para as setas "‹ 3 de 12 ›" (como a fila da Vistagem). */
export interface NavegacaoNaLista {
  posicao: number;
  total: number;
  anterior: string | null;
  proxima: string | null;
}

interface ItemDoHistorico {
  acao: string;
  de: string | null;
  para: string | null;
  motivo: string | null;
  feito_por: string | null;
  em: string;
}

function campoDeTexto(alvo: EventTarget | null): boolean {
  if (!(alvo instanceof HTMLElement)) return false;
  return alvo.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName);
}

/* ------------------------------------------------------------------ peças */

/** Bloco do corpo do modal: rótulo com ícone, ação à direita e o conteúdo. Um nível só (nada de cartão dentro de cartão). */
function Bloco({ titulo, icone: Icone, acao, children, className }: { titulo: string; icone: LucideIcon; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-[#dce9eb] bg-white shadow-[0_1px_2px_rgba(16,41,58,0.04)]", className)}>
      <header className="flex items-center justify-between gap-2 border-b border-[#eef3f5] px-4 py-2.5">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase text-[#285f7a]">
          <Icone className="size-3.5" aria-hidden />
          {titulo}
        </h3>
        {acao}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/** Uma informação com ícone em quadrado claro, rótulo pequeno e o valor. */
function Linha({ icone: Icone, rotulo, children }: { icone: LucideIcon; rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-1.5">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-[#e8f8f8] text-[#347796]" aria-hidden>
        <Icone className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted-foreground">{rotulo}</p>
        <div className="text-sm text-foreground">{children}</div>
      </div>
    </div>
  );
}

const RESPOSTA: Record<RespostaConvite, { icone: LucideIcon; classe: string; texto: string }> = {
  aceito: { icone: CircleCheck, classe: "text-emerald-700", texto: "Aceitou o convite" },
  recusado: { icone: CircleX, classe: "text-red-700", texto: "Recusou o convite" },
  provisorio: { icone: CircleHelp, classe: "text-amber-700", texto: "Aceitou como provisório" },
  sem_resposta: { icone: Clock, classe: "text-muted-foreground", texto: "Ainda não respondeu ao convite" },
};

/** Titular ou backup: foto grande, nome, a resposta ao convite do Outlook e o botão de trocar. */
function PessoaNaAudiencia({
  papel,
  pessoa,
  correspondente,
  resposta,
  podeTrocar,
  dicaTrocar,
  aoTrocar,
}: {
  papel: Papel;
  pessoa: PessoaPauta | null;
  correspondente?: string | null;
  resposta?: RespostaConvite;
  podeTrocar: boolean;
  dicaTrocar?: string;
  aoTrocar: () => void;
}) {
  const r = resposta ? RESPOSTA[resposta] : null;
  return (
    <div className="flex items-center gap-3 py-2">
      {correspondente ? (
        <span className="grid size-10 shrink-0 place-items-center rounded-full border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-800" aria-hidden>
          {iniciaisDe(correspondente)}
        </span>
      ) : (
        <Avatar pessoa={pessoa} className={cn("size-10 text-xs", !pessoa && "border-2")} />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase text-muted-foreground">{papel === "titular" ? "Titular" : "Backup"}</p>
        {correspondente ? (
          <p className="truncate text-sm font-semibold">
            {correspondente} <span className="ml-1 rounded-full bg-amber-50 px-1.5 text-xs font-semibold text-amber-800">Correspondente</span>
          </p>
        ) : pessoa ? (
          <p className="truncate text-sm font-semibold">{pessoa.nomeCurto}</p>
        ) : (
          <p className={cn("text-sm font-semibold", papel === "titular" ? "text-red-700" : "text-muted-foreground")}>{papel === "titular" ? "Sem titular" : "Sem backup"}</p>
        )}
        {r ? (
          <p className={cn("mt-0.5 flex items-center gap-1 text-xs", r.classe)}>
            <r.icone className="size-3.5 shrink-0" aria-hidden />
            {r.texto}
          </p>
        ) : null}
      </div>
      <Button size="sm" variant={pessoa || correspondente ? "outline" : "default"} onClick={aoTrocar} disabled={!podeTrocar} title={dicaTrocar}>
        <Repeat />
        {pessoa || correspondente ? "Trocar" : "Definir"}
      </Button>
    </div>
  );
}

type EstadoDaFonte = "confere" | "diverge" | "pendente" | "neutro";

const ESTADO_DA_FONTE: Record<EstadoDaFonte, { icone: LucideIcon; classe: string }> = {
  confere: { icone: CircleCheck, classe: "text-emerald-700" },
  diverge: { icone: TriangleAlert, classe: "text-red-700" },
  pendente: { icone: Clock, classe: "text-muted-foreground" },
  neutro: { icone: CircleHelp, classe: "text-muted-foreground" },
};

/** Uma das três fontes da conferência (tribunal, intimação e VIOS): o que ela diz e se bate. */
function Fonte({ titulo, icone: Icone, estado, resumo, children }: { titulo: string; icone: LucideIcon; estado: EstadoDaFonte; resumo: string; children: ReactNode }) {
  const { icone: IconeEstado, classe } = ESTADO_DA_FONTE[estado];
  return (
    <div className="min-w-0 px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#285f7a]">
        <Icone className="size-3.5" aria-hidden />
        {titulo}
      </p>
      <div className="mt-1.5 space-y-0.5 text-sm">{children}</div>
      <p className={cn("mt-2 flex items-center gap-1 text-xs font-medium", classe)}>
        <IconeEstado className="size-3.5 shrink-0" aria-hidden />
        {resumo}
      </p>
    </div>
  );
}

/** Quem fez: a rotina (leitura do PJe, do DJEN, conferência automática) ganha o robô; a pessoa, as iniciais ou a foto. */
function Autor({ nome, pessoas }: { nome: string | null; pessoas: Map<string, PessoaPauta> }) {
  if (!nome) return null;
  const automatico = /^(sistema|leitura|confer[eê]ncia autom|rotina)/i.test(nome);
  if (automatico)
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <Bot className="size-3.5 shrink-0" aria-hidden />
        {nome.replace(/^sistema:\s*/i, "")}
      </span>
    );
  const chave = nome.trim().toLowerCase();
  const pessoa = [...pessoas.values()].find((p) => p.nomeVios.toLowerCase() === chave || p.nomeCurto.toLowerCase() === chave) ?? null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
      {pessoa ? (
        <Avatar pessoa={pessoa} className="size-5" />
      ) : (
        <AvatarUi className="size-5 shrink-0 ring-1 ring-black/5" aria-hidden>
          <AvatarFallback className="bg-[#e8f1f5] text-[9px] font-semibold text-[#315f73]">{iniciaisDe(nome)}</AvatarFallback>
        </AvatarUi>
      )}
      <span className="truncate">{nome.split(" ").slice(0, 2).join(" ")}</span>
    </span>
  );
}

function iconeDaAcao(acao: string): LucideIcon {
  const a = acao.toLowerCase();
  if (a.startsWith("titular") || a.startsWith("backup") || a.startsWith("correspondente")) return UserRound;
  if (a.includes("desfeita")) return Undo2;
  if (a.includes("conferida")) return CircleCheck;
  if (a.includes("convite")) return Mail;
  if (a.includes("aviso") || a.includes("whatsapp")) return MessageCircle;
  if (a.includes("mudou") || a.includes("substitu")) return Repeat;
  if (a.includes("saiu") || a.includes("não compareceremos")) return CircleSlash;
  if (a.includes("completada")) return PencilLine;
  if (a.startsWith("data da")) return CalendarDays;
  return History;
}

const ROTULO_ACAO: Record<string, string> = { titular: "Troca de titular", backup: "Troca de backup", correspondente: "Correspondente" };

/** De/para do histórico: data em ISO vira "30/11/2026 às 11:20". */
function valorDoHistorico(valor: string | null): string {
  if (!valor) return "—";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valor)) return quando(valor);
  // "horario, link" (o que mudou no tribunal) vira "Horário mudou, Link mudou".
  const partes = valor.split(/,\s*/);
  if (partes.every((p) => p in ROTULO_MUDANCA)) return partes.map((p) => ROTULO_MUDANCA[p as keyof typeof ROTULO_MUDANCA]).join(", ");
  return valor;
}

/** Linha do tempo do histórico: ícone da ação, o que mudou, o motivo, quem fez e quando. */
function Historico({ itens, pessoas }: { itens: ItemDoHistorico[] | null; pessoas: Map<string, PessoaPauta> }) {
  if (itens === null)
    return (
      <p className="flex items-center gap-2 py-1 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        Carregando o histórico…
      </p>
    );
  if (!itens.length) return <p className="py-1 text-sm text-muted-foreground">Nada registrado ainda.</p>;
  return (
    <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-px before:bg-[#dce9eb]">
      {itens.map((h, i) => {
        const Icone = iconeDaAcao(h.acao);
        return (
          <li key={i} className="relative flex gap-3">
            <span className="relative z-10 grid size-7 shrink-0 place-items-center rounded-full border border-[#dce9eb] bg-white text-[#347796]" aria-hidden>
              <Icone className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-sm font-medium first-letter:uppercase">{ROTULO_ACAO[h.acao] ?? h.acao}</p>
                <span className="text-xs tabular-nums text-muted-foreground">{quando(h.em)}</span>
              </div>
              {h.de || h.para ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {h.de ? <span className="line-through decoration-muted-foreground/50">{valorDoHistorico(h.de)}</span> : null}
                  {h.de && h.para ? " → " : null}
                  {h.para ? <span className="text-foreground">{valorDoHistorico(h.para)}</span> : null}
                </p>
              ) : null}
              {h.motivo ? <p className="mt-0.5 text-xs text-muted-foreground">Motivo: {h.motivo}</p> : null}
              <p className="mt-1 text-xs">
                <Autor nome={h.feito_por} pessoas={pessoas} />
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Escolha curta em botões (no lugar do select do navegador). */
function Escolha<T extends string>({ valor, opcoes, aoMudar, rotulo }: { valor: T | ""; opcoes: { valor: T; rotulo: string; icone: LucideIcon }[]; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="inline-flex rounded-md border border-input bg-white p-0.5">
      {opcoes.map((o) => {
        const ativo = valor === o.valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={ativo}
            onClick={() => aoMudar(o.valor)}
            className={cn(
              "inline-flex min-h-8 items-center gap-1.5 rounded-[5px] px-3 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50",
              ativo ? "bg-[#347796] font-medium text-white" : "text-muted-foreground hover:bg-[#47cdd0]/10 hover:text-foreground"
            )}
          >
            <o.icone className="size-3.5" aria-hidden />
            {o.rotulo}
          </button>
        );
      })}
    </div>
  );
}

/** Setas da lista na faixa escura do topo (as mesmas da fila da Vistagem). */
function SetasDaLista({ navegacao, aoNavegar }: { navegacao: NavegacaoNaLista; aoNavegar: (id: string) => void }) {
  return (
    <div className="flex items-center gap-0.5">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className={NA_FAIXA}
        disabled={!navegacao.anterior}
        onClick={() => navegacao.anterior && aoNavegar(navegacao.anterior)}
        aria-label="Audiência anterior (seta para a esquerda)"
        title="Audiência anterior (←)"
      >
        <ChevronLeft />
      </Button>
      <span className="min-w-14 text-center text-xs tabular-nums text-white/75">
        {navegacao.posicao} de {navegacao.total}
      </span>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className={NA_FAIXA}
        disabled={!navegacao.proxima}
        onClick={() => navegacao.proxima && aoNavegar(navegacao.proxima)}
        aria-label="Próxima audiência (seta para a direita)"
        title="Próxima audiência (→)"
      >
        <ChevronRight />
      </Button>
    </div>
  );
}

const BOTAO_LINK_FAIXA = cn(
  "inline-flex h-8 max-w-full items-center gap-1.5 rounded-md border border-white/30 bg-white/10 pl-2 pr-1.5 text-xs text-white transition-colors duration-150 sm:h-9 sm:gap-2 sm:pl-2.5 sm:pr-2 sm:text-sm",
  "hover:border-white/60 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
);

/**
 * Os links do processo na faixa: o número abre a consulta do tribunal (e copia o número quando o tribunal só pesquisa
 * por formulário), o VIOS abre a tarefa da audiência ou, sem tarefa casada, a pasta. Botão contornado com o ícone de
 * "abre em outra aba", para ficar claro que é link. Ao lado, copiar o número.
 */
function LinksDoProcesso({ aud }: { aud: Audiencia }) {
  const [copiado, setCopiado] = useState(false);
  const consulta = consultaProcessual(aud.tribunal, aud.cnj);
  const copiar = (texto: string) =>
    navigator.clipboard?.writeText(texto).then(() => {
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1500);
    });
  const ciVios = aud.viosTarefaCi ?? aud.ciProcesso;
  return (
    <>
      {consulta ? (
        <a
          href={consulta.url}
          target="_blank"
          rel="noopener noreferrer"
          className={BOTAO_LINK_FAIXA}
          title={consulta.copiar ? `Abrir ${consulta.onde}: o número vai copiado, é só colar no campo do processo` : `Abrir o processo ${consulta.onde}`}
          onClick={() => {
            if (consulta.copiar) void copiar(consulta.copiar);
          }}
        >
          <Scale className="size-4 shrink-0 text-[#47cdd0]" aria-hidden />
          <span className="truncate font-medium tabular-nums">{aud.cnj}</span>
          <span className="hidden text-xs text-white/65 sm:inline">{aud.tribunal ? `no ${aud.tribunal}` : "no tribunal"}</span>
          <ExternalLink className="size-3.5 shrink-0 text-white/70" aria-hidden />
          <span className="sr-only">(abre {consulta.onde} em nova aba)</span>
        </a>
      ) : (
        <span className="inline-flex h-9 items-center gap-2 rounded-md bg-white/5 px-2.5 text-sm font-medium tabular-nums text-white/85">
          <Scale className="size-4 shrink-0 text-[#47cdd0]" aria-hidden />
          {aud.cnj}
        </span>
      )}
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className={NA_FAIXA}
        title={copiado ? "Copiado" : "Copiar o número do processo"}
        aria-label="Copiar o número do processo"
        onClick={() => void copiar(aud.cnj)}
      >
        {copiado ? <Check /> : <Copy />}
      </Button>
      {ciVios ? (
        <a
          href={aud.viosTarefaCi ? linkTarefaVios(aud.viosTarefaCi) : linkPastaVios(aud.ciProcesso!)}
          target="_blank"
          rel="noreferrer"
          className={BOTAO_LINK_FAIXA}
          title={aud.viosTarefaCi ? "Abrir a tarefa da audiência no VIOS" : "Sem tarefa de audiência casada: abre o processo no VIOS"}
        >
          <ClipboardList className="size-4 shrink-0 text-[#47cdd0]" aria-hidden />
          <span className="font-medium">
            {aud.viosTarefaCi ? "Tarefa" : "Processo"} <span className="tabular-nums">{ciVios}</span>
          </span>
          <span className="hidden text-xs text-white/65 sm:inline">no VIOS</span>
          <ExternalLink className="size-3.5 shrink-0 text-white/70" aria-hidden />
          <span className="sr-only">(abre em nova aba)</span>
        </a>
      ) : null}
    </>
  );
}

/** Link curto da sala: "zoom.us/j/123…". */
function linkCurto(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname}`;
  } catch {
    return url;
  }
}

/* ------------------------------------------------------------------ modal */

/**
 * O detalhe da audiência, em modal centralizado: a faixa azul-marinho com o cliente, quando e onde, quem vai, o
 * tribunal × a intimação × o VIOS lado a lado, o comparecimento e os campos da equipe, e o histórico em linha do
 * tempo. Abre da Pauta e do Check Conferências; com `navegacao`, as setas (e ← →) passam para a vizinha da lista.
 */
export function DetalheAudiencia({
  aud,
  dados,
  contexto,
  aoFechar,
  aoAtualizar,
  aoTrocar,
  navegacao,
  aoNavegar,
  aoConferir,
}: {
  aud: Audiencia | null;
  dados: DadosDaPauta | null;
  contexto: Contexto;
  aoFechar: () => void;
  aoAtualizar: (aud: Audiencia) => void;
  aoTrocar: (aud: Audiencia, papel: Papel) => void;
  navegacao?: NavegacaoNaLista | null;
  aoNavegar?: (id: string) => void;
  /** Quem abre o modal cuida do "Conferido no VIOS" (o Check, para poder desfazer). Sem isto, o modal confere sozinho. */
  aoConferir?: (aud: Audiencia) => Promise<void> | void;
}) {
  const [campos, setCampos] = useState({ modalidadeEquipe: "", correspondente: "", observacao: "", linkSala: "", periciaTipo: "", data: "", hora: "" });
  const [historico, setHistorico] = useState<ItemDoHistorico[] | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Abre em leitura; "Editar" troca os campos da equipe para o formulário no mesmo modal (DESIGN.md).
  const [editando, setEditando] = useState(false);
  // "Mudar data e hora" abre a edição com o foco na hora da perícia, sem rolar o modal até o Correspondente.
  const [focoNaData, setFocoNaData] = useState(false);
  useEffect(() => {
    if (!editando) setFocoNaData(false);
  }, [editando]);

  const iniciais = useMemo(
    () =>
      aud
        ? {
            modalidadeEquipe: aud.modalidadeEquipe ?? "",
            correspondente: aud.correspondente ?? "",
            observacao: aud.observacao ?? "",
            linkSala: aud.linkFonte === "manual" ? aud.linkSala ?? "" : "",
            periciaTipo: aud.periciaTipo ?? "",
            // Na perícia, a equipe muda a data e a hora (08/12/2026); 00:00 é "sem horário" (o VIOS não deu a hora).
            data: local(aud.inicio).dia,
            hora: local(aud.inicio).hora === "00:00" ? "" : local(aud.inicio).hora,
          }
        : null,
    [aud]
  );

  // Trocou de audiência: sai da edição e limpa o erro.
  useEffect(() => {
    setErro(null);
    setEditando(false);
  }, [aud?.id]);

  // Fora da edição, os campos acompanham a audiência (que pode mudar por outra pessoa ou pelo robô); assim o
  // "Salvar" só manda o que a pessoa mudou de fato, sem desfazer o que chegou depois.
  useEffect(() => {
    if (!editando && iniciais) setCampos(iniciais);
  }, [iniciais, editando]);

  // O histórico: zera ao trocar de audiência, relê quando algo dela muda (conferência, troca, comparecimento, campos)
  // e descarta a resposta que chega atrasada de outra audiência.
  const idDoHistorico = useRef<string | null>(null);
  const chaveDoHistorico = aud
    ? [aud.id, aud.inicio, aud.mudancaConferidaEm, aud.titularId, aud.backupId, aud.naoComparecer, aud.correspondente, aud.observacao, aud.modalidadeEquipe, aud.linkSala, aud.periciaTipo].join("|")
    : "";
  useEffect(() => {
    if (!aud) return;
    let vivo = true;
    if (idDoHistorico.current !== aud.id) {
      idDoHistorico.current = aud.id;
      setHistorico(null);
    }
    pautaApi
      .get<{ historico: ItemDoHistorico[] }>(`/${aud.id}`)
      .then((r) => vivo && setHistorico(r.historico))
      .catch(() => vivo && setHistorico([]));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDoHistorico]);

  // ← e → passam de audiência (fora dos campos de texto, onde as setas movem o cursor).
  useEffect(() => {
    if (!aud || !navegacao || !aoNavegar || editando) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || campoDeTexto(e.target)) return;
      // Outro modal por cima (a troca de titular): as setas são dele, não desta audiência.
      if (document.querySelectorAll('[role="dialog"]').length > 1) return;
      const destino = e.key === "ArrowLeft" ? navegacao.anterior : e.key === "ArrowRight" ? navegacao.proxima : null;
      if (!destino) return;
      e.preventDefault();
      aoNavegar(destino);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aud, navegacao, aoNavegar, editando]);

  if (!aud || !dados || !iniciais) return null;
  const alertas = alertasDaAudiencia(aud, contexto).filter((a) => a.tipo !== "cedo");
  const graves = alertas.filter((a) => a.grave);
  const leves = alertas.filter((a) => !a.grave);
  const motivos = motivosDaConferencia(aud);
  const pendente = pendenteNoVios(aud);
  const designada = aud.situacao === "designada";
  const cancelada = aud.situacao === "cancelada";
  const quandoLocal = local(aud.inicio);
  const titular = aud.titularId ? contexto.pessoas.get(aud.titularId) ?? null : null;
  const backup = aud.backupId ? contexto.pessoas.get(aud.backupId) ?? null : null;
  const correspondente = aud.correspondente?.trim() || null;
  const respostas = contexto.respostas?.get(aud.id);
  const mudou = JSON.stringify(campos) !== JSON.stringify(iniciais);
  // Só a perícia tem a data e a hora mudadas aqui (08/12/2026): as outras vêm do tribunal.
  const podeMudarData = aud.tipo === "pericia" && designada;
  const dataInvalida = podeMudarData && editando && (!/^\d{4}-\d{2}-\d{2}$/.test(campos.data) || (campos.hora !== "" && !/^\d{2}:\d{2}$/.test(campos.hora)));
  const podeLinkManual = aud.modalidadeTribunal !== "presencial" && (!aud.linkSala || aud.linkFonte === "manual");
  const ModalidadeIcone = aud.modalidadeTribunal === "presencial" ? MapPin : Video;
  const cidade = cidadeParaExibir(aud.orgao);
  const detalhesDaVara = [aud.ritoSumarissimo ? "Rito sumaríssimo" : null, aud.juizoDigital ? "Juízo 100% Digital" : null, cidade ? `Fórum de ${cidade}` : null].filter(Boolean).join(" · ");

  // As três fontes da conferência.
  const mudancas = !cancelada && !aud.mudancaConferidaEm ? aud.mudancas : [];
  const estadoTribunal: EstadoDaFonte = cancelada ? "diverge" : mudancas.length ? "diverge" : "confere";
  const resumoTribunal = cancelada ? "Cancelada no tribunal" : mudancas.length ? mudancas.map((m) => ROTULO_MUDANCA[m]).join(", ") : aud.origem === "vios" ? "A confirmar no tribunal" : "Designada";
  const djenBate = aud.djenInicio ? mesmoHorario(aud.inicio, aud.djenInicio) : null;
  const estadoDjen: EstadoDaFonte = !aud.djenConferidoEm ? "pendente" : !aud.djenData ? "neutro" : djenBate === false ? "diverge" : "confere";
  const resumoDjen = !aud.djenConferidoEm ? "Ainda não conferida" : !aud.djenData ? "Sem intimação com esta data" : djenBate === false ? "Horário diferente do tribunal" : "Bate com o tribunal";
  const estadoV = estadoNoVios(aud);
  const estadoVios: EstadoDaFonte = motivos.some((m) => m === "falta" || m === "horario" || m === "aberta" || m === "concluida")
    ? "diverge"
    : !aud.viosConferidoEm && !aud.viosInicio
      ? "pendente"
      : estadoV === "confere" || aud.mudancaConferidaEm
        ? "confere"
        : "neutro";
  const resumoVios = motivos.includes("falta")
    ? "Falta no VIOS"
    : motivos.includes("horario")
      ? "Data diferente no VIOS"
      : motivos.includes("aberta")
        ? "Tarefa ainda aberta no VIOS"
        : motivos.includes("concluida")
          ? "Concluída no VIOS antes da hora"
          : estadoVios === "pendente"
            ? "Ainda não conferida"
            : estadoVios === "confere"
              ? aud.mudancaConferidaEm && estadoV !== "confere"
                ? "Conferida pela equipe"
                : "Bate com o tribunal"
              : "Sem conferência";

  async function salvar() {
    if (!aud) return;
    setSalvando(true);
    setErro(null);
    try {
      // Só o que a pessoa mudou: o resto fica como está no banco (pode ter mudado depois que o modal abriu).
      const corpo: Record<string, unknown> = {};
      if (campos.correspondente !== iniciais!.correspondente) corpo.correspondente = campos.correspondente || null;
      if (campos.observacao !== iniciais!.observacao) corpo.observacao = campos.observacao || null;
      if (aud.modalidadeTribunal === "hibrida" && campos.modalidadeEquipe !== iniciais!.modalidadeEquipe) corpo.modalidadeEquipe = campos.modalidadeEquipe || null;
      if ((!aud.linkSala || aud.linkFonte === "manual") && campos.linkSala !== iniciais!.linkSala) corpo.linkSala = campos.linkSala || null;
      if (aud.tipo === "pericia" && campos.periciaTipo !== iniciais!.periciaTipo) corpo.periciaTipo = campos.periciaTipo || null;
      // Sem hora, fica 00:00 ("sem horário"), como a tarefa do VIOS sem hora. Horário de Brasília.
      if (aud.tipo === "pericia" && (campos.data !== iniciais!.data || campos.hora !== iniciais!.hora)) corpo.inicio = `${campos.data}T${campos.hora || "00:00"}:00-03:00`;
      if (!Object.keys(corpo).length) {
        setEditando(false);
        return;
      }
      const { audiencia } = await pautaApi.patch<{ audiencia: Audiencia }>(`/${aud.id}`, corpo);
      aoAtualizar(audiencia);
      setEditando(false);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  }

  /** "Não compareceremos (BP)": sai da distribuição, do WhatsApp e do Outlook; o convite já mandado é cancelado. */
  async function marcarComparecimento(naoComparecer: boolean) {
    if (!aud) return;
    setSalvando(true);
    setErro(null);
    try {
      const { audiencia } = await pautaApi.patch<{ audiencia: Audiencia }>(`/${aud.id}`, { naoComparecer });
      aoAtualizar(audiencia);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  }

  async function conferir() {
    if (!aud) return;
    setSalvando(true);
    setErro(null);
    try {
      if (aoConferir) await aoConferir(aud);
      else {
        await pautaApi.post(`/conferir`, { ids: [aud.id] });
        aoAtualizar({ ...aud, mudancaConferidaEm: new Date().toISOString() });
      }
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  }

  const textoOrigem = textoDaOrigem(aud);

  return (
    <Dialog open={Boolean(aud)} onOpenChange={(v) => (!v ? aoFechar() : null)}>
      <DialogContent showCloseButton={false} className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        {/* Faixa azul-marinho, como a do processo na Vistagem: o cliente, quando, como e os links. */}
        <div className={cn("px-4 pb-3 pt-3 text-white sm:px-5 sm:pb-4", cancelada ? "bg-[#5b2a30]" : "bg-[#10293a]")}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <Selo tom="escuro" className="bg-white/15 text-white ring-white/25" titulo={aud.tipoDescricao ?? undefined}>
                {ROTULO_TIPO[aud.tipo]}
              </Selo>
              {aud.tribunal ? (
                <Selo tom="escuro" icone={Landmark} className="bg-white/15 text-white ring-white/25">
                  {aud.tribunal}
                </Selo>
              ) : null}
              {cancelada ? (
                <Selo tom="escuro" icone={CircleSlash} className="bg-white font-semibold text-[#8f1d26] ring-white">
                  Cancelada no tribunal
                </Selo>
              ) : null}
              {aud.naoComparecer ? (
                <Selo tom="escuro" className="bg-white/90 text-[#10293a] ring-white">
                  Não compareceremos (BP)
                </Selo>
              ) : null}
              {aud.exCliente ? (
                <Selo tom="escuro" className="bg-white/90 text-[#8f1d26] ring-white">
                  Ex-Cliente
                </Selo>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {navegacao && aoNavegar && navegacao.total > 1 && !editando ? <SetasDaLista navegacao={navegacao} aoNavegar={aoNavegar} /> : null}
              <DialogClose asChild>
                <Button type="button" size="icon-sm" variant="ghost" className={NA_FAIXA} aria-label="Fechar">
                  <X />
                </Button>
              </DialogClose>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-3 sm:mt-3 sm:gap-3.5">
            <LogoCliente aud={aud} tamanho="lg" className="size-11 rounded-lg bg-white ring-2 ring-white/20 sm:size-14" />
            <div className="min-w-0">
              <DialogTitle className="truncate text-lg font-semibold leading-tight text-white sm:text-xl">{cliente(aud)}</DialogTitle>
              <DialogDescription className="mt-0.5 truncate text-sm text-white/70">
                {aud.parteContraria ? <>× {aud.parteContraria}</> : "Sem a parte contrária no VIOS"}
              </DialogDescription>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm sm:mt-3.5">
            <span className={cn("inline-flex items-center gap-1.5 font-semibold", cancelada && "line-through decoration-white/60")}>
              <CalendarDays className="size-4 text-[#47cdd0]" aria-hidden />
              {diaPorExtenso(quandoLocal.dia)}
              <span className="text-white/50">·</span>
              <span className="tabular-nums">{hora(aud.inicio)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-white/85">
              <ModalidadeIcone className="size-4 text-[#47cdd0]" aria-hidden />
              {aud.modalidadeTribunal ? ROTULO_MODALIDADE[aud.modalidadeTribunal] : "Modalidade a completar"}
              {aud.modalidadeTribunal === "hibrida" && aud.modalidadeEquipe ? ` · vamos ${aud.modalidadeEquipe === "video" ? "online" : "presencial"}` : null}
            </span>
          </div>

          {/* Os links do processo como botões (tribunal e VIOS), para não parecerem texto solto. */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:mt-3 sm:gap-2">
            <LinksDoProcesso aud={aud} />
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-[#f7fbfc] px-5 py-4">
          {graves.length || leves.length || textoOrigem ? (
            <div className="space-y-2">
              {graves.length || leves.length ? (
                <Aviso tom={graves.length ? "erro" : "alerta"} titulo={graves.length ? "Pede atenção" : "Vale olhar"}>
                  <ul className="mt-1 space-y-1 whitespace-normal">
                    {[...graves, ...leves].map((a) => (
                      <li key={a.tipo + a.texto} className="flex items-start gap-2">
                        <span className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", a.grave ? "bg-red-600" : "bg-amber-500")} aria-hidden />
                        <span className={cn(!a.grave && graves.length ? "text-amber-900" : undefined)}>
                          <TextoComCi texto={a.texto} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </Aviso>
              ) : null}
              {textoOrigem ? (
                <Aviso tom="info" titulo={<span className="inline-flex flex-wrap items-center gap-1.5">De onde veio <SeloOrigem aud={aud} /></span>}>
                  {textoOrigem}
                </Aviso>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <Bloco titulo="Onde e como" icone={MapPin}>
              <Linha icone={Landmark} rotulo="Vara">
                <p>{[aud.orgao, aud.sala].filter(Boolean).join(" · ") || "—"}</p>
                {detalhesDaVara ? <p className="text-xs text-muted-foreground">{detalhesDaVara}</p> : null}
              </Linha>
              <Linha icone={FileText} rotulo="No tribunal">
                {aud.tipoDescricao ?? ROTULO_TIPO[aud.tipo]}
              </Linha>
              {aud.tipo === "pericia" ? (
                // 01/12/2026: médica ou técnica, para a cor na pauta; vem do texto da tarefa no VIOS ou daqui.
                <Linha icone={aud.periciaTipo === "tecnica" ? HardHat : Stethoscope} rotulo="Perícia">
                  {editando ? (
                    <Escolha
                      rotulo="Tipo da perícia"
                      valor={campos.periciaTipo as "medica" | "tecnica" | ""}
                      aoMudar={(v) => setCampos({ ...campos, periciaTipo: v })}
                      opcoes={[
                        { valor: "medica", rotulo: "Médica", icone: Stethoscope },
                        { valor: "tecnica", rotulo: "Técnica", icone: HardHat },
                      ]}
                    />
                  ) : aud.periciaTipo ? (
                    aud.periciaTipo === "medica" ? "Médica" : "Técnica"
                  ) : (
                    <span className="font-medium text-amber-800">Médica ou técnica? (Editar)</span>
                  )}
                </Linha>
              ) : null}
              <Linha icone={ModalidadeIcone} rotulo="Modalidade">
                {aud.modalidadeTribunal ? ROTULO_MODALIDADE[aud.modalidadeTribunal] : <span className="font-medium text-amber-800">A completar</span>}
                {aud.modalidadeTribunal === "hibrida" && !editando ? (
                  <p className={cn("text-xs", aud.modalidadeEquipe ? "text-muted-foreground" : "font-medium text-amber-800")}>
                    {aud.modalidadeEquipe ? `A equipe vai ${aud.modalidadeEquipe === "video" ? "online" : "presencial"}` : "Falta dizer como a equipe vai (Editar)"}
                  </p>
                ) : null}
                {aud.modalidadeTribunal === "hibrida" && editando ? (
                  <div className="mt-1.5">
                    <p className="mb-1 text-xs text-muted-foreground">Como a equipe vai</p>
                    <Escolha
                      rotulo="Como a equipe vai"
                      valor={campos.modalidadeEquipe as "video" | "presencial" | ""}
                      aoMudar={(v) => setCampos({ ...campos, modalidadeEquipe: v })}
                      opcoes={[
                        { valor: "video", rotulo: "Online", icone: Video },
                        { valor: "presencial", rotulo: "Presencial", icone: MapPin },
                      ]}
                    />
                  </div>
                ) : null}
              </Linha>
              {aud.modalidadeTribunal !== "presencial" ? (
                <Linha icone={Link2} rotulo="Sala">
                  {aud.linkSala ? (
                    <div className="space-y-1">
                      <Button asChild size="sm" className="max-w-full">
                        <a href={aud.linkSala} target="_blank" rel="noreferrer" title={aud.linkSala}>
                          <Video />
                          <span className="truncate">Entrar na sala</span>
                        </a>
                      </Button>
                      <p className="truncate font-mono text-xs text-muted-foreground" title={aud.linkSala}>
                        {linkCurto(aud.linkSala)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {aud.linkFonte === "pje"
                          ? "Link do PJe"
                          : aud.linkFonte === "djen"
                            ? `Link da intimação${aud.linkFonteData ? ` de ${aud.linkFonteData.slice(8, 10)}/${aud.linkFonteData.slice(5, 7)}/${aud.linkFonteData.slice(0, 4)}` : ""}`
                            : "Colocado à mão"}
                      </p>
                      {aud.linkAnterior ? <p className="truncate font-mono text-xs text-muted-foreground line-through" title="Link anterior">{linkCurto(aud.linkAnterior)}</p> : null}
                    </div>
                  ) : (
                    <p className="font-medium text-amber-800">Sem link ainda</p>
                  )}
                  {podeLinkManual && editando ? (
                    <Input
                      className="mt-1.5 h-9"
                      value={campos.linkSala}
                      onChange={(e) => setCampos({ ...campos, linkSala: e.target.value })}
                      placeholder="Colar o link, se veio por outro meio"
                      aria-label="Link da sala (se veio por outro meio)"
                    />
                  ) : null}
                </Linha>
              ) : null}
            </Bloco>

            <Bloco titulo="Quem vai" icone={UserRound}>
              <div className="divide-y divide-[#eef3f5]">
                <PessoaNaAudiencia
                  papel="titular"
                  pessoa={titular}
                  correspondente={correspondente}
                  resposta={titular ? respostas?.titular : undefined}
                  podeTrocar={designada && !correspondente}
                  dicaTrocar={correspondente ? "O titular é o correspondente. Para pôr alguém do escritório, apague o correspondente e salve." : undefined}
                  aoTrocar={() => aoTrocar(aud, "titular")}
                />
                <PessoaNaAudiencia papel="backup" pessoa={backup} resposta={backup ? respostas?.backup : undefined} podeTrocar={designada} aoTrocar={() => aoTrocar(aud, "backup")} />
              </div>
              <div className="mt-2 flex items-center justify-between gap-3 rounded-md bg-[#f7fbfc] px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{aud.naoComparecer ? "Não compareceremos (BP)" : "O escritório vai a esta audiência"}</p>
                  <p className="text-xs text-muted-foreground">
                    {aud.naoComparecer ? "Fora da distribuição, do WhatsApp e do Outlook; o convite foi cancelado." : "Desligue se o escritório não vai: sai da distribuição e dos avisos."}
                  </p>
                </div>
                <Chave rotulo="O escritório vai a esta audiência" ligado={!aud.naoComparecer} desabilitado={salvando || !designada} aoMudar={(vai) => void marcarComparecimento(!vai)} />
              </div>
            </Bloco>
          </div>

          <Bloco titulo="Tribunal × intimação × VIOS" icone={ClipboardList} acao={aud.viosConferidoEm ? <span className="text-xs text-muted-foreground">VIOS de {quando(aud.viosConferidoEm)}</span> : null}>
            <div className="-mx-4 -my-3 grid divide-y divide-[#eef3f5] md:grid-cols-3 md:divide-x md:divide-y-0">
              <Fonte titulo={aud.origem === "jusbr" ? "Tribunal (Jus.br)" : aud.origem === "outlook" ? "Agenda do Outlook" : aud.origem === "vios" ? "Tribunal (a confirmar)" : "Tribunal (PJe)"} icone={Landmark} estado={estadoTribunal} resumo={resumoTribunal}>
                {podeMudarData && editando ? (
                  // Perícia (08/12/2026): qualquer pessoa da equipe acerta o dia e a hora; a leitura do VIOS não desfaz.
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">Data e hora da perícia</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DatePickerField value={campos.data} onChange={(v) => setCampos({ ...campos, data: v })} className="w-[10.5rem]" endYear={Number(quandoLocal.dia.slice(0, 4)) + 1} />
                      <Input
                        type="time"
                        step={60}
                        className="h-9 w-[6.75rem] tabular-nums"
                        value={campos.hora}
                        onChange={(e) => setCampos({ ...campos, hora: e.target.value })}
                        aria-label="Hora da perícia"
                        autoFocus={focoNaData}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">Sem hora, fica &quot;sem horário&quot;. Acerte também a tarefa no VIOS.</p>
                  </div>
                ) : (
                  <>
                    <p className={cn("font-medium tabular-nums", cancelada && "line-through")}>
                      {quandoLocal.dia.slice(8, 10)}/{quandoLocal.dia.slice(5, 7)}/{quandoLocal.dia.slice(0, 4)} às {hora(aud.inicio)}
                    </p>
                    {aud.inicioOriginal ? <p className="text-xs font-medium text-amber-800">Mudada pela equipe (antes: {quando(aud.inicioOriginal)})</p> : null}
                    <p className="text-xs text-muted-foreground">Lida em {quando(aud.lidaEm)}</p>
                    {podeMudarData ? (
                      <Button type="button" variant="link" size="sm" className="mt-0.5 h-auto px-0"
                        onClick={() => {
                          setFocoNaData(true);
                          setEditando(true);
                        }}
                      >
                        <PencilLine />
                        Mudar data e hora
                      </Button>
                    ) : null}
                  </>
                )}
              </Fonte>
              <Fonte titulo="Intimação (DJEN)" icone={Newspaper} estado={estadoDjen} resumo={resumoDjen}>
                {aud.djenData ? (
                  <>
                    <p className="font-medium tabular-nums">{aud.djenInicio ? quando(aud.djenInicio) : "Sem horário na intimação"}</p>
                    <p className="text-xs text-muted-foreground">
                      Publicada em {aud.djenData.slice(8, 10)}/{aud.djenData.slice(5, 7)}/{aud.djenData.slice(0, 4)}
                      {aud.djenModalidade ? ` · ${ROTULO_MODALIDADE[aud.djenModalidade]}` : ""}
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">—</p>
                )}
              </Fonte>
              <Fonte titulo="VIOS" icone={ClipboardList} estado={estadoVios} resumo={resumoVios}>
                {aud.viosTarefaCi || aud.viosInicio ? (
                  <>
                    <p className={cn("font-medium tabular-nums", motivos.includes("horario") && "text-red-700")}>
                      {aud.viosInicio ? (local(aud.viosInicio).hora === "00:00" ? `${local(aud.viosInicio).dia.slice(8, 10)}/${local(aud.viosInicio).dia.slice(5, 7)}/${local(aud.viosInicio).dia.slice(0, 4)} (sem horário)` : quando(aud.viosInicio)) : "Sem data"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {aud.viosTarefaCi ? (
                        <>
                          Tarefa <CiDoVios ci={aud.viosTarefaCi} />
                        </>
                      ) : null}
                      {aud.viosSituacao ? ` · ${aud.viosSituacao === "concluida" ? "concluída" : aud.viosSituacao}` : ""}
                    </p>
                  </>
                ) : (
                  <p className={cn(motivos.includes("falta") ? "font-medium text-red-700" : "text-muted-foreground")}>{aud.viosConferidoEm ? "Sem tarefa de audiência" : "—"}</p>
                )}
              </Fonte>
            </div>
          </Bloco>

          <Bloco
            titulo="Equipe"
            icone={PencilLine}
            acao={editando && mudou ? <span className="text-xs font-medium text-amber-800">Alterações não salvas</span> : null}
          >
            {editando ? (
              <div className="space-y-3">
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">Correspondente (contratação externa)</span>
                  <Input className="h-9" value={campos.correspondente} onChange={(e) => setCampos({ ...campos, correspondente: e.target.value })} placeholder="Nome ou escritório" autoFocus={!focoNaData} />
                  <span className="block text-xs text-muted-foreground">
                    {correspondente
                      ? "O correspondente é o titular e a pessoa do escritório é a backup. Apagando o nome, ela volta a ser a titular."
                      : "Ao salvar, o correspondente vira o titular e a titular atual passa a backup (recebe o convite como opcional)."}
                  </span>
                </label>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">Observação</span>
                  <Textarea className="min-h-16" value={campos.observacao} onChange={(e) => setCampos({ ...campos, observacao: e.target.value })} placeholder="Algo que a equipe precisa saber sobre esta audiência" />
                </label>
              </div>
            ) : (
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
                <dt className="text-xs font-medium text-muted-foreground sm:pt-0.5">Correspondente</dt>
                <dd>{correspondente ?? <span className="text-muted-foreground">Nenhum (vai alguém do escritório)</span>}</dd>
                <dt className="text-xs font-medium text-muted-foreground sm:pt-0.5">Observação</dt>
                <dd className="whitespace-pre-wrap">{aud.observacao?.trim() || <span className="text-muted-foreground">Sem observação</span>}</dd>
              </dl>
            )}
          </Bloco>

          <Bloco titulo="Histórico" icone={History}>
            <Historico itens={historico} pessoas={contexto.pessoas} />
          </Bloco>

          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e6eef0] bg-white px-5 py-3">
          <div className="min-w-0 text-xs text-muted-foreground">
            {pendente ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
                <TriangleAlert className="size-3.5" aria-hidden />
                Pede conferência no VIOS
              </span>
            ) : aud.mudancaConferidaEm ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <CircleCheck className="size-3.5" aria-hidden />
                Conferida em {quando(aud.mudancaConferidaEm)}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {editando ? (
              <>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setCampos(iniciais);
                    setEditando(false);
                  }}
                  disabled={salvando}
                >
                  Cancelar
                </Button>
                <Button onClick={() => void salvar()} disabled={salvando || !mudou || dataInvalida}>
                  {salvando ? <LoaderCircle className="animate-spin" /> : null}
                  Salvar
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setEditando(true)}>
                  <PencilLine />
                  Editar
                </Button>
                {pendente ? (
                  <Button onClick={() => void conferir()} disabled={salvando}>
                    <CircleCheck />
                    Conferido no VIOS
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
