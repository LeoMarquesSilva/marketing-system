"use client";

import { useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronUp, ExternalLink, ImagePlus, LoaderCircle, Lock, Mail, RefreshCw, Reply, Send, Settings2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  assuntoDeResposta,
  comCopiaObrigatoria,
  conversaDosEventos,
  destinatariosDaResposta,
  htmlComImagens,
  IMAGEM_DA_ASSINATURA_MAXIMA,
  separarEmails,
  textoSemImagens,
  TIPOS_DA_IMAGEM_DA_ASSINATURA,
  type AssinaturaDoEmail,
  type Contato,
  type EventoNegociacao,
  type ImagemDaAssinatura,
} from "@/lib/processos/negociacao";
import type { ConfiguracaoDosAcordos } from "@/lib/processos/negociacao-server";
import type { ResultadoDaConferencia } from "@/lib/processos/negociacao-conversa-server";
import { cn } from "@/lib/utils";
import { DialogoAcao } from "../vistagem/dialogo-acao";
import { Aviso, Campo } from "../vistagem/ui";
import { formatarDataHora, mensagemDeErro, processosApi } from "./processos-api";

const BASE = "/acordos-trabalhistas";

export const listaDeEmails = (texto: string) => separarEmails(texto);
const juntar = (lista: string[]) => lista.join("; ");

