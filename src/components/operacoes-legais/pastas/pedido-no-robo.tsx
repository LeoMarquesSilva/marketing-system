"use client";

import { Bot, CalendarDays, CircleAlert, CircleCheck, ExternalLink, LoaderCircle, TriangleAlert } from "lucide-react";
import type { RoboDoPedido, Solicitacao, TarefaDoPedido } from "@/lib/pastas/tipos";
import { cn } from "@/lib/utils";
import { linkPastaVios, linkTarefaVios } from "@/lib/vistagem/vios-links";
import { Selo, TOM_CLASSE } from "../vistagem/ui";
import { dataCurta, quando } from "./comum";

const CLASSE: Record<TarefaDoPedido["etiqueta"], string> = { PRAZO: "Prazo", PROVIDENCIA: "Providência", COMPROMISSO: "Compromisso" };

/** As tarefas que o jurídico pediu (como a Vistagem validou): o robô lança na pasta. */
export function TarefasDoPedido({ tarefas, criadas }: { tarefas: TarefaDoPedido[]; criadas?: RoboDoPedido["tarefas"] }) {
  if (!tarefas.length) return <p className="text-sm text-muted-foreground">Só abrir a pasta, sem tarefas.</p>;
  return (
    <ol className="space-y-2">
      {tarefas.map((tarefa, indice) => {
        const criada = criadas?.find((item) => item.tarefa === tarefa.tarefa && (item.ci || item.erro));
        return (
          <li key={`${tarefa.tarefaId}-${indice}`} className="rounded-md border border-[#dce9eb] bg-white px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              <Selo tom={TOM_CLASSE[tarefa.etiqueta]}>{CLASSE[tarefa.etiqueta]}</Selo>
              <span className="font-medium">{tarefa.tarefa}</span>
              {criada?.ci ? (
                <a href={linkTarefaVios(criada.ci)} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[#347796] hover:underline">
                  CI {criada.ci}
                  <ExternalLink className="size-3" aria-hidden />
                </a>
              ) : null}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-3" aria-hidden />
                {tarefa.etiqueta === "PRAZO" && tarefa.dataFatal
                  ? `Enviar ${dataCurta(tarefa.data)} · fatal ${dataCurta(tarefa.dataFatal)}`
                  : `${dataCurta(tarefa.data)}${tarefa.hora ? ` às ${tarefa.hora}` : ""}`}
              </span>
              <span>{tarefa.responsavel}</span>
              {tarefa.revisor ? <span>Revisor: {tarefa.revisor}</span> : null}
            </p>
            {tarefa.observacao ? <p className="mt-1 whitespace-pre-wrap text-xs">{tarefa.observacao}</p> : null}
            {criada?.erro ? <p className="mt-1 text-xs text-red-700">{criada.erro}</p> : null}
          </li>
        );
      })}
    </ol>
  );
}

const TEXTO_SITUACAO: Record<RoboDoPedido["situacao"], string> = {
  fila: "Com o robô",
  capa: "Falta completar a capa",
  desligado: "Abertura pelo robô desligada",
  erro: "O robô não conseguiu",
  feito: "O robô terminou",
};

/** Onde o pedido está no robô: na fila, terminou (com a pasta), ou ficou com o cadastro e por quê. */
export function SituacaoNoRobo({ s }: { s: Pick<Solicitacao, "robo" | "pastaCi" | "status"> }) {
  const robo = s.robo;
  if (!robo) {
    return s.status === "pendente" ? (
      <p className="text-sm text-muted-foreground">Ainda não foi ao robô (o envio automático está desligado ou o pedido acabou de chegar).</p>
    ) : null;
  }
  const Icone = robo.situacao === "feito" ? CircleCheck : robo.situacao === "fila" ? LoaderCircle : robo.situacao === "capa" ? TriangleAlert : CircleAlert;
  const tom =
    robo.situacao === "feito"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : robo.situacao === "fila"
        ? "border-[#47cdd0]/30 bg-[#f2fbfb] text-[#285f7a]"
        : robo.situacao === "capa"
          ? "border-amber-200 bg-amber-50 text-amber-900"
          : "border-red-200 bg-red-50 text-red-800";
  return (
    <div className={cn("space-y-1 rounded-md border px-3 py-2.5 text-sm", tom)}>
      <p className="flex items-center gap-2 font-medium">
        <Bot className="size-4 shrink-0" aria-hidden />
        {TEXTO_SITUACAO[robo.situacao]}
        <Icone className={cn("size-4 shrink-0", robo.situacao === "fila" && "animate-spin")} aria-hidden />
      </p>
      {robo.situacao === "fila" ? (
        <p className="text-xs">
          {robo.aberturaId ? "Abrindo a pasta no VIOS" : "Lançando as tarefas na pasta"}
          {robo.aberturaId && robo.tarefasIds?.length ? " e, em seguida, lançando as tarefas" : ""}
          {robo.enviadoEm ? ` · mandado ${quando(robo.enviadoEm)}` : ""}
          {robo.simulado ? " · em simulação (nada é gravado)" : ""}
        </p>
      ) : null}
      {robo.situacao === "capa" && robo.faltando?.length ? <p className="text-xs">Falta na capa: {robo.faltando.join(", ")}. Complete abaixo e mande de novo.</p> : null}
      {robo.erro && robo.situacao !== "capa" ? <p className="text-xs">{robo.erro}</p> : null}
      {robo.pastaJaExistia ? <p className="text-xs">O processo já tinha pasta no VIOS: o robô só lança as tarefas nela.</p> : null}
      {s.pastaCi ? (
        <a href={linkPastaVios(s.pastaCi)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium underline">
          Pasta CI {s.pastaCi}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      ) : null}
    </div>
  );
}
