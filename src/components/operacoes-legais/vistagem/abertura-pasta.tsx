"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, CircleAlert, ExternalLink, FolderPlus, LoaderCircle, RotateCcw, SearchX, ShieldAlert, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth-fetch";
import { ROTULO_ETIQUETA } from "@/lib/vistagem/agendamento";
import { ehAberturaDePasta, ehPedidoDePasta, linkDoItemNaCentral } from "@/lib/vistagem/central";
import { DIAS_PASTAS_ABERTAS, SITUACAO_DA_PUBLICACAO, type AberturaUnida } from "@/lib/vistagem/pastas-abertas";
import { descricaoDoTribunal } from "@/lib/vistagem/tribunais";
import type { ConferenciaItem, PublicacaoResumo } from "@/lib/vistagem/types";
import { cn } from "@/lib/utils";
import { BotaoHistorico } from "./historico-publicacao";
import { IconeTribunal, LogoGrupo, SeloArea } from "./marcas";
import { PastaDaEntrada, PastaNoVios } from "./pastas-abertas";
import { formatarData, formatarDataHora } from "./publicacao-ui";
import { Aviso, CabecalhoLista, Painel, PainelTopo, Selo, Vazio } from "./ui";

/** Etiqueta da publicação sem pasta no VIOS, ao lado do selo de risco. Só visual; não aparece nas outras. */
export function SeloAberturaDePasta({ publicacao }: { publicacao: Pick<PublicacaoResumo, "status" | "pastaCi" | "pendencia"> }) {
  if (!ehAberturaDePasta(publicacao)) return null;
  return (
    <Selo tom="alerta" icone={FolderPlus}>
      Abertura de pasta
    </Selo>
  );
}

