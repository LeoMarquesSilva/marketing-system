"use client";

import type { ReactNode } from "react";
import { CircleCheck, History } from "lucide-react";
import { OPCOES_REAGENDADO, rotuloReagendado, type CampoEditavel, type PrazoDoDia, type Quadro } from "@/lib/gestao-prazos/tipos";
import { cn } from "@/lib/utils";
import { chaveNome } from "@/lib/vistagem/agendamento";
import { CiDoVios, CnjNoTribunal } from "../pauta/comum";
import { AvatarPessoa } from "../vistagem/combobox-busca";
import { Seletor, SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Selo } from "../vistagem/ui";
import { diaMes, horaOuDia, quando } from "./comum";
import { Celula, ComNota, LINHA, Pessoas, Tabela, quebravel, type Coluna } from "./tabela";

interface ColunaDosPrazos extends Coluna {
  soFatal?: boolean;
}

/** As colunas da planilha "FATAIS e D-1", na mesma ordem; a última é quem mudou a linha por último. */
const COLUNAS: ColunaDosPrazos[] = [
  { rotulo: "Enviado", grupo: "juridico", largura: "w-[5.5rem]" },
  { rotulo: "Revisado", grupo: "juridico", largura: "w-[5.5rem]" },
  { rotulo: "Protocolado", grupo: "juridico", largura: "w-[5.5rem]" },
  { rotulo: "Reagendado / Cancelado", grupo: "juridico", largura: "w-[9rem]" },
  { rotulo: "Responsável pela Revisão", grupo: "juridico", largura: "w-[9.75rem]" },
  { rotulo: "Computável como fatal?", grupo: "vios", largura: "w-[5.75rem]", soFatal: true },
  { rotulo: "Data do Protocolar", grupo: "vios", largura: "w-[4.5rem]" },
  { rotulo: "CI", grupo: "vios", largura: "w-[4rem]" },
  { rotulo: "Responsável pelo Protocolo", grupo: "vios", largura: "w-[9.75rem]" },
  { rotulo: "Carteira", grupo: "vios", largura: "w-[7.25rem]" },
  { rotulo: "CNJ", grupo: "vios", largura: "w-[14.25rem]" },
  { rotulo: "Tarefa", grupo: "vios", largura: "" },
  { rotulo: "Última mudança", grupo: "registro", largura: "w-[4.75rem]" },
];

