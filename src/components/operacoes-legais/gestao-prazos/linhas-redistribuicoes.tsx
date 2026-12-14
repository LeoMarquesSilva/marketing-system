"use client";

import { Check, CircleCheck, LoaderCircle, RotateCw, Undo2, UserRoundPen, X } from "lucide-react";
import type { ReactNode } from "react";
import { opcoesDoQuadro, resolvida, rotuloDoStatus, type ModoDoRobo, type Orientacao, type QuadroOrientacao, type Redistribuicao } from "@/lib/gestao-prazos/redistribuicoes";
import { cn } from "@/lib/utils";
import { chaveNome } from "@/lib/vistagem/agendamento";
import { CiDoVios, CnjNoTribunal } from "../pauta/comum";
import { AvatarPessoa } from "../vistagem/combobox-busca";
import { Seletor } from "../vistagem/seletor";
import { Selo } from "../vistagem/ui";
import { diaMes, horaOuDia, quando } from "./comum";
import { Celula, ComNota, LINHA, Pessoas, Tabela, quebravel, type Coluna } from "./tabela";

/* As linhas da planilha "REDISTRIBUIÇÕES E ORIENTAÇÕES", com as colunas na mesma ordem. */

const INICIO: Coluna[] = [
  { rotulo: "CI", grupo: "vios", largura: "w-[4rem]" },
  { rotulo: "Data", grupo: "vios", largura: "w-[5rem]" },
  { rotulo: "CNJ", grupo: "vios", largura: "w-[14.25rem]" },
  { rotulo: "Área", grupo: "vios", largura: "w-[6rem]" },
  { rotulo: "Tarefa", grupo: "vios", largura: "" },
  { rotulo: "Carteira", grupo: "vios", largura: "w-[7.25rem]" },
];

const COLUNAS_DA_TROCA: Coluna[] = [
  ...INICIO,
  { rotulo: "Etapa", grupo: "vios", largura: "w-[4.5rem]" },
  { rotulo: "Responsável", grupo: "vios", largura: "w-[9.5rem]" },
  { rotulo: "Novo responsável", grupo: "juridico", largura: "w-[9.5rem]" },
  { rotulo: "D-1", grupo: "vios", largura: "w-[3.5rem]" },
  { rotulo: "VIOS", grupo: "registro", largura: "w-[11rem]" },
  { rotulo: "Pedido por", grupo: "registro", largura: "w-[5rem]" },
];

const COLUNAS_DA_ORIENTACAO: Record<QuadroOrientacao, Coluna[]> = {
  "24h": [
    ...INICIO,
    { rotulo: "Responsável", grupo: "vios", largura: "w-[9.75rem]" },
    { rotulo: "Status", grupo: "juridico", largura: "w-[13rem]" },
    { rotulo: "Observação", grupo: "juridico", largura: "w-[13rem]" },
    { rotulo: "Última mudança", grupo: "registro", largura: "w-[6.25rem]" },
  ],
  revisao: [
    ...INICIO,
    { rotulo: "Responsável", grupo: "vios", largura: "w-[11.5rem]" },
    { rotulo: "Status", grupo: "juridico", largura: "w-[13rem]" },
    { rotulo: "D-1", grupo: "vios", largura: "w-[4rem]" },
    { rotulo: "Observação", grupo: "juridico", largura: "w-[13rem]" },
    { rotulo: "Última mudança", grupo: "registro", largura: "w-[6.25rem]" },
  ],
};

export function TabelaDeTrocas({ rotuladaPor, children }: { rotuladaPor: string; children: ReactNode }) {
  return (
    <Tabela rotuladaPor={rotuladaPor} colunas={COLUNAS_DA_TROCA} className="@3xl:min-w-[92.5rem]">
      {children}
    </Tabela>
  );
}

export function TabelaDeOrientacoes({ quadro, rotuladaPor, children }: { quadro: QuadroOrientacao; rotuladaPor: string; children: ReactNode }) {
  return (
    <Tabela rotuladaPor={rotuladaPor} colunas={COLUNAS_DA_ORIENTACAO[quadro]} className="@3xl:min-w-[91.5rem]">
      {children}
    </Tabela>
  );
}

