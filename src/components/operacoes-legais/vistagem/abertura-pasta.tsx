"use client";

import { useState } from "react";
import { ChevronRight, CircleAlert, ExternalLink, FolderPlus, LoaderCircle, RotateCcw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth-fetch";
import { ROTULO_ETIQUETA } from "@/lib/vistagem/agendamento";
import { ehAberturaDePasta, ehPedidoDePasta, linkDoItemNaCentral } from "@/lib/vistagem/central";
import { descricaoDoTribunal } from "@/lib/vistagem/tribunais";
import type { ConferenciaItem, PublicacaoResumo } from "@/lib/vistagem/types";
import { IconeTribunal, LogoGrupo, SeloArea } from "./marcas";
import { formatarData, formatarDataHora } from "./publicacao-ui";
import { Painel, PainelTopo, Selo, Vazio } from "./ui";

/** Etiqueta da publicação sem pasta no VIOS, ao lado do selo de risco. Só visual; não aparece nas outras. */
export function SeloAberturaDePasta({ publicacao }: { publicacao: Pick<PublicacaoResumo, "status" | "pastaCi" | "pendencia"> }) {
  if (!ehAberturaDePasta(publicacao)) return null;
  return (
    <Selo tom="alerta" icone={FolderPlus}>
      Abertura de pasta
    </Selo>
  );
}

/** O pedido na Central de Solicitações (ou, nas antigas, o item da Central do SharePoint), em nova aba. */
export function LinkItemCentral({ itemId }: { itemId: string }) {
  const pedido = ehPedidoDePasta(itemId);
  return (
    <a
      href={linkDoItemNaCentral(itemId)}
      target="_blank"
      rel="noopener noreferrer"
      title={pedido ? "Abrir o pedido na Central de Solicitações (nova aba)" : "Abrir o item na Central do SharePoint (nova aba)"}
      aria-label={pedido ? "Abrir o pedido na Central de Solicitações (nova aba)" : `Abrir o item ${itemId} na Central do SharePoint (nova aba)`}
      className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-[#347796] hover:text-[#285f7a] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50"
    >
      <span className="tabular-nums">{pedido ? "Pedido na Central de Solicitações" : `Item ${itemId} na Central`}</span>
      <ExternalLink className="size-3" aria-hidden />
    </a>
  );
}

/** Situação do pedido na Central, em uma frase: o item criado, o erro ou a espera. */
export function SituacaoNaCentral({ publicacao }: { publicacao: Pick<PublicacaoResumo, "centralItemId" | "centralEnviadaEm" | "centralErro"> }) {
  if (publicacao.centralItemId) {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
        <LinkItemCentral itemId={publicacao.centralItemId} />
        {publicacao.centralEnviadaEm ? <span className="text-xs tabular-nums text-muted-foreground">{formatarDataHora(publicacao.centralEnviadaEm)}</span> : null}
      </span>
    );
  }
  return (
    <Selo tom={publicacao.centralErro ? "perigo" : "alerta"} icone={CircleAlert}>
      {publicacao.centralErro ? "O pedido de abertura não foi criado" : "Criando o pedido de abertura"}
    </Selo>
  );
}

function resumoDasTarefas(item: ConferenciaItem): string {
  return item.agendamentos
    .map((tarefa) => `${ROTULO_ETIQUETA[tarefa.etiqueta]}: ${tarefa.tarefa}${tarefa.etiqueta === "PRAZO" && tarefa.dataFatal ? ` (fatal ${formatarData(tarefa.dataFatal).slice(0, 5)})` : ""}`)
    .join(" · ");
}

function LinhaAbertura({ item, onAbrir, onTentar, ocupado }: { item: ConferenciaItem; onAbrir: () => void; onTentar: () => void; ocupado: boolean }) {
  const { publicacao } = item;
  const processo = publicacao.numeroProcesso ?? publicacao.numeroProcessoOriginal;
  const grupo = publicacao.grupoCliente ?? publicacao.cliente;
  const naoChegou = !publicacao.centralItemId;
  const idProcesso = `abertura-${publicacao.id}-processo`;
  return (
    // A linha toda abre o detalhe (o botão do número cobre a linha); o link da Central e o "Tentar de novo" ficam por cima.
    <li
      aria-labelledby={idProcesso}
      className="group relative grid gap-x-6 gap-y-2 px-4 py-3 transition-colors hover:bg-[#f7fbfc] has-[[data-abrir]:focus-visible]:ring-[3px] has-[[data-abrir]:focus-visible]:ring-inset has-[[data-abrir]:focus-visible]:ring-[#47cdd0]/40 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-center"
    >
      <div className="flex min-w-0 items-start gap-3">
        <LogoGrupo grupo={publicacao.grupoCliente} tamanho="md" className="mt-0.5" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <button
              type="button"
              data-abrir
              id={idProcesso}
              onClick={onAbrir}
              title="Ver as tarefas, o fluxo, as datas e os responsáveis"
              className="rounded-sm text-sm font-semibold tabular-nums text-[#10293a] underline-offset-4 outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline"
            >
              {processo}
              <span className="sr-only"> · ver as tarefas agendadas</span>
            </button>
            {publicacao.tribunal ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground" title={descricaoDoTribunal(publicacao.tribunal) ?? undefined}>
                <IconeTribunal sigla={publicacao.tribunal} />
                {publicacao.tribunal}
              </span>
            ) : null}
            {publicacao.demandaRisco ? (
              <Selo tom="perigo" icone={ShieldAlert}>
                Risco
              </Selo>
            ) : null}
          </p>
          <p className="truncate text-sm font-medium text-foreground" title={grupo ?? undefined}>
            {grupo ?? "Sem grupo"}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
            {publicacao.escritorioResponsavel ? <SeloArea area={publicacao.escritorioResponsavel} /> : <Selo>Sem área</Selo>}
            <span>
              Vistada{item.vistadoPor ? (
                <>
                  {" "}
                  por <span className="font-medium text-foreground">{item.vistadoPor}</span>
                </>
              ) : null}
              {publicacao.vistadoEm ? <span className="tabular-nums"> em {formatarDataHora(publicacao.vistadoEm)}</span> : null}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">{resumoDasTarefas(item)}</p>
          {naoChegou && publicacao.centralErro ? <p className="whitespace-pre-wrap break-words text-xs text-red-700">{publicacao.centralErro}</p> : null}
        </div>
        <ChevronRight className="mt-1 size-4 shrink-0 text-[#9fb8c2] transition-colors group-hover:text-[#347796] lg:hidden" aria-hidden />
      </div>
      <div className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1.5 lg:justify-end">
        <SituacaoNaCentral publicacao={publicacao} />
        {naoChegou ? (
          <Button type="button" variant="outline" size="sm" onClick={onTentar} disabled={ocupado}>
            {ocupado ? <LoaderCircle className="animate-spin" /> : <RotateCcw />}
            Tentar de novo
          </Button>
        ) : null}
        <ChevronRight className="hidden size-4 shrink-0 text-[#9fb8c2] transition-colors group-hover:text-[#347796] lg:block" aria-hidden />
      </div>
    </li>
  );
}