/** Uma linha do cabeçalho do e-mail, como no Outlook: rótulo à esquerda, campo à direita. */
function LinhaDoCabecalho({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-[#e6eef0] px-3 py-1.5 last:border-b-0">
      <span className="w-16 shrink-0 text-xs font-medium text-muted-foreground">{rotulo}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const EMAIL_VALIDO = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

/**
 * Para e Cc como no Outlook: cada endereço vira uma etiqueta (vermelha se não é e-mail), e ao digitar aparecem os
 * endereços já usados e os dos advogados. Enter, Tab, ";" ou "," confirmam; Backspace no campo vazio apaga o último.
 * O valor continua sendo o texto "a; b" (o que o envio já lê).
 */
export function CampoDeDestinatarios({
  valor,
  onChange,
  sugestoes = [],
  fixos = [],
  rotulo,
  placeholder,
}: {
  valor: string;
  onChange: (valor: string) => void;
  sugestoes?: Contato[];
  /** Endereços que vão sempre (a equipe em cópia): aparecem travados, sem o ×. */
  fixos?: string[];
  rotulo: string;
  placeholder?: string;
}) {
  const [digitando, setDigitando] = useState("");
  const [destaque, setDestaque] = useState(0);
  const [aberto, setAberto] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const enderecos = separarEmails(valor).filter((item) => !fixos.includes(item));
  const nomes = new Map(sugestoes.map((item) => [item.email, item.nome]));
  const termo = digitando.trim().toLowerCase();
  const opcoes = termo
    ? sugestoes.filter((item) => !enderecos.includes(item.email) && !fixos.includes(item.email) && (item.email.includes(termo) || (item.nome ?? "").toLowerCase().includes(termo))).slice(0, 8)
    : [];

  function confirmar(texto: string) {
    const novos = separarEmails(texto);
    if (novos.length) onChange([...new Set([...enderecos, ...novos])].join("; "));
    setDigitando("");
    setDestaque(0);
  }

  function tirar(endereco: string) {
    onChange(enderecos.filter((item) => item !== endereco).join("; "));
    campo.current?.focus();
  }

  function teclar(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === "ArrowDown" && opcoes.length) {
      evento.preventDefault();
      setDestaque((atual) => (atual + 1) % opcoes.length);
    } else if (evento.key === "ArrowUp" && opcoes.length) {
      evento.preventDefault();
      setDestaque((atual) => (atual - 1 + opcoes.length) % opcoes.length);
    } else if (evento.key === "Enter" || evento.key === ";" || evento.key === "," || (evento.key === "Tab" && termo)) {
      if (!termo) return;
      evento.preventDefault();
      // Um e-mail completo digitado vale como está; senão, entra a sugestão marcada (como no Outlook).
      const sugerida = aberto && opcoes.length && !EMAIL_VALIDO.test(termo) ? opcoes[Math.min(destaque, opcoes.length - 1)].email : null;
      confirmar(sugerida ?? digitando);
    } else if (evento.key === "Backspace" && !digitando && enderecos.length) {
      tirar(enderecos[enderecos.length - 1]);
    } else if (evento.key === "Escape" && aberto) {
      evento.stopPropagation();
      setAberto(false);
    }
  }

  function colar(evento: ClipboardEvent<HTMLInputElement>) {
    const texto = evento.clipboardData.getData("text");
    if (!/[;,\s]/.test(texto.trim())) return;
    evento.preventDefault();
    confirmar(`${digitando} ${texto}`);
  }

  return (
    <div className="relative">
      <div className="flex min-h-8 flex-wrap items-center gap-1 py-0.5" onClick={() => campo.current?.focus()}>
        {fixos.map((endereco) => (
          <span
            key={`fixo-${endereco}`}
            title="Vai sempre em cópia (Envio): não dá para tirar no e-mail"
            className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#183f50] py-0.5 pl-2 pr-2.5 text-xs text-white"
          >
            <Lock className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{nomes.get(endereco) ? `${nomes.get(endereco)} <${endereco}>` : endereco}</span>
          </span>
        ))}
        {enderecos.map((endereco) => {
          const valido = EMAIL_VALIDO.test(endereco);
          const nome = nomes.get(endereco);
          return (
            <span
              key={endereco}
              title={valido ? endereco : `${endereco} não é um e-mail válido`}
              className={cn(
                "inline-flex max-w-full items-center gap-1 rounded-full py-0.5 pl-2.5 pr-1 text-xs",
                valido ? "bg-[#e8f1f4] text-[#10293a]" : "bg-red-50 text-red-700 ring-1 ring-red-200"
              )}
            >
              <span className="truncate">{nome ? `${nome} <${endereco}>` : endereco}</span>
              <button type="button" onClick={(evento) => { evento.stopPropagation(); tirar(endereco); }} className="rounded-full p-0.5 hover:bg-black/10" aria-label={`Tirar ${endereco}`}>
                <X className="size-3" />
              </button>
            </span>
          );
        })}
        <input
          ref={campo}
          value={digitando}
          onChange={(evento) => {
            setDigitando(evento.target.value);
            setAberto(true);
            setDestaque(0);
          }}
          onKeyDown={teclar}
          onPaste={colar}
          onFocus={() => setAberto(true)}
          onBlur={() => {
            setAberto(false);
            if (digitando.trim()) confirmar(digitando);
          }}
          placeholder={enderecos.length || fixos.length ? "" : placeholder}
          aria-label={rotulo}
          autoComplete="off"
          className="h-7 min-w-40 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
        />
      </div>
      {aberto && opcoes.length ? (
        <ul role="listbox" aria-label={`Sugestões para ${rotulo}`} className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-md border border-[#dce9eb] bg-white py-1 shadow-lg">
          {opcoes.map((item, indice) => (
            <li key={item.email} role="option" aria-selected={indice === destaque}>
              <button
                type="button"
                onMouseDown={(evento) => {
                  evento.preventDefault();
                  confirmar(item.email);
                }}
                onMouseEnter={() => setDestaque(indice)}
                className={cn("flex w-full flex-col px-3 py-1.5 text-left", indice === destaque ? "bg-[#eef6f8]" : "hover:bg-[#f7fbfc]")}
              >
                {item.nome ? <span className="truncate text-sm text-[#10293a]">{item.nome}</span> : null}
                <span className={cn("truncate", item.nome ? "text-xs text-muted-foreground" : "text-sm text-[#10293a]")}>{item.email}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const campoSemBorda = "h-8 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0";

const urlDaImagem = (imagem: ImagemDaAssinatura) => `data:${imagem.tipo};base64,${imagem.base64}`;

/** A assinatura como vai no fim do e-mail (a do Outlook, com texto e imagens, ou a imagem de Envio). */
export function AssinaturaNoEmail({ assinatura, vazia }: { assinatura: AssinaturaDoEmail | null | undefined; vazia?: ReactNode }) {
  if (!assinatura) return vazia ? <p className="text-xs text-amber-800">{vazia}</p> : null;
  return (
    <div className="rounded-md border border-dashed border-[#dce9eb] bg-white px-3 py-2">
      <p className="mb-1 text-[11px] text-muted-foreground">
        {assinatura.origem === "outlook"
          ? `Assinatura do Outlook, no fim do e-mail${assinatura.mensagemEm ? ` (do e-mail enviado em ${formatarDataHora(assinatura.mensagemEm)})` : ""}`
          : "Imagem da assinatura (de Envio), no fim do e-mail"}
      </p>
      <iframe title="Assinatura" sandbox="" srcDoc={`<body style="margin:0;font-family:Calibri,Arial,sans-serif;font-size:11pt">${htmlComImagens(assinatura)}</body>`} className="h-44 w-full resize-y border-0 bg-white" />
    </div>
  );
}

/**
 * O e-mail como no Outlook: De (a caixa que envia), Para, Cc, Assunto e o texto. `antesDoTexto` entra entre o
 * cabeçalho e o corpo (ex.: os processos do e-mail).
 */
export function CompositorDeEmail({
  de,
  para,
  onPara,
  cc,
  onCc,
  assunto,
  onAssunto,
  texto,
  onTexto,
  dicaDoTexto,
  antesDoTexto,
  assinatura,
  contatos,
  ccFixos,
}: {
  de: string | null;
  para: string;
  onPara: (valor: string) => void;
  cc: string;
  onCc: (valor: string) => void;
  assunto: string;
  onAssunto?: (valor: string) => void;
  texto: string;
  onTexto: (valor: string) => void;
  dicaDoTexto?: ReactNode;
  antesDoTexto?: ReactNode;
  assinatura?: AssinaturaDoEmail | null;
  /** Endereços já usados, sugeridos ao digitar em Para e Cc. */
  contatos?: Contato[];
  /** Sempre em cópia (a equipe, de Envio): travados no Cc. */
  ccFixos?: string[];
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-md border border-[#dce9eb] bg-white">
        <LinhaDoCabecalho rotulo="De">
          <p className={cn("truncate text-sm", de ? "text-[#10293a]" : "text-amber-800")}>{de ?? "Sem caixa para enviar: configure em Envio."}</p>
        </LinhaDoCabecalho>
        <LinhaDoCabecalho rotulo="Para">
          <CampoDeDestinatarios valor={para} onChange={onPara} sugestoes={contatos} rotulo="Para" placeholder="Digite o nome ou o e-mail" />
        </LinhaDoCabecalho>
        <LinhaDoCabecalho rotulo="Cc">
          <CampoDeDestinatarios valor={cc} onChange={onCc} sugestoes={contatos} fixos={ccFixos} rotulo="Cc" placeholder="Em cópia" />
        </LinhaDoCabecalho>
        <LinhaDoCabecalho rotulo="Assunto">
          {onAssunto ? (
            <Input value={assunto} onChange={(evento) => onAssunto(evento.target.value)} className={cn(campoSemBorda, "font-medium")} aria-label="Assunto" />
          ) : (
            <p className="truncate text-sm font-medium">{assunto}</p>
          )}
        </LinhaDoCabecalho>
      </div>
      {antesDoTexto}
      <div className="space-y-1">
        <Textarea value={texto} rows={14} onChange={(evento) => onTexto(evento.target.value)} className="min-h-64 bg-white font-sans text-sm leading-relaxed" aria-label="Texto do e-mail" />
        {dicaDoTexto ? <p className="text-xs text-muted-foreground">{dicaDoTexto}</p> : null}
      </div>
      <AssinaturaNoEmail assinatura={assinatura} />
    </div>
  );
}

/** O resumo da confirmação (antes de qualquer e-mail sair). */
export function ResumoDoEnvio({
  de,
  para,
  cc,
  assunto,
  texto,
  extra,
  assinatura,
}: {
  de: string | null;
  para: string[];
  cc: string[];
  assunto: string;
  texto: string;
  extra?: ReactNode;
  assinatura?: AssinaturaDoEmail | null;
}) {
  const linha = (rotulo: string, valor: ReactNode) => (
    <div className="flex gap-3">
      <dt className="w-16 shrink-0 text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="min-w-0 flex-1 break-words font-medium">{valor}</dd>
    </div>
  );
  return (
    <>
      <dl className="space-y-1.5 text-sm">
        {linha("De", de)}
        {linha("Para", para.join(", "))}
        {cc.length ? linha("Cc", cc.join(", ")) : null}
        {linha("Assunto", assunto)}
        {extra}
      </dl>
      <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border border-[#dce9eb] bg-[#f7fbfc] p-3 font-sans text-sm">{texto}</pre>
      <AssinaturaNoEmail assinatura={assinatura} />
    </>
  );
}

/* ------------------------------------------------------------ configuração */

/** A caixa que envia os e-mails de acordo e a cópia padrão (ex.: a caixa da equipe trabalhista). */
export function DialogoConfiguracaoDoEnvio({
  configuracao,
  assinaturaAtual,
  caixaAtual,
  onFechar,
  onSalvo,
}: {
  configuracao: ConfiguracaoDosAcordos;
  /** A assinatura que sai hoje com o e-mail da caixa que envia. */
  assinaturaAtual: AssinaturaDoEmail | null;
  caixaAtual: string | null;
  onFechar: () => void;
  onSalvo: (configuracao: ConfiguracaoDosAcordos) => void;
}) {
  const [doOutlook, setDoOutlook] = useState<AssinaturaDoEmail | null>(assinaturaAtual);
  const [buscando, setBuscando] = useState(false);
  const [avisoBusca, setAvisoBusca] = useState("");

  async function buscarNoOutlook() {
    setBuscando(true);
    setAvisoBusca("");
    try {
      const caixa = (remetente.trim() || caixaAtual || "").toLowerCase();
      const resposta = await processosApi.post<{ caixa: string; assinatura: AssinaturaDoEmail | null; diagnostico: string | null }>(`${BASE}/configuracao`, { acao: "buscar_assinatura", caixa });
      setDoOutlook(resposta.assinatura);
      setAvisoBusca(
        resposta.assinatura?.origem === "outlook"
          ? `Assinatura achada no Outlook de ${resposta.caixa}.${resposta.diagnostico ? ` ${resposta.diagnostico}` : ""}`
          : `Não achei assinatura nos e-mails enviados por ${resposta.caixa}. ${resposta.diagnostico ?? ""} Mande um e-mail pelo Outlook com a assinatura e busque de novo, ou use a imagem abaixo.`
      );
    } catch (falha) {
      setAvisoBusca(mensagemDeErro(falha));
    } finally {
      setBuscando(false);
    }
  }

  const [remetente, setRemetente] = useState(configuracao.remetente ?? "");
  const [cc, setCc] = useState(juntar(configuracao.cc));
  const [assinatura, setAssinatura] = useState(configuracao.assinatura ?? "");
  const [imagem, setImagem] = useState<ImagemDaAssinatura | null>(configuracao.assinaturaImagem);
  const arquivo = useRef<HTMLInputElement>(null);

  function escolherImagem(lista: FileList | null) {
    const escolhido = lista?.[0];
    if (!escolhido) return;
    setErro("");
    if (!TIPOS_DA_IMAGEM_DA_ASSINATURA.includes(escolhido.type)) return setErro("A imagem da assinatura precisa ser PNG, JPG ou GIF.");
    if (escolhido.size > IMAGEM_DA_ASSINATURA_MAXIMA) return setErro("A imagem da assinatura passa de 300 KB: use uma menor.");
    const leitor = new FileReader();
    leitor.onload = () => {
      const url = String(leitor.result ?? "");
      setImagem({ nome: escolhido.name, tipo: escolhido.type, base64: url.slice(url.indexOf(",") + 1) });
    };
    leitor.readAsDataURL(escolhido);
  }
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function salvar() {
    setSalvando(true);
    setErro("");
    try {
      const resposta = await processosApi.put<{ configuracao: ConfiguracaoDosAcordos }>(`${BASE}/configuracao`, { remetente: remetente.trim(), cc: listaDeEmails(cc), assinatura, assinaturaImagem: imagem });
      onSalvo(resposta.configuracao);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <DialogoAcao
      aberto
      onFechar={onFechar}
      ocupado={salvando}
      icone={Settings2}
      titulo="Envio dos e-mails de acordo"
      descricao="Vale para todos os e-mails de acordo trabalhista, de quem estiver logado."
      rodape={
        <>
          <Button variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando || !configuracao.disponivel}>
            {salvando ? <LoaderCircle className="animate-spin" /> : null} Salvar
          </Button>
        </>
      }
    >
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      {!configuracao.disponivel ? <Aviso tom="alerta">Falta aplicar a migration das conversas dos acordos (20261127210000) para guardar a configuração.</Aviso> : null}
      <Campo rotulo="Caixa que envia" dica="A caixa do Microsoft 365 de onde os e-mails saem e onde as respostas chegam. Vazia: sai da caixa de quem está logado.">
        <Input value={remetente} onChange={(evento) => setRemetente(evento.target.value)} placeholder="nome@escritorio.com.br" inputMode="email" />
      </Campo>
      <Campo
        rotulo="Sempre em cópia (equipe trabalhista)"
        dica="O e-mail do grupo da equipe: vai em cópia em todo e-mail de acordo e em toda resposta, e não dá para tirar no e-mail. Mais de um? Separe com ponto e vírgula."
      >
        <Input value={cc} onChange={(evento) => setCc(evento.target.value)} placeholder="equipe@escritorio.com.br" inputMode="email" />
      </Campo>
      <Campo
        rotulo="Assinatura do Outlook"
        dica="Vem sozinha: o sistema pega a assinatura (texto e imagens) do último e-mail enviado pela caixa que envia e põe no fim de cada e-mail, como o Outlook faz. Trocou a assinatura no Outlook? Mande um e-mail por lá e busque de novo."
      >
        <div className="space-y-2">
          <AssinaturaNoEmail assinatura={doOutlook?.origem === "outlook" ? doOutlook : null} vazia="Nenhuma assinatura do Outlook guardada para esta caixa ainda." />
          <Button type="button" size="sm" variant="outline" onClick={() => void buscarNoOutlook()} disabled={buscando}>
            {buscando ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Buscar no Outlook de novo
          </Button>
          {avisoBusca ? <p className="text-xs text-muted-foreground">{avisoBusca}</p> : null}
        </div>
      </Campo>
      <Campo
        rotulo="Assinatura em texto"
        dica="Só quando o Outlook não tem assinatura: vai no fim do texto do e-mail. Vazia: o nome de quem está logado."
      >
        <Textarea value={assinatura} onChange={(evento) => setAssinatura(evento.target.value)} rows={5} placeholder={"Nome\nCargo | OAB\nEscritório\nTelefone"} maxLength={1500} />
      </Campo>
      <Campo
        rotulo="Imagem da assinatura (reserva)"
        dica="Só quando o Outlook não tem assinatura: PNG ou JPG, até 300 KB, embutida no fim do e-mail."
      >
        <div className="space-y-2">
          {imagem ? (
            <div className="rounded-md border border-[#dce9eb] bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- prévia em data: */}
              <img src={urlDaImagem(imagem)} alt="Imagem da assinatura" className="max-h-40 max-w-full object-contain" />
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <input ref={arquivo} type="file" accept={TIPOS_DA_IMAGEM_DA_ASSINATURA.join(",")} className="hidden" onChange={(evento) => { escolherImagem(evento.target.files); evento.target.value = ""; }} />
            <Button type="button" size="sm" variant="outline" onClick={() => arquivo.current?.click()}>
              <ImagePlus /> {imagem ? "Trocar imagem" : "Escolher imagem"}
            </Button>
            {imagem ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setImagem(null)}>
                <Trash2 /> Tirar a imagem
              </Button>
            ) : null}
          </div>
        </div>
      </Campo>
      {configuracao.atualizadoPorNome ? (
        <p className="text-xs text-muted-foreground">
          Alterado por {configuracao.atualizadoPorNome}
          {configuracao.atualizadoEm ? ` em ${formatarDataHora(configuracao.atualizadoEm)}` : ""}.
        </p>
      ) : null}
    </DialogoAcao>
  );
}

/* ------------------------------------------------------------ conversa */

function MensagemDaConversa({ evento, processoId, onResponder }: { evento: EventoNegociacao; processoId: string; onResponder?: () => void }) {
  const [aberta, setAberta] = useState(false);
  const [completo, setCompleto] = useState<{ carregando: boolean; html: string; erro: string } | null>(null);
  const recebida = evento.tipo === "email_recebido";
  const corpo = textoSemImagens(evento.corpo ?? "");
  const longo = corpo.split("\n").length > 10 || corpo.length > 900;

  async function abrirCompleto() {
    if (completo && !completo.erro) return setCompleto(null);
    setCompleto({ carregando: true, html: "", erro: "" });
    try {
      const resposta = await processosApi.get<{ email: { html: string } }>(`${BASE}/${processoId}/mensagem?id=${encodeURIComponent(evento.mensagemId ?? "")}`);
      setCompleto({ carregando: false, html: resposta.email.html, erro: "" });
    } catch (falha) {
      setCompleto({ carregando: false, html: "", erro: mensagemDeErro(falha) });
    }
  }

  return (
    <li className={cn("overflow-hidden rounded-lg border", recebida ? "border-emerald-200" : "border-[#dce9eb]")}>
      <div className={cn("flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2", recebida ? "bg-emerald-50" : "bg-[#f7fbfc]")}>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
            recebida ? "bg-emerald-600 text-white" : "bg-[#285f7a] text-white"
          )}
        >
          {recebida ? <ArrowDownLeft className="size-3" aria-hidden /> : <ArrowUpRight className="size-3" aria-hidden />}
          {recebida ? "Recebido" : evento.tipo === "email_rascunho" ? "Rascunho (.eml)" : "Enviado"}
        </span>
        <div className="min-w-0 flex-1 text-xs leading-relaxed">
          <p className="truncate">
            <span className="text-muted-foreground">De </span>
            <span className="font-medium text-[#10293a]">{evento.remetente ?? "—"}</span>
          </p>
          <p className="truncate">
            <span className="text-muted-foreground">Para </span>
            {evento.para.join(", ") || "—"}
          </p>
          {evento.cc.length ? (
            <p className="truncate">
              <span className="text-muted-foreground">Cc </span>
              {evento.cc.join(", ")}
            </p>
          ) : null}
        </div>
        <span className="shrink-0 text-xs font-medium tabular-nums text-[#10293a]">{formatarDataHora(evento.mensagemEm ?? evento.quando)}</span>
      </div>
      <div className="space-y-2 bg-white px-3 py-2">
        {completo?.html ? (
          <iframe title="E-mail completo" sandbox="" srcDoc={completo.html} className="h-[28rem] w-full resize-y rounded-md border border-[#e6eef0] bg-white" />
        ) : corpo ? (
          <p className={cn("whitespace-pre-wrap text-sm text-[#24323d]", !aberta && longo && "line-clamp-[10]")}>{corpo}</p>
        ) : (
          <p className="text-xs text-muted-foreground">Sem texto.</p>
        )}
        {completo?.erro ? <p className="text-xs text-red-700">{completo.erro}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          {longo && !completo?.html ? (
            <Button size="xs" variant="ghost" onClick={() => setAberta((atual) => !atual)}>
              {aberta ? <ChevronUp /> : <ChevronDown />} {aberta ? "Mostrar menos" : "Mostrar tudo"}
            </Button>
          ) : null}
          {evento.mensagemId && evento.caixa ? (
            <Button size="xs" variant="outline" onClick={() => void abrirCompleto()} disabled={completo?.carregando} title="Abre o e-mail como no Outlook, com as imagens (assinatura)">
              {completo?.carregando ? <LoaderCircle className="animate-spin" /> : <ExternalLink />} {completo?.html ? "Voltar ao texto" : "Ver como no Outlook"}
            </Button>
          ) : null}
          {onResponder ? (
            <Button size="xs" variant="outline" onClick={onResponder} className="ml-auto">
              <Reply /> Responder
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/**
 * A conversa por e-mail da negociação (como no Outlook, do mais antigo ao mais novo), com a conferência das
 * respostas e a resposta pela própria tela (confirmada antes de sair).
 */
export function ConversaDoAcordo({
  processoId,
  eventos,
  ccPadrao,
  assinatura,
  assinaturaDoEmail,
  contatos,
  envioPeloOutlook,
  onAtualizar,
}: {
  processoId: string;
  eventos: EventoNegociacao[] | null;
  ccPadrao: string[];
  /** Vai no fim da resposta, como no e-mail de acordo. */
  assinatura?: string | null;
  /** Prévia da assinatura que sai no fim da resposta (o servidor usa a da caixa da conversa). */
  assinaturaDoEmail?: AssinaturaDoEmail | null;
  contatos?: Contato[];
  envioPeloOutlook: boolean;
  onAtualizar: () => void;
}) {
  const [conferindo, setConferindo] = useState(false);
  const [aviso, setAviso] = useState("");
  const [resposta, setResposta] = useState<{ evento: EventoNegociacao; para: string; cc: string; texto: string; confirmando: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const conversa = eventos ? conversaDosEventos(eventos) : [];

  async function conferir() {
    setConferindo(true);
    setAviso("");
    try {
      const resultado = await processosApi.post<ResultadoDaConferencia>(`${BASE}/respostas`, { processoIds: [processoId] });
      setAviso(resultado.aviso ?? (resultado.novas ? `${resultado.novas} e-mail${resultado.novas === 1 ? "" : "s"} novo${resultado.novas === 1 ? "" : "s"} na conversa.` : "Nada novo na conversa."));
      if (resultado.novas) onAtualizar();
    } catch (falha) {
      setAviso(mensagemDeErro(falha));
    } finally {
      setConferindo(false);
    }
  }

  function responder(evento: EventoNegociacao) {
    const destino = destinatariosDaResposta(evento, evento.caixa);
    destino.cc = destino.cc.filter((item) => !ccPadrao.includes(item));
    setErro("");
    setResposta({ evento, para: juntar(destino.para), cc: juntar(destino.cc), texto: assinatura?.trim() ? `\n\n${assinatura.trim()}` : "", confirmando: false });
  }

  async function enviarResposta() {
    if (!resposta) return;
    setEnviando(true);
    setErro("");
    try {
      await processosApi.post(`${BASE}/email`, {
        acao: "responder",
        confirmado: true,
        processoId,
        mensagemId: resposta.evento.mensagemId,
        para: listaDeEmails(resposta.para),
        cc: comCopiaObrigatoria(listaDeEmails(resposta.para), listaDeEmails(resposta.cc), ccPadrao),
        texto: resposta.texto,
      });
      setResposta(null);
      setAviso("Resposta enviada. Ela aparece na conversa na próxima conferência.");
      onAtualizar();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
      setResposta((atual) => (atual ? { ...atual, confirmando: false } : atual));
    } finally {
      setEnviando(false);
    }
  }

  const ultimaAcompanhada = [...conversa].reverse().find((evento) => evento.mensagemId && evento.caixa);

  return (
    <section aria-label="Conversa por e-mail" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-1 text-xs font-semibold uppercase text-[#285f7a]">
          <Mail className="size-3.5" aria-hidden /> Conversa por e-mail
        </h3>
        <Button size="xs" variant="outline" onClick={() => void conferir()} disabled={conferindo} className="ml-auto" title="Busca na caixa do Outlook as respostas e o que a equipe mandou nesta conversa">
          {conferindo ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Conferir respostas
        </Button>
        {ultimaAcompanhada && envioPeloOutlook ? (
          <Button size="xs" onClick={() => responder(ultimaAcompanhada)}>
            <Reply /> Responder
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        Os e-mails desta negociação, do mais antigo ao mais novo. &quot;Conferir respostas&quot; busca na caixa do Outlook o que chegou (a resposta do advogado
        aparece como <span className="font-medium text-emerald-700">Recebido</span>).
      </p>
      {aviso ? <Aviso tom={/permiss|não está configurado|não foi encontrada|recusou/i.test(aviso) ? "alerta" : "info"}>{aviso}</Aviso> : null}
      {eventos === null ? (
        <p className="text-xs text-muted-foreground">Carregando…</p>
      ) : conversa.length ? (
        <ul className="max-h-[28rem] space-y-2 overflow-y-auto pr-1">
          {conversa.map((evento) => (
            <MensagemDaConversa key={evento.id} evento={evento} processoId={processoId} onResponder={evento.mensagemId && evento.caixa && envioPeloOutlook ? () => responder(evento) : undefined} />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">Nenhum e-mail ainda.</p>
      )}

      {resposta ? (
        <DialogoAcao
          aberto
          onFechar={() => (resposta.confirmando ? setResposta({ ...resposta, confirmando: false }) : setResposta(null))}
          ocupado={enviando}
          icone={resposta.confirmando ? Send : Reply}
          titulo={resposta.confirmando ? "Confirmar a resposta" : "Responder"}
          descricao={resposta.confirmando ? "A resposta sai agora, na mesma conversa do Outlook, com o histórico citado abaixo." : "Fica na mesma conversa do Outlook; o histórico vai citado abaixo do seu texto."}
          className="sm:max-w-3xl"
          rodape={
            resposta.confirmando ? (
              <>
                <Button variant="outline" onClick={() => setResposta({ ...resposta, confirmando: false })} disabled={enviando}>
                  Voltar
                </Button>
                <Button onClick={() => void enviarResposta()} disabled={enviando}>
                  {enviando ? <LoaderCircle className="animate-spin" /> : <Send />} Confirmar e enviar
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setResposta(null)}>
                  Cancelar
                </Button>
                <Button onClick={() => setResposta({ ...resposta, confirmando: true })} disabled={!listaDeEmails(resposta.para).length || !resposta.texto.trim()}>
                  <Send /> Enviar…
                </Button>
              </>
            )
          }
        >
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          {resposta.confirmando ? (
            <ResumoDoEnvio de={resposta.evento.caixa} para={listaDeEmails(resposta.para)} cc={comCopiaObrigatoria(listaDeEmails(resposta.para), listaDeEmails(resposta.cc), ccPadrao)} assunto={assuntoDeResposta(resposta.evento.assunto)} texto={resposta.texto} assinatura={assinaturaDoEmail} />
          ) : (
            <CompositorDeEmail
              de={resposta.evento.caixa}
              para={resposta.para}
              onPara={(valor) => setResposta({ ...resposta, para: valor })}
              cc={resposta.cc}
              onCc={(valor) => setResposta({ ...resposta, cc: valor })}
              ccFixos={ccPadrao.filter((item) => !listaDeEmails(resposta.para).includes(item))}
              assunto={assuntoDeResposta(resposta.evento.assunto)}
              texto={resposta.texto}
              onTexto={(valor) => setResposta({ ...resposta, texto: valor })}
              dicaDoTexto="O e-mail respondido vai citado abaixo do seu texto, como no Outlook."
              assinatura={assinaturaDoEmail}
              contatos={contatos}
            />
          )}
        </DialogoAcao>
      ) : null}
    </section>
  );
}