const fundo = (destacado: boolean, pronta: boolean) => (destacado ? "bg-[#47cdd0]/25" : pronta ? "bg-[#e7f6e1]" : "bg-white");

/** CI, data, CNJ, área, tarefa e carteira: iguais nos três quadros. */
function CelulasDoInicio({ linha: l, etapa, data }: { linha: Pick<Orientacao, "ci" | "cnj" | "area" | "tarefa" | "carteira">; etapa?: string | null; data: ReactNode }) {
  return (
    <>
      <Celula rotulo="CI" className="order-4 @3xl:text-center">
        <CiDoVios ci={l.ci} />
      </Celula>
      <Celula rotulo="Data" className="order-5 tabular-nums @3xl:text-center">
        {data}
      </Celula>
      <Celula rotulo="CNJ" className="order-3 col-span-full @xl:col-span-1">
        {l.cnj ? <CnjNoTribunal cnj={l.cnj} className="text-xs" /> : "—"}
      </Celula>
      <Celula rotulo="Área" className="order-5 @3xl:text-center">
        <span className="leading-4">{l.area ?? "—"}</span>
      </Celula>
      <Celula rotulo="Tarefa" className="order-1 col-span-full" titulo={l.tarefa ?? undefined}>
        <span className="line-clamp-3 font-medium leading-4 text-foreground [overflow-wrap:anywhere]">{l.tarefa ? quebravel(l.tarefa) : "Tarefa sem nome"}</span>
        {etapa ? <span className="text-xs text-muted-foreground">{etapa}</span> : null}
      </Celula>
      <Celula rotulo="Carteira" className="order-2" titulo={l.carteira ?? undefined}>
        <span className="line-clamp-2 leading-4 text-foreground">{l.carteira ?? "—"}</span>
      </Celula>
    </>
  );
}

/** Botão de ícone da coluna VIOS. */
function Acao({ rotulo, aoClicar, desabilitada, children }: { rotulo: string; aoClicar: () => void; desabilitada?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={rotulo}
      aria-label={rotulo}
      onClick={aoClicar}
      disabled={desabilitada}
      className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border border-input bg-white text-muted-foreground transition-colors duration-150 hover:text-[#285f7a] disabled:cursor-wait disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
    >
      {children}
    </button>
  );
}

export type MudarTroca = (troca: Redistribuicao, acao: "ok" | "desfazer" | "tentar") => void;

function SituacaoNoVios({ troca: r, acompanha, robo, ocupada, mudar }: { troca: Redistribuicao; acompanha: boolean; robo: ModoDoRobo; ocupada: boolean; mudar: MudarTroca }) {
  if (r.vios === "ok")
    return (
      <Selo tom="sucesso" icone={Check} titulo={[r.viosPor === "VIOS" ? "A cópia do VIOS já mostra a troca" : `Confirmado por ${r.viosPor}`, quando(r.viosEm), r.viosDetalhe].filter(Boolean).join(". ")}>
        OK
      </Selo>
    );
  if (r.vios === "enviado")
    return (
      <Selo titulo="O robô vai trocar no VIOS e conferir. A resposta aparece aqui.">
        <LoaderCircle className="mr-1 inline size-3 animate-spin" aria-hidden />
        Com o robô
      </Selo>
    );
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        <Selo tom={r.vios === "erro" ? "perigo" : "alerta"}>{r.vios === "erro" ? "Erro do robô" : "Falta no VIOS"}</Selo>
        {acompanha ? (
          <>
            <Acao rotulo="Já troquei no VIOS" desabilitada={ocupada} aoClicar={() => mudar(r, "ok")}>
              <Check className="size-3.5" aria-hidden />
            </Acao>
            {robo === "manual" ? null : (
              <Acao rotulo="Mandar ao robô de novo" desabilitada={ocupada} aoClicar={() => mudar(r, "tentar")}>
                <RotateCw className="size-3.5" aria-hidden />
              </Acao>
            )}
            <Acao rotulo="Desfazer o pedido (não mexe no VIOS)" desabilitada={ocupada} aoClicar={() => mudar(r, "desfazer")}>
              <Undo2 className="size-3.5" aria-hidden />
            </Acao>
          </>
        ) : null}
      </div>
      {r.viosDetalhe ? <p className={cn("text-xs leading-4 [overflow-wrap:anywhere]", r.vios === "erro" ? "text-red-700" : "text-muted-foreground")}>{r.viosDetalhe}</p> : null}
    </div>
  );
}

