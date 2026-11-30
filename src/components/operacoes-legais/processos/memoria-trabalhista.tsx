"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CRITERIO_TRABALHISTA, type ContaTrabalhista, type MemoriaTrabalhista, type ParcelaAtualizada } from "@/lib/processos/calculo-trabalhista";
import { formatarData, formatarReal } from "@/lib/processos/rec-credito";
import { cn } from "@/lib/utils";
import { Aviso } from "../vistagem/ui";

const percentual = (valor: number) => `${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;
const fator = (valor: number) => valor.toLocaleString("pt-BR", { minimumFractionDigits: 6, maximumFractionDigits: 6 });

interface Coluna {
  titulo: string;
  /** A coluna só aparece quando alguma parcela passou pela fase. */
  usada: (parcela: ParcelaAtualizada) => boolean;
  valor: (parcela: ParcelaAtualizada) => string;
}

const COLUNAS: Coluna[] = [
  { titulo: "IPCA-E", usada: (p) => p.fatorIpcaE !== 1, valor: (p) => fator(p.fatorIpcaE) },
  { titulo: "Juros TR", usada: (p) => p.fatorIpcaE !== 1 || p.jurosTr !== 0, valor: (p) => percentual(p.jurosTr) },
  { titulo: "SELIC", usada: (p) => p.selic !== 0, valor: (p) => percentual(p.selic) },
  { titulo: "IPCA", usada: (p) => p.fatorIpca !== 1, valor: (p) => fator(p.fatorIpca) },
  { titulo: "Taxa legal", usada: (p) => p.fatorIpca !== 1 || p.taxaLegal !== 0, valor: (p) => percentual(p.taxaLegal) },
];

function TabelaDaConta({ titulo, descricao, conta, ate }: { titulo: string; descricao?: string | null; conta: ContaTrabalhista; ate: string }) {
  const colunas = COLUNAS.filter((coluna) => conta.parcelas.some(coluna.usada));
  const cabecalho = ["Parcela", "Época própria", "Valor", ...colunas.map((coluna) => coluna.titulo), "Corrigido", "Juros", "Total"];
  const total = cabecalho.length;
  return (
    <section className="space-y-1.5">
      <div>
        <h3 className="text-sm font-semibold text-[#10293a]">{titulo}</h3>
        {descricao ? <p className="text-xs text-muted-foreground">{descricao}</p> : null}
      </div>
      <div className="max-h-[22rem] overflow-auto rounded-md border border-[#e6eef0]">
        <table className="w-full min-w-[48rem] text-sm">
          <thead className="sticky top-0 bg-[#f7fbfc] text-xs text-muted-foreground">
            <tr>
              {cabecalho.map((rotulo, indice) => (
                <th key={rotulo} scope="col" className={cn("px-3 py-2 font-medium", indice >= 2 ? "text-right" : "text-left")}>
                  {rotulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e6eef0]">
            {conta.parcelas.map((parcela) => (
              <tr key={`${parcela.descricao}-${parcela.epocaPropria}`}>
                <td className="px-3 py-1.5">{parcela.descricao}</td>
                <td className="px-3 py-1.5 tabular-nums">{formatarData(parcela.epocaPropria)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{formatarReal(parcela.valor)}</td>
                {colunas.map((coluna) => (
                  <td key={coluna.titulo} className="px-3 py-1.5 text-right tabular-nums">
                    {coluna.valor(parcela)}
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right tabular-nums">{formatarReal(parcela.corrigido)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{parcela.juros ? formatarReal(parcela.juros) : "—"}</td>
                <td className="px-3 py-1.5 text-right font-medium tabular-nums">{formatarReal(parcela.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 border-t-2 border-[#c9dde6] bg-[#f7fbfc]">
            {conta.parcelas.length > 1 || conta.reflexos ? (
              <tr>
                <td className="px-3 py-1.5 font-medium">Soma</td>
                <td />
                <td className="px-3 py-1.5 text-right tabular-nums">{formatarReal(conta.valor)}</td>
                <td colSpan={colunas.length} />
                <td className="px-3 py-1.5 text-right tabular-nums">{formatarReal(conta.corrigido)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{formatarReal(conta.juros)}</td>
                <td className="px-3 py-1.5 text-right font-medium tabular-nums">{formatarReal(conta.total)}</td>
              </tr>
            ) : null}
            {conta.reflexos ? (
              <tr>
                <td colSpan={total - 1} className="px-3 py-1.5">
                  (+) Reflexos de {conta.reflexos.percentual.toLocaleString("pt-BR")}% (13º, férias + 1/3, FGTS…) sobre o adicional atualizado
                  <span className="block text-[11px] text-muted-foreground">no cálculo nominal: {formatarReal(conta.reflexos.nominal)}</span>
                </td>
                <td className="px-3 py-1.5 text-right font-medium tabular-nums">{formatarReal(conta.reflexos.valor)}</td>
              </tr>
            ) : null}
            <tr>
              <td colSpan={total - 1} className="px-3 py-2 text-right font-semibold">
                Atualizado em {formatarData(ate)}
              </td>
              <td className="px-3 py-2 text-right text-base font-semibold tabular-nums text-[#10293a]">{formatarReal(conta.totalGeral)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/**
 * Valor atualizado pela regra trabalhista (valor da causa ou risco do adicional) como botão: ao clicar, abre a
 * memória do cálculo com as fases, os índices de cada uma e as parcelas. `conta` escolhe o total do botão.
 */
export function ValorAtualizadoTrabalhista({
  memoria,
  conta,
  rotulo,
  className,
}: {
  memoria: MemoriaTrabalhista;
  conta: "valorDaCausa" | "risco";
  rotulo?: string;
  className?: string;
}) {
  const [aberta, setAberta] = useState(false);
  const escolhida = memoria[conta];
  if (!escolhida) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setAberta(true)}
        title="Ver a memória do cálculo trabalhista"
        className={cn("inline-flex max-w-full items-center gap-1 truncate text-left underline decoration-dotted underline-offset-4 hover:text-[#285f7a]", className)}
      >
        <Calculator className="size-3 shrink-0" aria-hidden />
        <span className="truncate tabular-nums">
          {rotulo ? `${rotulo} ` : ""}
          {formatarReal(escolhida.totalGeral)}
        </span>
      </button>
      <Dialog open={aberta} onOpenChange={setAberta}>
        <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="border-b border-[#e6eef0] px-5 py-4 text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Calculator className="size-4 text-[#3e84a8]" aria-hidden /> Memória do cálculo trabalhista
            </DialogTitle>
            <DialogDescription>
              Atualização pela regra da Justiça do Trabalho (ADC 58/59 e Lei 14.905/2024) até {formatarData(memoria.ate)}, com ajuizamento em {formatarData(memoria.ajuizamento)}.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {memoria.fases.length ? (
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#10293a]">Índices de cada fase</h3>
                <div className="grid gap-2 sm:grid-cols-3">
                  {memoria.fases.map((fase) => (
                    <div key={fase.chave} className="rounded-md border border-[#e6eef0] bg-[#f7fbfc] px-3 py-2">
                      <p className="text-xs font-semibold text-[#285f7a]">{fase.rotulo}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatarData(fase.de)} a {formatarData(fase.ate)}
                      </p>
                      <dl className="mt-1 space-y-0.5 text-xs">
                        {fase.indices.map((indice) => (
                          <div key={indice.nome} className="flex justify-between gap-2">
                            <dt className="text-muted-foreground">{indice.nome}</dt>
                            <dd className="tabular-nums text-foreground">{indice.tipo === "fator" ? fator(indice.valor) : percentual(indice.valor)}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">Acumulados no período inteiro de cada fase; cada parcela usa só o trecho dela, a partir da sua época própria.</p>
              </section>
            ) : null}
            {memoria.valorDaCausa ? <TabelaDaConta titulo="Valor da causa" descricao="Desde o ajuizamento." conta={memoria.valorDaCausa} ate={memoria.ate} /> : null}
            {memoria.risco ? <TabelaDaConta titulo="Risco do adicional, mês a mês" descricao={memoria.riscoDescricao} conta={memoria.risco} ate={memoria.ate} /> : null}
            {memoria.avisos.length ? <Aviso tom="alerta">{memoria.avisos.join("\n")}</Aviso> : null}
            <div>
              <p className="text-xs font-semibold uppercase text-[#285f7a]">Critério</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                {CRITERIO_TRABALHISTA.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