/** O item da Central do SharePoint (ou, nas de 01 a 15/12/2026, o pedido na Central do Orquestra), em nova aba. */
export function LinkItemCentral({ itemId }: { itemId: string }) {
  const pedido = ehPedidoDePasta(itemId);
  return (
    <a
      href={linkDoItemNaCentral(itemId)}
      target="_blank"
      rel="noopener noreferrer"
      title={pedido ? "Abrir o pedido na Central de Solicitações do Orquestra (nova aba)" : "Abrir o item na Central do SharePoint (nova aba)"}
      aria-label={pedido ? "Abrir o pedido na Central de Solicitações do Orquestra (nova aba)" : `Abrir o item ${itemId} na Central do SharePoint (nova aba)`}
      className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-[#347796] hover:text-[#285f7a] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50"
    >
      <span className="tabular-nums">{pedido ? "Pedido na Central do Orquestra" : `Item ${itemId} na Central do SharePoint`}</span>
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
      {publicacao.centralErro ? "Não chegou à Central do SharePoint" : "Enviando à Central do SharePoint"}
    </Selo>
  );
}

function resumoDasTarefas(item: ConferenciaItem): string {
  return item.agendamentos
    .map((tarefa) => `${ROTULO_ETIQUETA[tarefa.etiqueta]}: ${tarefa.tarefa}${tarefa.etiqueta === "PRAZO" && tarefa.dataFatal ? ` (fatal ${formatarData(tarefa.dataFatal)})` : ""}`)
    .join(" · ");
}

const COLUNAS = "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,1fr)]";

/** Onde a publicação está agora: o pedido fica na Central do SharePoint; o de 01 a 15/12/2026, na do Orquestra. */
function situacaoAgora({ item, pasta, entrada }: AberturaUnida): { texto: string; tom: "sucesso" | "marca" } | null {
  if (entrada) return { texto: "Entrada de clientes", tom: "marca" };
  const status = item?.publicacao.status ?? pasta?.publicacao?.status;
  if (!status) return null;
  const pedido = status === "abertura_pasta" ? item?.publicacao.centralItemId : null;
  const central = pedido ? (ehPedidoDePasta(pedido) ? "Na Central do Orquestra" : "Na Central do SharePoint") : null;
  return { texto: central ?? SITUACAO_DA_PUBLICACAO[status] ?? status, tom: status === "checado" ? "sucesso" : "marca" };
}

function LinhaAbertura({ linha, onAbrir, onTentar, ocupado }: { linha: AberturaUnida; onAbrir: (id: string) => void; onTentar: (id: string) => void; ocupado: boolean }) {
  const { item, pasta, entrada } = linha;
  const publicacao = item?.publicacao ?? null;
  const daPasta = pasta?.publicacao ?? null;
  const processo = publicacao?.numeroProcesso ?? publicacao?.numeroProcessoOriginal ?? pasta?.processo ?? entrada?.processo ?? "";
  const cliente = publicacao?.grupoCliente ?? publicacao?.cliente ?? pasta?.cliente ?? entrada?.cliente ?? null;
  const tribunal = publicacao?.tribunal ?? daPasta?.tribunal ?? null;
  const area = publicacao?.escritorioResponsavel ?? daPasta?.escritorio ?? entrada?.area ?? null;
  const dataPublicacao = publicacao?.dataPublicacao ?? daPasta?.dataPublicacao ?? null;
  const naoChegou = Boolean(publicacao && !publicacao.centralItemId);
  const agora = situacaoAgora(linha);
  const idProcesso = `abertura-${linha.id}-processo`;
  return (
    // Com as tarefas da vistagem, a linha toda abre o detalhe (o botão do número cobre a linha); os links ficam por cima.
    <li
      aria-labelledby={idProcesso}
      className={cn(
        "group relative grid gap-x-6 gap-y-3 px-4 py-3 lg:items-start",
        COLUNAS,
        item &&
          "transition-colors hover:bg-[#f7fbfc] has-[[data-abrir]:focus-visible]:ring-[3px] has-[[data-abrir]:focus-visible]:ring-inset has-[[data-abrir]:focus-visible]:ring-[#47cdd0]/40"
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <LogoGrupo grupo={publicacao?.grupoCliente ?? null} tamanho="md" className="mt-0.5" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {item ? (
              <button
                type="button"
                data-abrir
                id={idProcesso}
                onClick={() => onAbrir(linha.id)}
                title="Ver as tarefas, o fluxo, as datas e os responsáveis"
                className="rounded-sm text-sm font-semibold tabular-nums text-[#10293a] underline-offset-4 outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline"
              >
                {processo}
                <span className="sr-only"> · ver as tarefas agendadas</span>
              </button>
            ) : (
              <span id={idProcesso} className="text-sm font-semibold tabular-nums text-[#10293a]">
                {processo}
              </span>
            )}
            {tribunal ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground" title={descricaoDoTribunal(tribunal) ?? undefined}>
                <IconeTribunal sigla={tribunal} />
                {tribunal}
              </span>
            ) : null}
            {publicacao?.demandaRisco ? (
              <Selo tom="perigo" icone={ShieldAlert}>
                Risco
              </Selo>
            ) : null}
          </p>
          <p className="truncate text-sm font-medium text-foreground" title={cliente ?? undefined}>
            {cliente ?? "Sem cliente"}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
            {area ? <SeloArea area={area} /> : <Selo>Sem área</Selo>}
            {dataPublicacao ? <span className="tabular-nums">Publicada em {formatarData(dataPublicacao)}</span> : null}
            {item?.vistadoPor || publicacao?.vistadoEm ? (
              <span>
                Vistada{item?.vistadoPor ? (
                  <>
                    {" "}
                    por <span className="font-medium text-foreground">{item.vistadoPor}</span>
                  </>
                ) : null}
                {publicacao?.vistadoEm ? <span className="tabular-nums"> em {formatarDataHora(publicacao.vistadoEm)}</span> : null}
              </span>
            ) : null}
          </div>
          {item ? <p className="text-xs text-muted-foreground">{resumoDasTarefas(item)}</p> : null}
          {entrada ? (
            <p className="text-xs text-muted-foreground">
              {entrada.entrada.nome} · linha <span className="tabular-nums">{entrada.entrada.linha}</span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="relative z-10 min-w-0 space-y-2 lg:pointer-events-none lg:[&_[title]]:pointer-events-auto lg:[&_a]:pointer-events-auto">
        {pasta ? <PastaNoVios pasta={pasta} /> : null}
        {entrada ? <PastaDaEntrada entrada={entrada} /> : null}
        {publicacao ? (
          <div className="space-y-1">
            <SituacaoNaCentral publicacao={publicacao} />
            {naoChegou && publicacao.centralErro ? <p className="whitespace-pre-wrap break-words text-xs text-red-700">{publicacao.centralErro}</p> : null}
          </div>
        ) : null}
      </div>

      <div className="relative z-10 flex min-w-0 items-start justify-between gap-3 lg:pointer-events-none lg:[&_[title]]:pointer-events-auto lg:[&_a]:pointer-events-auto lg:[&_button]:pointer-events-auto">
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          {agora ? <Selo tom={agora.tom}>{agora.texto}</Selo> : <p className="text-xs text-muted-foreground">Publicação não encontrada</p>}
          {pasta?.semAPasta ? (
            <Selo
              tom="perigo"
              icone={TriangleAlert}
              titulo="A publicação foi liberada antes de o robô terminar e seguiu como se não tivesse pasta. Não abra outra: use esta CI."
            >
              Seguiu sem esta pasta
            </Selo>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {entrada ? (
              <Button asChild type="button" variant="outline" size="sm">
                <Link href={`/operacoes-legais/processos/entrada/${entrada.entrada.id}?linha=${entrada.id}`}>{entrada.situacao === "erro" ? "Corrigir na Entrada" : "Abrir a Entrada"}</Link>
              </Button>
            ) : null}
            {publicacao || daPasta ? <BotaoHistorico publicacaoId={linha.id} processo={processo} /> : null}
            {naoChegou ? (
              <Button type="button" variant="outline" size="sm" onClick={() => onTentar(linha.id)} disabled={ocupado}>
                {ocupado ? <LoaderCircle className="animate-spin" /> : <RotateCcw />}
                Tentar de novo
              </Button>
            ) : null}
          </div>
        </div>
        {item ? <ChevronRight className="mt-0.5 size-4 shrink-0 text-[#9fb8c2] transition-colors group-hover:text-[#347796]" aria-hidden /> : null}
      </div>
    </li>
  );
}

/**
 * Publicações sem pasta no VIOS, numa lista só (pedido de 14/12/2026): as pastas que o robô abriu pela Triagem Manual
 * (antes, uma aba de lá) e as que a controladoria validou na conferência sem pasta, que viram pedido de abertura na
 * Central. Nas da conferência, a linha abre as tarefas com a árvore do fluxo, datas e responsáveis; o que não chegou à
 * Central pode ser tentado de novo. Desde 16/12/2026, também as linhas da Entrada de clientes (módulo Processos), que
 * vão direto ao robô: a linha diz se a pasta abriu, o que foi agendado ou o erro, com o atalho para corrigir lá.
 */
export function PainelAberturaDePasta({
  linhas,
  filtrando,
  carregandoPastas,
  erroPastas,
  onRecarregarPastas,
  onAbrir,
  onTentado,
  onErro,
}: {
  linhas: AberturaUnida[];
  /** Há busca ou filtro: a lista vazia diz que nada combina, e não que não há nenhuma. */
  filtrando: boolean;
  carregandoPastas: boolean;
  erroPastas: string;
  onRecarregarPastas: () => void;
  /** Abre o detalhe da publicação. */
  onAbrir: (id: string) => void;
  /** A Central aceitou: recarrega a lista. */
  onTentado: (texto: string) => void;
  onErro: (texto: string) => void;
}) {
  const [ocupada, setOcupada] = useState<string | null>(null);
  const semAPasta = useMemo(() => linhas.flatMap((linha) => (linha.pasta?.semAPasta ? [linha.pasta] : [])), [linhas]);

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
      onTentado(`Pedido de abertura de pasta criado na Central do SharePoint (item ${corpo.itemId}).`);
    } catch (e) {
      onErro(e instanceof Error ? e.message : "A Central do SharePoint não aceitou o pedido.");
    } finally {
      setOcupada(null);
    }
  }

  return (
    <div className="space-y-4">
      {erroPastas ? (
        <Aviso
          tom="erro"
          titulo="Não foi possível carregar as pastas abertas pelo robô"
          acao={
            <Button size="sm" variant="outline" className="-my-1 shrink-0" onClick={onRecarregarPastas}>
              Tentar de novo
            </Button>
          }
        >
          {erroPastas} Os pedidos que foram à Central do SharePoint estão na lista.
        </Aviso>
      ) : null}
      {semAPasta.length ? (
        <Aviso tom="alerta" titulo={`${semAPasta.length === 1 ? "1 publicação seguiu" : `${semAPasta.length} publicações seguiram`} sem a pasta que o robô abriu`}>
          Foram liberadas antes de o robô terminar: {semAPasta.map((pasta) => `${pasta.processo} (CI ${pasta.ci})`).join(", ")}. Não abra outra pasta para elas: use a CI
          desta lista.
        </Aviso>
      ) : null}
      <Painel>
        <PainelTopo
          titulo={`Abertura de pasta${carregandoPastas ? "" : ` (${linhas.length})`}`}
          descricao={`Publicações sem pasta no VIOS: as pastas que o robô abriu pela Triagem Manual (últimos ${DIAS_PASTAS_ABERTAS} dias), os pedidos que foram à Central do SharePoint depois da conferência e as pastas pedidas na Entrada de clientes, a mais nova primeiro.`}
        >
          {carregandoPastas ? (
            <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
              Carregando as pastas abertas pelo robô
            </span>
          ) : null}
        </PainelTopo>
        {!linhas.length ? (
          carregandoPastas ? null : (
            <Vazio icone={filtrando ? SearchX : FolderPlus} titulo={filtrando ? "Nenhuma abertura de pasta com esse filtro" : "Nenhuma abertura de pasta"}>
              {filtrando ? null : "As pastas que o robô abrir pela Triagem Manual e as publicações validadas sem pasta no VIOS aparecem aqui."}
            </Vazio>
          )
        ) : (
          <>
            <CabecalhoLista className={cn("hidden gap-x-6 lg:grid", COLUNAS)}>
              <span>Processo</span>
              <span>Pasta no VIOS ou pedido</span>
              <span>Publicação agora</span>
            </CabecalhoLista>
            <ul aria-label="Aberturas de pasta" className="divide-y divide-[#eef3f5]">
              {linhas.map((linha) => (
                <LinhaAbertura key={linha.id} linha={linha} ocupado={ocupada === linha.id} onAbrir={onAbrir} onTentar={(id) => void tentar(id)} />
              ))}
            </ul>
          </>
        )}
      </Painel>
    </div>
  );
}