export function LinhaTroca({
  troca: r,
  dia,
  fotos,
  acompanha,
  robo,
  destacado,
  ocupada,
  mudar,
}: {
  troca: Redistribuicao;
  /** Dia na tela: a troca de outro dia mostra a data do pedido. */
  dia: string;
  fotos: Record<string, string>;
  acompanha: boolean;
  robo: ModoDoRobo;
  /** Acabou de ser mudada por outra pessoa. */
  destacado: boolean;
  /** Esperando a resposta do servidor. */
  ocupada: boolean;
  mudar: MudarTroca;
}) {
  return (
    <tr className={cn(LINHA, fundo(destacado, r.vios === "ok"))}>
      <CelulasDoInicio
        linha={r}
        data={
          r.novaData ? (
            <span title={`De ${diaMes(r.dataTarefa)} para ${diaMes(r.novaData)}`}>
              <s className="block text-muted-foreground">{diaMes(r.dataTarefa)}</s>
              <span className="font-medium text-foreground">{diaMes(r.novaData)}</span>
            </span>
          ) : (
            diaMes(r.dataTarefa)
          )
        }
      />
      <Celula rotulo="Etapa" className="order-5 @3xl:text-center">
        {r.tipo === "ENVIAR" ? "Enviar" : "Revisar"}
      </Celula>
      <Celula rotulo="Responsável" className="order-6">
        <div className={r.novoResponsavel ? "opacity-70" : undefined}>
          <Pessoas nomes={[r.responsavel]} fotos={fotos} />
        </div>
      </Celula>
      <Celula rotulo="Novo responsável" className="order-6">
        {r.novoResponsavel ? (
          <div className="font-medium">
            <Pessoas nomes={[r.novoResponsavel]} fotos={fotos} />
          </div>
        ) : (
          <span className="text-muted-foreground">Só a data muda</span>
        )}
      </Celula>
      <Celula rotulo="D-1" className="order-5 @3xl:text-center">
        <span className="font-semibold tabular-nums text-red-700">{diaMes(r.protocolarEm) || "—"}</span>
      </Celula>
      <Celula rotulo="VIOS" className="order-7">
        <SituacaoNoVios troca={r} acompanha={acompanha} robo={robo} ocupada={ocupada} mudar={mudar} />
      </Celula>
      <Celula rotulo="Pedido por" className="order-8">
        <span className="inline-flex items-center gap-1.5 text-muted-foreground" title={`${r.pedidoPor}, ${quando(r.criadoEm)}`}>
          <AvatarPessoa nome={r.pedidoPor} foto={fotos[chaveNome(r.pedidoPor)]} />
          <span className="tabular-nums">{horaOuDia(r.criadoEm, dia)}</span>
        </span>
      </Celula>
    </tr>
  );
}

export type PreencherOrientacao = (linha: Orientacao, campo: "status" | "observacao" | "removida", valor: string | null) => void;

