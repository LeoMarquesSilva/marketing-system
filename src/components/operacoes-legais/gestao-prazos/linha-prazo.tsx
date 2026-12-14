"use client";

import { Fragment, useState, type ReactNode } from "react";
import { CircleCheck, History, Pencil } from "lucide-react";
import { LIMITE_TEXTO, OPCOES_REAGENDADO, rotuloReagendado, type CampoEditavel, type PrazoDoDia, type Quadro } from "@/lib/gestao-prazos/tipos";
import { cn } from "@/lib/utils";
import { chaveNome } from "@/lib/vistagem/agendamento";
import { CiDoVios, CnjNoTribunal } from "../pauta/comum";
import { AvatarPessoa } from "../vistagem/combobox-busca";
import { Seletor, SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Selo } from "../vistagem/ui";
import { diaMes, horaOuDia, quando } from "./comum";

/** Verde: o jurídico preenche. Azul: vem do VIOS. São as cores do cabeçalho da planilha. */
type Grupo = "juridico" | "vios" | "registro";

const COR_DO_GRUPO: Record<Grupo, string> = {
  juridico: "bg-[#dff0d8] text-[#234d17]",
  vios: "bg-[#dcf0fa] text-[#154a63]",
  registro: "bg-[#f1f5f6] text-muted-foreground",
};

interface Coluna {
  rotulo: string;
  grupo: Grupo;
  largura: string;
  soFatal?: boolean;
}

/** As colunas da planilha "FATAIS e D-1", na mesma ordem; a última é quem mudou a linha por último. */
const COLUNAS: Coluna[] = [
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

/** Com largura, é uma tabela como a planilha; em tela estreita, cada linha vira um cartão com os rótulos. */
export function TabelaDePrazos({ quadro, rotuladaPor, children }: { quadro: Quadro; rotuladaPor: string; children: ReactNode }) {
  const colunas = COLUNAS.filter((c) => !c.soFatal || quadro === "fatal");
  return (
    <div className="@3xl:overflow-x-auto">
      <table
        aria-labelledby={rotuladaPor}
        className={cn("block w-full border-collapse text-left text-[0.8125rem] @3xl:table @3xl:table-fixed", quadro === "fatal" ? "@3xl:min-w-[93.25rem]" : "@3xl:min-w-[87.5rem]")}
      >
        <thead className="hidden @3xl:table-header-group">
          <tr>
            {colunas.map((c) => (
              <th
                key={c.rotulo}
                scope="col"
                className={cn("border-b border-r border-[#c9d8dc] px-1 py-1.5 text-center align-middle text-xs font-semibold leading-4 last:border-r-0", COR_DO_GRUPO[c.grupo], c.largura)}
              >
                {c.rotulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block divide-y divide-[#dce6e9] @3xl:table-row-group">{children}</tbody>
      </table>
    </div>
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

/**
 * Campo com uma nota opcional, como o parêntese que a equipe escrevia na célula da planilha. Sem nota, só o lápis ao lado;
 * a linha cresce apenas quando há texto. Salva no Enter ou ao sair; Esc desfaz.
 */
function ComNota({
  valor,
  rotulo,
  aoSalvar,
  somenteLeitura = false,
  children,
}: {
  valor: string | null;
  rotulo: string;
  aoSalvar: (valor: string | null) => void;
  somenteLeitura?: boolean;
  children: ReactNode;
}) {
  const [rascunho, setRascunho] = useState<string | null>(null);
  const concluir = () => {
    const texto = (rascunho ?? "").trim() || null;
    setRascunho(null);
    if (texto !== valor) aoSalvar(texto);
  };
  const foco = "cursor-pointer rounded-sm transition-colors duration-150 hover:text-[#285f7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]";
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        {children}
        {somenteLeitura || valor || rascunho !== null ? null : (
          <button type="button" onClick={() => setRascunho("")} title={`Escrever ${rotulo.toLowerCase()}`} aria-label={`Escrever ${rotulo.toLowerCase()}`} className={cn("shrink-0 p-1 text-muted-foreground", foco)}>
            <Pencil className="size-3" aria-hidden />
          </button>
        )}
      </div>
      {rascunho !== null ? (
        <input
          autoFocus
          value={rascunho}
          maxLength={LIMITE_TEXTO}
          aria-label={rotulo}
          placeholder={rotulo}
          onChange={(e) => setRascunho(e.target.value)}
          onBlur={concluir}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setRascunho(null);
          }}
          className="h-7 w-full min-w-0 rounded-md border border-[#47cdd0] bg-white px-2 text-xs outline-none ring-[3px] ring-[#47cdd0]/18"
        />
      ) : !valor ? null : somenteLeitura ? (
        <p className="text-foreground [overflow-wrap:anywhere]">{valor}</p>
      ) : (
        <button type="button" onClick={() => setRascunho(valor)} aria-label={`Editar ${rotulo.toLowerCase()}: ${valor}`} className={cn("block w-full text-left text-foreground [overflow-wrap:anywhere]", foco)}>
          {valor}
        </button>
      )}
    </div>
  );
}

/** Célula da tabela; no cartão, com o rótulo da coluna em cima. */
function Celula({ rotulo, className, titulo, children }: { rotulo: string; className?: string; titulo?: string; children: ReactNode }) {
  return (
    <td title={titulo} className={cn("block min-w-0 space-y-1 @3xl:table-cell @3xl:space-y-0 @3xl:border-r @3xl:border-[#dce6e9] @3xl:px-1.5 @3xl:py-1.5 @3xl:align-middle @3xl:last:border-r-0", className)}>
      <span className="block text-xs font-medium text-muted-foreground @3xl:hidden">{rotulo}</span>
      {children}
    </td>
  );
}

/** "EMENDA/ADITAMENTO À INICIAL": a linha pode quebrar depois da barra, e não no meio da palavra. */
function quebravel(texto: string): ReactNode {
  return texto.split("/").map((parte, i) => (
    <Fragment key={i}>
      {i ? (
        <>
          /<wbr />
        </>
      ) : null}
      {parte}
    </Fragment>
  ));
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
        "grid grid-cols-2 gap-x-3 gap-y-3 px-4 py-3 transition-colors duration-700 @xl:grid-cols-3 @3xl:table-row",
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
        {p.responsaveisProtocolo.length ? (
          <ul className="space-y-1">
            {p.responsaveisProtocolo.map((nome) => (
              <li key={nome} className="flex min-w-0 items-center gap-1.5">
                <AvatarPessoa nome={nome} foto={fotos[chaveNome(nome)]} />
                <span className="min-w-0 leading-4 text-foreground">{nome}</span>
              </li>
            ))}
          </ul>
        ) : (
          "—"
        )}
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