export function TabelaDePrazos({ quadro, rotuladaPor, children }: { quadro: Quadro; rotuladaPor: string; children: ReactNode }) {
  return (
    <Tabela
      rotuladaPor={rotuladaPor}
      colunas={COLUNAS.filter((c) => !c.soFatal || quadro === "fatal")}
      className={quadro === "fatal" ? "@3xl:min-w-[93.25rem]" : "@3xl:min-w-[87.5rem]"}
    >
      {children}
    </Tabela>
  );
}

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
  if (somenteLeitura) return <span className="text-foreground">{valor === null ? "—" : valor ? "Sim" : "Não"}</span>;
  return (
    <div role="group" aria-label={rotulo} className="inline-flex h-7 shrink-0 overflow-hidden rounded-md border border-input bg-white">
      {([true, false] as const).map((opcao) => (
        <button
          key={String(opcao)}
          type="button"
          aria-pressed={valor === opcao}
          aria-label={`${rotulo}: ${opcao ? "Sim" : "Não"}`}
          onClick={() => aoMudar(valor === opcao ? null : opcao)}
          className={cn(
            "w-9 cursor-pointer text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#47cdd0] @3xl:w-7",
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

/** Sim/Não do andamento. O visto ao lado é a baixa no VIOS, só referência: quem responde a coluna é o jurídico. */
function Andamento({ valor, rotulo, baixa, aoMudar }: { valor: boolean | null; rotulo: string; baixa: string | null; aoMudar: (valor: boolean | null) => void }) {
  const texto = baixa ? `${rotulo}: baixa no VIOS em ${diaMes(baixa)}` : "";
  return (
    <div className="flex items-center gap-1">
      <SimNao valor={valor} rotulo={rotulo} aoMudar={aoMudar} />
      {baixa ? (
        <span title={texto} className="shrink-0 text-emerald-700">
          <CircleCheck className="size-3" aria-hidden />
          <span className="sr-only">{texto}</span>
        </span>
      ) : null}
    </div>
  );
}

export function LinhaPrazo({
  prazo: p,
  pessoas,
  fotos,
  acompanha,
  destacado,
  preencher,
  abrirHistorico,
}: {
  prazo: PrazoDoDia;
  pessoas: string[];
  /** Foto pela chave do nome; quem não tem aparece com as iniciais. */
  fotos: Record<string, string>;
  acompanha: boolean;
  /** Acabou de ser mudado por outra pessoa. */
  destacado: boolean;
  preencher: Preencher;
  abrirHistorico: (prazo: PrazoDoDia) => void;
}) {
  const fatal = p.quadro === "fatal";
  const nomes = [...new Set([p.revisorVios, p.responsavelRevisao, ...pessoas].filter((nome): nome is string => Boolean(nome)))];
  const opcoesDeRevisor: OpcaoSeletor[] = nomes.map((nome) => ({
    valor: nome,
    rotulo: nome,
    icone: <AvatarPessoa nome={nome} foto={fotos[chaveNome(nome)]} className="size-5" />,
    descricao: nome === p.revisorVios ? "Revisor no VIOS" : null,
  }));
  const mudouDeData = p.viosSituacao !== "Cancelada" && p.viosData !== null && p.viosData !== p.dataTarefa;

  return (
    <tr
      className={cn(
        LINHA,
        destacado ? "bg-[#47cdd0]/25" : p.protocolado ? "bg-[#e7f6e1]" : "bg-white"
      )}
    >
      <Celula rotulo="Enviado" className="order-7">
        <Andamento valor={p.enviado} rotulo="Enviado" baixa={p.viosEnviadoEm} aoMudar={(v) => preencher(p, "enviado", v)} />
      </Celula>
      <Celula rotulo="Revisado" className="order-7">
        <Andamento valor={p.revisado} rotulo="Revisado" baixa={p.viosRevisadoEm} aoMudar={(v) => preencher(p, "revisado", v)} />
      </Celula>
      <Celula rotulo="Protocolado" className="order-7">
        <Andamento valor={p.protocolado} rotulo="Protocolado" baixa={p.viosProtocoladoEm} aoMudar={(v) => preencher(p, "protocolado", v)} />
      </Celula>

      <Celula rotulo="Reagendado / Cancelado" className="order-7" titulo={rotuloReagendado(p.reagendado) || undefined}>
        <ComNota valor={p.observacao} rotulo="Observação" aoSalvar={(v) => preencher(p, "observacao", v)}>
          <Seletor
            rotulo="Reagendado / Cancelado"
            valor={p.reagendado ?? ""}
            onChange={(v) => preencher(p, "reagendado", v || null)}
            opcoes={OPCOES}
            todos={{ rotulo: "Em branco" }}
            rotuloVazio={<span className="text-muted-foreground">Escolha…</span>}
            className="gap-1 bg-white px-2 text-xs shadow-none data-[size=default]:h-7"
          />
        </ComNota>
      </Celula>

      <Celula rotulo="Responsável pela Revisão" className="order-7" titulo={p.responsavelRevisao ?? (p.revisorVios ? `Revisor no VIOS: ${p.revisorVios}` : undefined)}>
        <SeletorBusca
          rotulo="Responsável pela Revisão"
          valor={p.responsavelRevisao ?? ""}
          onChange={(v) => preencher(p, "responsavelRevisao", v || null)}
          opcoes={opcoesDeRevisor}
          todos={{ rotulo: "Em branco" }}
          rotuloVazio={<span className="truncate text-muted-foreground">Escolha…</span>}
          buscaPlaceholder="Buscar pessoa…"
          className="h-7 gap-1 px-1.5 text-xs shadow-none"
        />
      </Celula>

      {fatal ? (
        <Celula rotulo="Computável como fatal?" className="order-7">
          <ComNota valor={p.computavelMotivo} rotulo="Motivo" aoSalvar={(v) => preencher(p, "computavelMotivo", v)} somenteLeitura={!acompanha}>
            <SimNao valor={p.computavelFatal} rotulo="Computável como fatal?" aoMudar={(v) => preencher(p, "computavelFatal", v)} somenteLeitura={!acompanha} />
          </ComNota>
        </Celula>
      ) : null}

      <Celula rotulo="Data do Protocolar" className="order-5 @3xl:text-center">
        <span className={cn("tabular-nums", fatal ? "font-semibold text-red-700" : "text-foreground")}>{diaMes(p.dataTarefa)}</span>
        {p.viosSituacao === "Cancelada" ? <Selo tom="alerta">Cancelada no VIOS</Selo> : null}
        {mudouDeData ? (
          <span className="block font-medium text-amber-800" title={`No VIOS, a tarefa está agora em ${diaMes(p.viosData)}`}>
            VIOS {diaMes(p.viosData)}
          </span>
        ) : null}
      </Celula>
      <Celula rotulo="CI" className="order-4 @3xl:text-center">
        <CiDoVios ci={p.ci} />
      </Celula>
      <Celula rotulo="Responsável pelo Protocolo" className="order-6 col-span-full">
        <Pessoas nomes={p.responsaveisProtocolo} fotos={fotos} />
      </Celula>
      <Celula rotulo="Carteira" className="order-2" titulo={p.carteira ?? undefined}>
        <span className="line-clamp-2 leading-4 text-foreground">{p.carteira ?? "—"}</span>
      </Celula>
      <Celula rotulo="CNJ" className="order-3 col-span-full @xl:col-span-1">
        {p.cnj ? <CnjNoTribunal cnj={p.cnj} className="text-xs" /> : "—"}
      </Celula>
      <Celula rotulo="Tarefa" className="order-1 col-span-full" titulo={p.tarefa ?? undefined}>
        <span className="line-clamp-3 font-medium leading-4 text-foreground [overflow-wrap:anywhere]">{p.tarefa ? quebravel(p.tarefa) : "Tarefa sem nome"}</span>
      </Celula>

      <Celula rotulo="Última mudança" className="order-8">
        <button
          type="button"
          onClick={() => abrirHistorico(p)}
          title={p.atualizadoPor ? `${p.atualizadoPor}, ${quando(p.atualizadoEm)}. Ver o histórico` : "Ninguém preencheu ainda"}
          aria-label={p.atualizadoPor ? `Ver o histórico: ${p.atualizadoPor}, ${quando(p.atualizadoEm)}` : "Ver o histórico: ninguém preencheu ainda"}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm text-muted-foreground transition-colors duration-150 hover:text-[#285f7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
        >
          {p.atualizadoPor ? (
            <>
              <AvatarPessoa nome={p.atualizadoPor} foto={fotos[chaveNome(p.atualizadoPor)]} />
              <span className="tabular-nums">{horaOuDia(p.atualizadoEm, p.dia)}</span>
            </>
          ) : (
            <History className="size-3.5" aria-hidden />
          )}
        </button>
      </Celula>
    </tr>
  );
}
