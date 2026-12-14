"use client";

import { useState, type ReactNode } from "react";
import { History, Pencil } from "lucide-react";
import { LIMITE_TEXTO, OPCOES_REAGENDADO, type CampoEditavel, type PrazoDoDia } from "@/lib/gestao-prazos/tipos";
import { cn } from "@/lib/utils";
import { linkTarefaVios } from "@/lib/vistagem/vios-links";
import { CnjNoTribunal } from "../pauta/comum";
import { Seletor, SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Selo } from "../vistagem/ui";
import { diaMes, nomeCurto, quando } from "./comum";

/** Colunas do quadro quando há largura (o Painel é o container); sem largura, a linha vira um cartão com rótulos. */
export const COLUNAS_FATAIS =
  "@5xl:grid-cols-[minmax(11rem,1.6fr)_minmax(6rem,0.8fr)_5.25rem_5.25rem_5.25rem_minmax(8.5rem,1fr)_minmax(8.5rem,1fr)_minmax(6rem,0.7fr)]";
export const COLUNAS_D1 = "@5xl:grid-cols-[minmax(11rem,1.6fr)_minmax(6rem,0.8fr)_5.25rem_5.25rem_5.25rem_minmax(8.5rem,1fr)_minmax(8.5rem,1fr)]";

const OPCOES: OpcaoSeletor[] = OPCOES_REAGENDADO.map((o) => ({ valor: o.valor, rotulo: o.rotulo }));

export type Preencher = (prazo: PrazoDoDia, campo: CampoEditavel, valor: boolean | string | null) => void;

/** Sim / Não em dois botões; clicar de novo no escolhido deixa em branco. */
function SimNao({
  valor,
  rotulo,
  aoMudar,
  somenteLeitura = false,
}: {
  valor: boolean | null;
  rotulo: string;
  aoMudar: (valor: boolean | null) => void;
  somenteLeitura?: boolean;
}) {
  if (somenteLeitura) return <span className="block text-sm text-foreground">{valor === null ? "—" : valor ? "Sim" : "Não"}</span>;
  return (
    <div role="group" aria-label={rotulo} className="inline-flex h-8 overflow-hidden rounded-md border border-input bg-white shadow-xs">
      {([true, false] as const).map((opcao) => (
        <button
          key={String(opcao)}
          type="button"
          aria-pressed={valor === opcao}
          aria-label={`${rotulo}: ${opcao ? "Sim" : "Não"}`}
          onClick={() => aoMudar(valor === opcao ? null : opcao)}
          className={cn(
            "w-10 cursor-pointer text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#47cdd0]",
            !opcao && "border-l border-input",
            valor !== opcao ? "text-muted-foreground hover:bg-[#f6fafb] hover:text-foreground" : opcao ? "bg-emerald-700 text-white" : "bg-amber-100 text-amber-900"
          )}
        >
          {opcao ? "Sim" : "Não"}
        </button>
      ))}
    </div>
  );
}

/** Nota de uma linha: texto que vira campo ao clicar. Salva no Enter ou ao sair; Esc desfaz. */
function Nota({
  valor,
  rotulo,
  aoSalvar,
  somenteLeitura = false,
}: {
  valor: string | null;
  rotulo: string;
  aoSalvar: (valor: string | null) => void;
  somenteLeitura?: boolean;
}) {
  const [rascunho, setRascunho] = useState<string | null>(null);
  if (somenteLeitura) return valor ? <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{valor}</p> : null;
  if (rascunho === null)
    return (
      <button
        type="button"
        onClick={() => setRascunho(valor ?? "")}
        aria-label={valor ? `Editar ${rotulo}: ${valor}` : `Escrever ${rotulo}`}
        className="inline-flex max-w-full cursor-pointer items-start gap-1 rounded-sm text-left text-xs text-muted-foreground transition-colors duration-150 hover:text-[#285f7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
      >
        <Pencil className="mt-0.5 size-3 shrink-0" aria-hidden />
        <span className="min-w-0 [overflow-wrap:anywhere]">{valor ?? rotulo}</span>
      </button>
    );
  const concluir = () => {
    const texto = rascunho.trim() || null;
    setRascunho(null);
    if (texto !== valor) aoSalvar(texto);
  };
  return (
    <input
      autoFocus
      value={rascunho}
      maxLength={LIMITE_TEXTO}
      aria-label={rotulo}
      onChange={(e) => setRascunho(e.target.value)}
      onBlur={concluir}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setRascunho(null);
      }}
      className="h-8 w-full min-w-0 rounded-md border border-[#47cdd0] bg-white px-2 text-xs outline-none ring-[3px] ring-[#47cdd0]/18"
    />
  );
}

/** Célula com o rótulo da coluna, que só aparece quando a linha vira cartão. */
function Celula({ rotulo, className, children }: { rotulo: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <span className="block text-xs font-medium text-muted-foreground @5xl:hidden">{rotulo}</span>
      {children}
    </div>
  );
}

/** A baixa no VIOS é só referência: quem responde a coluna é o jurídico. */
function BaixaNoVios({ em, rotulo }: { em: string | null; rotulo: string }) {
  if (!em) return null;
  return (
    <span className="block text-xs tabular-nums text-muted-foreground" title={`${rotulo} com baixa no VIOS em ${diaMes(em)}`}>
      VIOS {diaMes(em)}
    </span>
  );
}

