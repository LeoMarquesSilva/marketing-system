"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, Download, FileSpreadsheet, LoaderCircle, Tags, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { somarDias } from "@/lib/audiencias/agenda";
import { audienciasDaExportacao as audienciasDoExcel, doModelo, entraNoTotal, nomeDoCliente, type ModeloDaExportacao } from "@/lib/audiencias/exportacao";
import { ROTULO_TIPO, type Audiencia, type TipoAudiencia } from "@/lib/audiencias/tipos";
import { cn } from "@/lib/utils";
import { IconeOpcao, Seletor } from "../vistagem/seletor";
import { Aviso } from "../vistagem/ui";
import { Avatar, LogoCliente, mensagemDeErro, pautaApi, type DadosDaPauta } from "./comum";

const MODELOS: { valor: ModeloDaExportacao; rotulo: string; icone: LucideIcon; dica: string }[] = [
  { valor: "cliente", rotulo: "Para o cliente", icone: Building2, dica: "Como a planilha que vai ao cliente: abas Pauta e Total (sem sessões), sem responsável, link da sala e prévias." },
  { valor: "interno", rotulo: "Interno", icone: FileSpreadsheet, dica: "Com o resumo, quem vai (titular / backup) e o link da sala." },
];

/** O mesmo limite da API da pauta (`pautaDoPeriodo`). */
const MAXIMO_DIAS = 120;

export interface FiltroDoExcel {
  /** AAAA-MM-DD, os dois inclusive. */
  de: string;
  ate: string;
  pessoa: string;
  tipo: string;
}

/**
 * "Exportar Excel" com escolha (pedido de 30/11/2026): período (até 120 dias, não só o da tela), um cliente, os tipos e
 * a pessoa. Abre com os filtros da tela (a tela monta o modal a cada abertura); o período diferente do carregado é lido
 * de novo da API.
 *
 * 08/12/2026: o modelo "Para o cliente" (padrão) sai como a planilha que a equipe manda ao cliente (abas Pauta e Total,
 * sem responsável, link da sala e prévias); o "Interno" sai como antes. O filtro é pelo grupo cliente.
 */
