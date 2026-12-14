"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Seletor } from "../vistagem/seletor";
import { Selo } from "../vistagem/ui";
import { diaPorExtenso, quando } from "./comum";
import type { EstadoAoVivo } from "./use-ao-vivo";

/** O dia da lista, como as abas da planilha, o estado do tempo real e a leitura do VIOS. */
export function NavegacaoDeDias({
  dia,
  hoje,
  dias,
  viosLidoEm,
  aoVivo,
  carregando,
  abrir,
}: {
  dia: string;
  hoje: string;
  /** Do mais novo para o mais antigo. */
  dias: string[];
  viosLidoEm: string | null;
  aoVivo: EstadoAoVivo;
  carregando: boolean;
  abrir: (dia: string | null) => void;
}) {
  const posicao = dias.indexOf(dia);
  const anterior = posicao >= 0 ? dias[posicao + 1] : undefined;
  const seguinte = posicao > 0 ? dias[posicao - 1] : undefined;
  const opcoes = (posicao >= 0 ? dias : [dia, ...dias]).map((d) => ({ valor: d, rotulo: diaPorExtenso(d), descricao: d === hoje ? "Hoje" : null }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" aria-label="Dia anterior" disabled={!anterior || carregando} onClick={() => abrir(anterior ?? null)}>
        <ChevronLeft className="size-4" aria-hidden />
      </Button>
      <Seletor rotulo="Dia" valor={dia} onChange={abrir} opcoes={opcoes} className="w-60" />
      <Button variant="outline" size="icon" aria-label="Dia seguinte" disabled={!seguinte || carregando} onClick={() => abrir(seguinte ?? null)}>
        <ChevronRight className="size-4" aria-hidden />
      </Button>
      <SeloAoVivo estado={aoVivo} />
      {viosLidoEm ? <span className="text-xs text-muted-foreground">VIOS lido em {quando(viosLidoEm)}</span> : null}
    </div>
  );
}

function SeloAoVivo({ estado }: { estado: EstadoAoVivo }) {
  if (estado === "ao-vivo")
    return (
      <Selo tom="sucesso" titulo="As mudanças de todos aparecem aqui na hora">
        <span className="mr-1.5 inline-block size-1.5 rounded-full bg-emerald-500 align-middle" aria-hidden />
        Ao vivo
      </Selo>
    );
  if (estado === "conectando") return <Selo>Conectando…</Selo>;
  return (
    <Selo tom="alerta" titulo="O que você preenche é salvo, mas as mudanças dos outros só aparecem quando a conexão voltar ou ao recarregar a página.">
      Sem tempo real
    </Selo>
  );
}