export function LinhaPrazo({
  prazo: p,
  pessoas,
  acompanha,
  destacado,
  preencher,
  abrirHistorico,
}: {
  prazo: PrazoDoDia;
  pessoas: string[];
  acompanha: boolean;
  /** Acabou de ser mudado por outra pessoa. */
  destacado: boolean;
  preencher: Preencher;
  abrirHistorico: (prazo: PrazoDoDia) => void;
}) {
  const fatal = p.quadro === "fatal";
  const nomes = [...new Set([p.revisorVios, p.responsavelRevisao, ...pessoas].filter((nome): nome is string => Boolean(nome)))];
  const opcoesDeRevisor: OpcaoSeletor[] = nomes.map((nome) => ({ valor: nome, rotulo: nome, descricao: nome === p.revisorVios ? "Revisor no VIOS" : null }));
  const mudouDeData = p.viosSituacao !== "Cancelada" && p.viosData !== null && p.viosData !== p.dataTarefa;

  return (
    <li
      className={cn(
        "grid grid-cols-2 gap-x-3 gap-y-3 px-4 py-3 transition-colors duration-700 @xl:grid-cols-3 @5xl:items-start",
        fatal ? COLUNAS_FATAIS : COLUNAS_D1,
        destacado ? "bg-[#47cdd0]/25" : p.protocolado ? "bg-emerald-50" : "bg-white"
      )}
    >
      <div className="col-span-full min-w-0 space-y-0.5 @5xl:col-span-1">
        <a
          href={linkTarefaVios(p.ci)}
          target="_blank"
          rel="noopener noreferrer"
          title="Abrir a tarefa no VIOS"
          className="rounded-sm text-sm font-medium text-foreground hover:text-[#285f7a] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
        >
          {p.tarefa ?? "Tarefa sem nome"}
        </a>
        <p className="truncate text-xs text-muted-foreground" title={p.carteira ?? undefined}>
          {p.carteira ?? "Sem carteira"}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {p.cnj ? <CnjNoTribunal cnj={p.cnj} /> : <span>Sem CNJ</span>}
          <span className="tabular-nums">CI {p.ci}</span>
        </p>
        {fatal || mudouDeData || p.viosSituacao === "Cancelada" ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {fatal ? <Selo tom="perigo">Protocolar era {diaMes(p.dataTarefa)}</Selo> : null}
            {p.viosSituacao === "Cancelada" ? <Selo tom="alerta">Cancelada no VIOS</Selo> : null}
            {mudouDeData ? <Selo tom="alerta">No VIOS, agora {diaMes(p.viosData)}</Selo> : null}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => abrirHistorico(p)}
          title="Ver o histórico do prazo"
          className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors duration-150 hover:text-[#285f7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
        >
          <History className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{p.atualizadoPor ? `${nomeCurto(p.atualizadoPor)}, ${quando(p.atualizadoEm)}` : "Ninguém preencheu ainda"}</span>
        </button>
      </div>

      <Celula rotulo="Resp. pelo protocolo" className="col-span-full @5xl:col-span-1">
        <p className="text-sm text-foreground">{p.responsaveisProtocolo.join(", ") || "—"}</p>
      </Celula>

      <Celula rotulo="Enviado">
        <SimNao valor={p.enviado} rotulo="Enviado" aoMudar={(v) => preencher(p, "enviado", v)} />
        <BaixaNoVios em={p.viosEnviadoEm} rotulo="Enviar" />
      </Celula>
      <Celula rotulo="Revisado">
        <SimNao valor={p.revisado} rotulo="Revisado" aoMudar={(v) => preencher(p, "revisado", v)} />
        <BaixaNoVios em={p.viosRevisadoEm} rotulo="Revisar" />
      </Celula>
      <Celula rotulo="Protocolado">
        <SimNao valor={p.protocolado} rotulo="Protocolado" aoMudar={(v) => preencher(p, "protocolado", v)} />
        <BaixaNoVios em={p.viosProtocoladoEm} rotulo="Protocolar" />
      </Celula>

      <Celula rotulo="Reagendado / Cancelado">
        <Seletor
          rotulo="Reagendado / Cancelado"
          valor={p.reagendado ?? ""}
          onChange={(v) => preencher(p, "reagendado", v || null)}
          opcoes={OPCOES}
          todos={{ rotulo: "Em branco" }}
          rotuloVazio={<span className="text-muted-foreground">Escolha…</span>}
          className="px-2 data-[size=default]:h-8"
        />
        <Nota valor={p.observacao} rotulo="Observação" aoSalvar={(v) => preencher(p, "observacao", v)} />
      </Celula>

      <Celula rotulo="Resp. pela revisão">
        <SeletorBusca
          rotulo="Responsável pela Revisão"
          valor={p.responsavelRevisao ?? ""}
          onChange={(v) => preencher(p, "responsavelRevisao", v || null)}
          opcoes={opcoesDeRevisor}
          todos={{ rotulo: "Em branco" }}
          rotuloVazio={<span className="truncate text-muted-foreground">Escolha…</span>}
          buscaPlaceholder="Buscar pessoa…"
          className="h-8 px-2"
        />
        {p.revisorVios && p.revisorVios !== p.responsavelRevisao ? (
          <span className="block truncate text-xs text-muted-foreground" title={`Revisor no VIOS: ${p.revisorVios}`}>
            VIOS {nomeCurto(p.revisorVios)}
          </span>
        ) : null}
      </Celula>

      {fatal ? (
        <Celula rotulo="Conta como fatal?">
          <SimNao valor={p.computavelFatal} rotulo="Computável como fatal?" aoMudar={(v) => preencher(p, "computavelFatal", v)} somenteLeitura={!acompanha} />
          <Nota valor={p.computavelMotivo} rotulo="Motivo" aoSalvar={(v) => preencher(p, "computavelMotivo", v)} somenteLeitura={!acompanha} />
        </Celula>
      ) : null}
    </li>
  );
}