export function ExportarPautaDialog({
  aoFechar,
  inicial,
  carregados,
}: {
  aoFechar: () => void;
  inicial: FiltroDoExcel;
  /** A pauta que a tela já tem, para não pedir de novo o mesmo período. */
  carregados: { de: string; ate: string; dados: DadosDaPauta } | null;
}) {
  const [de, setDe] = useState(inicial.de);
  const [ate, setAte] = useState(inicial.ate);
  const [modelo, setModelo] = useState<ModeloDaExportacao>("cliente");
  const [clienteEscolhido, setClienteEscolhido] = useState("");
  // Abre no modelo do cliente, que não tem prévia: o filtro "Prévia" da tela não vem junto.
  const [tipos, setTipos] = useState<Set<string>>(() => new Set(inicial.tipo && inicial.tipo !== "previa" ? [inicial.tipo] : []));
  const [pessoa, setPessoa] = useState(inicial.pessoa);
  const [lidos, setLidos] = useState<{ chave: string; dados: DadosDaPauta } | null>(null);
  const [falha, setFalha] = useState<{ chave: string; mensagem: string } | null>(null);

  const periodoInvalido = !de || !ate ? "Escolha o primeiro e o último dia." : ate < de ? "O último dia vem antes do primeiro." : somarDias(de, MAXIMO_DIAS) < ate ? `O período vai até ${MAXIMO_DIAS} dias.` : null;

  // O período escolhido: o da tela, se for o mesmo; senão, lido da API (a resposta de um período anterior é descartada).
  const chave = `${de}|${ate}`;
  const daTela = carregados && carregados.de === de && carregados.ate === ate ? carregados.dados : null;
  const dados = daTela ?? (lidos?.chave === chave ? lidos.dados : null);
  const erro = !daTela && falha?.chave === chave ? falha.mensagem : null;
  const carregando = !periodoInvalido && !dados && !erro;
  const pedido = useRef(0);
  useEffect(() => {
    if (periodoInvalido || daTela) return;
    const este = ++pedido.current;
    const espera = window.setTimeout(() => {
      pautaApi
        .get<DadosDaPauta>(`?de=${de}&ate=${ate}`)
        .then((resposta) => (este === pedido.current ? setLidos({ chave: `${de}|${ate}`, dados: resposta }) : null))
        .catch((e) => (este === pedido.current ? setFalha({ chave: `${de}|${ate}`, mensagem: mensagemDeErro(e) }) : null));
    }, 300);
    return () => window.clearTimeout(espera);
  }, [de, ate, periodoInvalido, daTela]);

  const pessoas = useMemo(() => new Map((dados?.pessoas ?? []).map((p) => [p.id, p])), [dados]);
  const doPeriodo = useMemo(() => doModelo(audienciasDoExcel(dados?.audiencias ?? [], { cliente: "", tipos: new Set(), pessoa: "" }), modelo), [dados, modelo]);

  // As opções contam o que sobra com os outros filtros (como os filtros da tela).
  const clientes = useMemo(() => {
    const contagem = new Map<string, { quantidade: number; aud: Audiencia }>();
    for (const a of audienciasDoExcel(doPeriodo, { cliente: "", tipos, pessoa })) {
      const nome = nomeDoCliente(a);
      contagem.set(nome, { quantidade: (contagem.get(nome)?.quantidade ?? 0) + 1, aud: a });
    }
    return [...contagem.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [doPeriodo, tipos, pessoa]);
  const porTipo = useMemo(() => {
    const contagem = new Map<string, number>();
    for (const a of audienciasDoExcel(doPeriodo, { cliente: clienteEscolhido, tipos: new Set(), pessoa })) contagem.set(a.tipo, (contagem.get(a.tipo) ?? 0) + 1);
    return contagem;
  }, [doPeriodo, clienteEscolhido, pessoa]);
  const porPessoa = useMemo(() => {
    const contagem = new Map<string, number>();
    for (const a of audienciasDoExcel(doPeriodo, { cliente: clienteEscolhido, tipos, pessoa: "" }))
      for (const id of new Set([a.titularId, a.backupId])) if (id) contagem.set(id, (contagem.get(id) ?? 0) + 1);
    return contagem;
  }, [doPeriodo, clienteEscolhido, tipos]);

  const escolhidas = useMemo(() => audienciasDoExcel(doPeriodo, { cliente: clienteEscolhido, tipos, pessoa }), [doPeriodo, clienteEscolhido, tipos, pessoa]);
  const noTotal = escolhidas.filter(entraNoTotal).length;
  const prontos = Boolean(dados) && !carregando && !periodoInvalido && !erro;

  function alternarTipo(tipo: string) {
    setTipos((atual) => {
      const novo = new Set(atual);
      if (novo.has(tipo)) novo.delete(tipo);
      else novo.add(tipo);
      return novo;
    });
  }

  // No modelo do cliente não há prévia: desmarca o tipo, senão o filtro ficaria preso num botão que some.
  function escolherModelo(valor: ModeloDaExportacao) {
    setModelo(valor);
    if (valor === "cliente")
      setTipos((atual) => {
        if (!atual.has("previa")) return atual;
        const novo = new Set(atual);
        novo.delete("previa");
        return novo;
      });
  }

  async function baixar() {
    const { baixarPlanilhaDaPauta } = await import("@/lib/audiencias/planilha-pauta");
    baixarPlanilhaDaPauta(escolhidas, pessoas, { modelo, periodo: { de, ate }, cliente: clienteEscolhido || undefined });
    aoFechar();
  }

  const chip = (ativo: boolean) =>
    cn(
      "inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-sm transition-colors duration-150",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50",
      ativo ? "border-[#347796] bg-[#347796] font-medium text-white" : "border-input bg-white text-muted-foreground hover:bg-[#47cdd0]/10 hover:text-foreground"
    );
  const contagem = (n: number, ativo: boolean) => (
    <span className={cn("rounded-full px-1.5 text-xs font-semibold tabular-nums", ativo ? "bg-white/20 text-white" : "bg-[#eef3f5] text-foreground/70")}>{n}</span>
  );
  const tiposDoPeriodo = (Object.keys(ROTULO_TIPO) as TipoAudiencia[]).filter((t) => porTipo.has(t) || tipos.has(t));

  return (
    <Dialog open onOpenChange={(v) => (!v ? aoFechar() : null)}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="border-b border-[#e6eef0] px-5 py-4 text-left">
          <DialogTitle>Exportar a pauta em Excel</DialogTitle>
          <DialogDescription>Escolha o modelo, o período, o grupo cliente e os tipos. Observações e alertas internos nunca vão para a planilha.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold">Modelo</p>
            <div role="radiogroup" aria-label="Modelo da planilha" className="flex flex-wrap items-center gap-1.5">
              {MODELOS.map((m) => {
                const ativo = modelo === m.valor;
                const Icone = m.icone;
                return (
                  <button key={m.valor} type="button" role="radio" aria-checked={ativo} onClick={() => escolherModelo(m.valor)} className={chip(ativo)}>
                    <Icone className={cn("size-4", !ativo && "text-[#3e84a8]")} aria-hidden />
                    {m.rotulo}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">{MODELOS.find((m) => m.valor === modelo)!.dica}</p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold">Período</p>
            <div className="flex flex-wrap items-center gap-2">
              <DatePickerField value={de} onChange={setDe} className="w-[10.5rem]" endYear={Number(inicial.de.slice(0, 4)) + 1} />
              <span className="text-sm text-muted-foreground">até</span>
              <DatePickerField value={ate} onChange={setAte} className="w-[10.5rem]" endYear={Number(inicial.de.slice(0, 4)) + 1} />
            </div>
            {periodoInvalido ? <Aviso tom="alerta">{periodoInvalido}</Aviso> : null}
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold">Grupo cliente</p>
            <Seletor
              rotulo="Grupo cliente"
              valor={clienteEscolhido}
              onChange={setClienteEscolhido}
              desabilitado={!dados}
              todos={{ rotulo: "Todos os grupos", contagem: audienciasDoExcel(doPeriodo, { cliente: "", tipos, pessoa }).length, icone: <IconeOpcao icone={Users} /> }}
              opcoes={clientes.map(([nome, { quantidade, aud }]) => ({ valor: nome, rotulo: nome, contagem: quantidade, icone: <LogoCliente aud={aud} tamanho="sm" /> }))}
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold">Tipos de audiência</p>
            <div role="group" aria-label="Tipos de audiência" className="flex flex-wrap items-center gap-1.5">
              <button type="button" aria-pressed={!tipos.size} onClick={() => setTipos(new Set())} className={chip(!tipos.size)}>
                Todos
                {contagem(audienciasDoExcel(doPeriodo, { cliente: clienteEscolhido, tipos: new Set(), pessoa }).length, !tipos.size)}
              </button>
              {tiposDoPeriodo.map((t) => {
                const ativo = tipos.has(t);
                return (
                  <button key={t} type="button" aria-pressed={ativo} onClick={() => alternarTipo(t)} className={chip(ativo)}>
                    <Tags className={cn("size-4", !ativo && "text-[#3e84a8]")} aria-hidden />
                    {ROTULO_TIPO[t]}
                    {contagem(porTipo.get(t) ?? 0, ativo)}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">Dá para marcar mais de um tipo. Nenhum marcado = todos.</p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold">Quem vai</p>
            <Seletor
              rotulo="Pessoa"
              valor={pessoa}
              onChange={setPessoa}
              desabilitado={!dados}
              todos={{ rotulo: "Todas as pessoas", contagem: audienciasDoExcel(doPeriodo, { cliente: clienteEscolhido, tipos, pessoa: "" }).length, icone: <IconeOpcao icone={Users} /> }}
              opcoes={(dados?.pessoas ?? [])
                .filter((p) => p.fazAudiencia && p.ativo)
                .map((p) => ({ valor: p.id, rotulo: p.nomeCurto, contagem: porPessoa.get(p.id) ?? 0, icone: <Avatar pessoa={p} className="size-5" /> }))}
            />
          </div>

          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2 border-t border-[#e6eef0] px-5 py-3 sm:justify-between">
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {carregando ? (
              <span className="inline-flex items-center gap-1.5">
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
                Lendo a pauta do período…
              </span>
            ) : prontos ? (
              <>
                <b className="font-semibold tabular-nums text-foreground">{escolhidas.length}</b> {escolhidas.length === 1 ? "compromisso" : "compromissos"} na planilha
                {modelo === "cliente" && noTotal !== escolhidas.length ? <> · {noTotal} na aba Total</> : null}
              </>
            ) : null}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button onClick={() => void baixar()} disabled={!prontos || !escolhidas.length}>
              <Download />
              Baixar Excel
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