/**
 * Publicações sem pasta no VIOS que a controladoria validou na conferência: não vão para o robô, viram pedido de abertura
 * de pasta na Central do SharePoint. Aqui a controladoria vê o que foi, abre cada uma (as tarefas com a árvore do fluxo,
 * datas e responsáveis) e tenta de novo o que não chegou.
 */
export function PainelAberturaDePasta({
  itens,
  onAbrir,
  onTentado,
  onErro,
}: {
  itens: ConferenciaItem[];
  /** Abre o detalhe da publicação. */
  onAbrir: (id: string) => void;
  /** A Central aceitou: recarrega a lista. */
  onTentado: (texto: string) => void;
  onErro: (texto: string) => void;
}) {
  const [ocupada, setOcupada] = useState<string | null>(null);

  async function tentar(id: string) {
    setOcupada(id);
    try {
      const resposta = await authFetch(`/api/operacoes-legais/vistagem/conferencia/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "central" }),
      });
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.error ?? "A Central do SharePoint não aceitou o pedido.");
      onTentado(`Pedido de abertura de pasta criado na Central (item ${corpo.itemId}).`);
    } catch (e) {
      onErro(e instanceof Error ? e.message : "A Central do SharePoint não aceitou o pedido.");
    } finally {
      setOcupada(null);
    }
  }

  if (!itens.length) {
    return (
      <Painel>
        <Vazio icone={FolderPlus} titulo="Nenhum pedido de abertura de pasta.">
          Quando a conferência validar uma publicação sem pasta no VIOS, ela vai para a Central do SharePoint e aparece aqui.
        </Vazio>
      </Painel>
    );
  }
  return (
    <Painel>
      <PainelTopo
        titulo="Enviadas à Central do SharePoint"
        descricao="Sem pasta no VIOS: a controladoria agenda pela Central depois de abrir a pasta. Clique numa publicação para ver as tarefas, o fluxo, as datas e os responsáveis."
      />
      <ul aria-label="Pedidos de abertura de pasta" className="divide-y divide-[#eef3f5] border-t border-[#e6eef0]">
        {itens.map((item) => (
          <LinhaAbertura
            key={item.publicacao.id}
            item={item}
            ocupado={ocupada === item.publicacao.id}
            onAbrir={() => onAbrir(item.publicacao.id)}
            onTentar={() => void tentar(item.publicacao.id)}
          />
        ))}
      </ul>
    </Painel>
  );
}