export function LinhaOrientacao({
  linha: o,
  fotos,
  destacado,
  preencher,
  redistribuir,
}: {
  linha: Orientacao;
  fotos: Record<string, string>;
  destacado: boolean;
  preencher: PreencherOrientacao;
  /** Abre a janela com esta tarefa; só para quem acompanha. */
  redistribuir?: (linha: Orientacao) => void;
}) {
  const atrasada = o.quadro === "24h" && o.dataTarefa < o.dia && !resolvida(o);
  const opcoes = opcoesDoQuadro(o.quadro).map(({ valor, rotulo }) => ({ valor, rotulo }));
  // Em branco, o campo mostra o que o VIOS já diz ("Feito", "Disponível para revisão").
  const doVios = rotuloDoStatus({ ...o, status: null });
  return (
    <tr className={cn(LINHA, fundo(destacado, resolvida(o)))}>
      <CelulasDoInicio
        linha={o}
        etapa={o.quadro === "24h" ? o.etapa : null}
        data={
          <>
            <span className={atrasada ? "font-semibold text-red-700" : undefined}>{diaMes(o.dataTarefa)}</span>
            {o.viosSituacao !== "Cancelada" && o.viosData && o.viosData !== o.dataTarefa ? (
              <span className="block font-medium text-amber-800" title={`No VIOS, a tarefa está agora em ${diaMes(o.viosData)}`}>
                VIOS {diaMes(o.viosData)}
              </span>
            ) : null}
          </>
        }
      />
      <Celula rotulo="Responsável" className="order-6 col-span-full">
        <div className="flex items-center justify-between gap-1">
          <Pessoas nomes={o.responsaveis} fotos={fotos} />
          {redistribuir && o.viosSituacao === "Aberta" ? (
            <Acao rotulo="Redistribuir esta tarefa" aoClicar={() => redistribuir(o)}>
              <UserRoundPen className="size-3.5" aria-hidden />
            </Acao>
          ) : null}
        </div>
      </Celula>
      <Celula rotulo="Status" className="order-7" titulo={rotuloDoStatus(o) || undefined}>
        <div className="flex items-center gap-1">
          <Seletor
            rotulo="Status"
            valor={o.status ?? ""}
            onChange={(v) => preencher(o, "status", v || null)}
            opcoes={opcoes}
            todos={{ rotulo: doVios || "Em branco" }}
            rotuloVazio={<span className={doVios ? undefined : "text-muted-foreground"}>{doVios || "Escolha…"}</span>}
            className="min-w-0 gap-1 bg-white px-2 text-xs shadow-none data-[size=default]:h-7"
          />
          {o.viosConcluidaEm ? (
            <span title={`Baixa no VIOS em ${diaMes(o.viosConcluidaEm)}`} className="shrink-0 text-emerald-700">
              <CircleCheck className="size-3" aria-hidden />
              <span className="sr-only">Baixa no VIOS em {diaMes(o.viosConcluidaEm)}</span>
            </span>
          ) : null}
        </div>
      </Celula>
      {o.quadro === "revisao" ? (
        <Celula rotulo="D-1" className="order-5 @3xl:text-center">
          <span className="font-semibold tabular-nums text-red-700">{!o.protocolarEm ? "—" : o.protocolarEm < o.dia ? "Fatal" : diaMes(o.protocolarEm)}</span>
        </Celula>
      ) : null}
      <Celula rotulo="Observação" className="order-7">
        <ComNota valor={o.observacao} rotulo="Observação" aoSalvar={(v) => preencher(o, "observacao", v)}>
          {null}
        </ComNota>
      </Celula>
      <Celula rotulo="Última mudança" className="order-8">
        <div className="flex items-center gap-1 text-muted-foreground">
          {o.atualizadoPor ? (
            <span className="inline-flex items-center gap-1.5" title={`${o.atualizadoPor}, ${quando(o.atualizadoEm)}`}>
              <AvatarPessoa nome={o.atualizadoPor} foto={fotos[chaveNome(o.atualizadoPor)]} />
              <span className="tabular-nums">{horaOuDia(o.atualizadoEm, o.dia)}</span>
            </span>
          ) : (
            "—"
          )}
          {o.incluidaPor ? (
            <button
              type="button"
              onClick={() => preencher(o, "removida", null)}
              title={`Incluída por ${o.incluidaPor}. Tirar da lista`}
              aria-label="Tirar da lista"
              className="cursor-pointer rounded-sm p-0.5 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </Celula>
    </tr>
  );
}
