"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarCheck, CalendarDays, CalendarOff, Landmark, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { Segmented } from "@/components/facilities/form-parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { authFetch } from "@/lib/auth-fetch";
import { cn } from "@/lib/utils";
import { TODOS_OS_TRIBUNAIS, descricaoDoDiaDoTribunal, normalizarDiasDosTribunais, type DiaDoTribunal } from "@/lib/vistagem/dias-dos-tribunais";
import type { FeriadoDaControladoria } from "@/lib/vistagem/feriados";
import type { FeriadoDoViosParaVer } from "@/lib/vistagem/feriados-vios-server";
import type { PainelDeRegras } from "@/lib/vistagem/regras-server";
import { CartaoEditavel } from "./configuracoes-ui";
import { formatarDataHora } from "./publicacao-ui";
import { Aviso, Carregando, Painel, Selo } from "./ui";

/**
 * Vistagem › Configurações › Feriados. Os dias sem expediente por tribunal se editam aqui (regra `diasDosTribunais`,
 * com histórico). Os da Controladoria (SIOE), os nacionais e os do VIOS só se consultam: cada um diz onde muda.
 */

interface FeriadosParaConsultar {
  tribunais: string[];
  controladoria: { anos: number[]; anosNoSioe: number[]; sioe: FeriadoDaControladoria[]; nacionais: { dia: string; nome: string }[] } | null;
  controladoriaErro: string | null;
  vios: { feriados: FeriadoDoViosParaVer[]; lidoEm: string | null } | null;
  viosErro: string | null;
}

const SEMANA = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });
const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const comSemana = (iso: string) => `${dataBr(iso)} (${SEMANA.format(new Date(`${iso}T12:00:00Z`)).replace(".", "")})`;
const hojeIso = () => new Date().toISOString().slice(0, 10);

const GRUPOS: { rotulo: string; filtro: (tribunal: string) => boolean }[] = [
  { rotulo: "Superiores", filtro: (t) => ["STF", "STJ", "TST", "TSE", "STM", "CNJ"].includes(t) },
  { rotulo: "Federais", filtro: (t) => t.startsWith("TRF") },
  { rotulo: "Estaduais", filtro: (t) => t.startsWith("TJ") },
  { rotulo: "Trabalho", filtro: (t) => t.startsWith("TRT") },
];

function textoDosTribunais(linha: DiaDoTribunal): string {
  return linha.tribunais.includes(TODOS_OS_TRIBUNAIS) ? "Todos os tribunais" : linha.tribunais.join(", ");
}

/* ------------------------------------------------------------- explicação */

function DeOndeVem() {
  const itens = [
    {
      icone: CalendarOff,
      titulo: "Dias por tribunal",
      onde: "Editáveis aqui",
      texto:
        "Só o prazo: o dia sem expediente não conta nos dias úteis, e a fatal que cai nele vai para o próximo dia com expediente. As outras datas (Enviar, Revisar, Protocolar antes da fatal) podem cair nele.",
    },
    {
      icone: Landmark,
      titulo: "Controladoria (SIOE) e nacionais",
      onde: "Mudam na planilha de feriados do SIOE",
      texto:
        "Valem para todos os processos: não contam no prazo, e as datas das tarefas não ficam neles. Nos anos que a planilha ainda não tem, entram os feriados nacionais calculados (Carnaval e Corpus Christi inclusos).",
    },
    {
      icone: CalendarDays,
      titulo: "VIOS",
      onde: "Mudam no VIOS, em Agenda › Feriados",
      texto:
        "O VIOS passa a tarefa desses dias para o dia útil seguinte, então a vistagem trava a data onde o feriado vale (estado e grau). O robô relê a lista no Atualizar do Fluxo do VIOS.",
    },
  ];
  return (
    <Painel>
      <div className="grid gap-px bg-[#e6eef0] md:grid-cols-3">
        {itens.map(({ icone: Icone, titulo, onde, texto }) => (
          <div key={titulo} className="bg-white px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-md bg-[#e8f8f8] text-[#347796]" aria-hidden>
                <Icone className="size-4" />
              </span>
              <h3 className="text-sm font-semibold text-foreground">{titulo}</h3>
            </div>
            <p className="mt-1 text-xs font-medium text-[#285f7a]">{onde}</p>
            <p className="mt-1 text-xs text-muted-foreground">{texto}</p>
          </div>
        ))}
      </div>
    </Painel>
  );
}

/* --------------------------------------------------------------- editável */

function LinhaDoDia({ linha, onEditar, onRemover }: { linha: DiaDoTribunal; onEditar: () => void; onRemover: () => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const todos = linha.tribunais.includes(TODOS_OS_TRIBUNAIS);
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 py-2">
      <div className="w-36 shrink-0">
        <Selo tom={linha.expediente ? "sucesso" : "perigo"} icone={linha.expediente ? CalendarCheck : CalendarOff}>
          {linha.expediente ? "Com expediente" : "Sem expediente"}
        </Selo>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm text-foreground">
          {linha.motivo}
          {linha.cidades?.length ? <span className="text-muted-foreground"> · só em {linha.cidades.join(", ")}</span> : null}
        </p>
        <p className={cn("text-xs", todos ? "font-medium text-[#285f7a]" : "text-muted-foreground")}>{textoDosTribunais(linha)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {confirmando ? (
          <>
            <Button size="xs" variant="destructive" onClick={onRemover}>
              Tirar
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
          </>
        ) : (
          <>
            <Button size="icon-xs" variant="ghost" aria-label={`Editar ${descricaoDoDiaDoTribunal(linha)}`} onClick={onEditar}>
              <Pencil />
            </Button>
            <Button size="icon-xs" variant="ghost" aria-label={`Tirar ${descricaoDoDiaDoTribunal(linha)}`} onClick={() => setConfirmando(true)}>
              <Trash2 />
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function DiasPorTribunal({
  painel,
  salvando,
  onSalvar,
  onEditar,
}: {
  painel: PainelDeRegras;
  salvando: boolean;
  onSalvar: (lista: DiaDoTribunal[]) => void;
  onEditar: (indice: number | null) => void;
}) {
  const lista = painel.configuracoes.diasDosTribunais;
  const [passados, setPassados] = useState(false);
  const hoje = hojeIso();
  const porDia = useMemo(() => {
    const grupos = new Map<string, { linha: DiaDoTribunal; indice: number }[]>();
    lista.forEach((linha, indice) => {
      if (!passados && linha.dia < hoje) return;
      grupos.set(linha.dia, [...(grupos.get(linha.dia) ?? []), { linha, indice }]);
    });
    return [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [lista, passados, hoje]);
  const escondidos = lista.filter((linha) => linha.dia < hoje).length;
  const ehPadrao = JSON.stringify(lista) === JSON.stringify(painel.padroes.diasDosTribunais);
  const ultima = painel.historico.find((item) => item.chave === "diasDosTribunais");
  return (
    <CartaoEditavel
      icone={CalendarOff}
      titulo="Dias sem expediente por tribunal"
      descricao="Para o dia em que um tribunal fecha e outro funciona (o Dia da Justiça de 2026, por exemplo). Vale o tribunal e, se houver, a cidade do órgão da publicação. Uma linha de todos os tribunais vale para quem não tem linha própria no dia."
      acao={
        <Button size="sm" variant="outline" onClick={() => onEditar(null)} disabled={salvando}>
          <Plus />
          Adicionar dia
        </Button>
      }
      rodape={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {ultima ? (
              <>
                Alterada por <span className="font-medium text-foreground">{ultima.alteradoPor ?? "admin"}</span> em {formatarDataHora(ultima.alteradoEm)}
              </>
            ) : (
              "Sem alteração: vale a lista da planilha do Samuel (25/11/2026)."
            )}
          </p>
          {!ehPadrao ? (
            <Button size="xs" variant="ghost" onClick={() => onSalvar(painel.padroes.diasDosTribunais)} disabled={salvando}>
              <RotateCcw />
              Voltar ao padrão
            </Button>
          ) : null}
        </div>
      }
    >
      {escondidos ? (
        <label className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={passados} onChange={(evento) => setPassados(evento.target.checked)} />
          Mostrar os dias que já passaram ({escondidos} {escondidos === 1 ? "linha" : "linhas"})
        </label>
      ) : null}
      {porDia.length ? (
        <div className="space-y-3">
          {porDia.map(([dia, linhas]) => (
            <section key={dia} aria-label={dataBr(dia)} className="rounded-md border border-[#e6eef0]">
              <h4 className="border-b border-[#eef3f5] bg-[#f7fbfc] px-3 py-1.5 text-xs font-semibold tabular-nums text-foreground">{comSemana(dia)}</h4>
              <ul className="divide-y divide-[#eef3f5] px-3">
                {linhas.map(({ linha, indice }) => (
                  <LinhaDoDia
                    key={indice}
                    linha={linha}
                    onEditar={() => onEditar(indice)}
                    onRemover={() => onSalvar(lista.filter((_, posicao) => posicao !== indice))}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum dia daqui para frente. Use &quot;Adicionar dia&quot;.</p>
      )}
    </CartaoEditavel>
  );
}

function DialogoDoDia({
  inicial,
  tribunais,
  salvando,
  onFechar,
  onSalvar,
}: {
  inicial: DiaDoTribunal | null;
  tribunais: string[];
  salvando: boolean;
  onFechar: () => void;
  onSalvar: (linha: DiaDoTribunal) => void;
}) {
  const [dia, setDia] = useState(inicial?.dia ?? "");
  const [expediente, setExpediente] = useState<"sem" | "com">(inicial?.expediente ? "com" : "sem");
  const [motivo, setMotivo] = useState(inicial?.motivo ?? "");
  const [escolhidos, setEscolhidos] = useState<string[]>(inicial ? [...inicial.tribunais] : []);
  const [cidades, setCidades] = useState((inicial?.cidades ?? []).join(", "));
  const todos = escolhidos.includes(TODOS_OS_TRIBUNAIS);
  const alternar = (tribunal: string) =>
    setEscolhidos((atual) => (atual.includes(tribunal) ? atual.filter((item) => item !== tribunal) : [...atual.filter((item) => item !== TODOS_OS_TRIBUNAIS), tribunal]));
  const doGrupo = (filtro: (tribunal: string) => boolean) => tribunais.filter(filtro);
  const pronto = /^\d{4}-\d{2}-\d{2}$/.test(dia) && motivo.trim().length >= 2 && escolhidos.length > 0;
  return (
    <Dialog open onOpenChange={(abrir) => !abrir && onFechar()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{inicial ? "Editar dia" : "Adicionar dia"}</DialogTitle>
          <DialogDescription>
            Sem expediente: o dia não conta no prazo em dias úteis, e a fatal que cai nele vai para o próximo dia com expediente. Com expediente: o dia conta
            normalmente para esses tribunais, mesmo que outra linha diga o contrário para todos.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              Data
              <Input type="date" value={dia} onChange={(evento) => setDia(evento.target.value)} className="w-44" aria-label="Data" />
            </label>
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Situação</span>
              <Segmented<"sem" | "com">
                label="Situação do dia"
                value={expediente}
                options={[
                  { value: "sem", label: "Sem expediente", icon: CalendarOff },
                  { value: "com", label: "Com expediente", icon: CalendarCheck },
                ]}
                onChange={setExpediente}
              />
            </div>
            <label className="grid min-w-48 flex-1 gap-1.5 text-xs font-medium text-muted-foreground">
              Motivo
              <Input value={motivo} onChange={(evento) => setMotivo(evento.target.value)} placeholder="Dia da Justiça" maxLength={120} aria-label="Motivo" />
            </label>
          </div>
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-muted-foreground">Tribunais</span>
              <Button
                type="button"
                size="xs"
                variant={todos ? "default" : "outline"}
                onClick={() => setEscolhidos(todos ? [] : [TODOS_OS_TRIBUNAIS])}
              >
                Todos os tribunais
              </Button>
              {GRUPOS.map((grupo) => (
                <Button
                  key={grupo.rotulo}
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    setEscolhidos((atual) => [...new Set([...atual.filter((item) => item !== TODOS_OS_TRIBUNAIS), ...doGrupo(grupo.filtro)])])
                  }
                >
                  <Plus />
                  {grupo.rotulo}
                </Button>
              ))}
              {escolhidos.length ? (
                <Button type="button" size="xs" variant="ghost" onClick={() => setEscolhidos([])}>
                  <X />
                  Limpar
                </Button>
              ) : null}
            </div>
            <div className={cn("flex flex-wrap gap-1", todos && "opacity-40")} role="group" aria-label="Tribunais da linha">
              {tribunais.map((tribunal) => {
                const marcado = escolhidos.includes(tribunal);
                return (
                  <button
                    key={tribunal}
                    type="button"
                    aria-pressed={marcado}
                    onClick={() => alternar(tribunal)}
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ring-1 ring-inset transition-colors",
                      marcado ? "bg-[#183f50] text-white ring-[#183f50]" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
                    )}
                  >
                    {tribunal}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Só nas varas destas cidades (opcional, separadas por vírgula)
            <Input
              value={cidades}
              onChange={(evento) => setCidades(evento.target.value)}
              placeholder="Guarulhos, Diadema"
              aria-label="Cidades"
            />
            <span className="font-normal">
              Vale quando o órgão da publicação tem o nome da cidade (ex.: &quot;5ª Vara do Trabalho de Guarulhos&quot;). Ganha da linha do tribunal inteiro no mesmo
              dia.
            </span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button
            disabled={!pronto || salvando}
            onClick={() =>
              onSalvar({
                dia,
                expediente: expediente === "com",
                motivo: motivo.trim(),
                tribunais: escolhidos,
                ...(cidades.trim() ? { cidades: cidades.split(",").map((cidade) => cidade.trim()).filter(Boolean) } : {}),
              })
            }
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* --------------------------------------------------------------- consulta */

function FeriadosDaControladoria({ dados, erro }: { dados: FeriadosParaConsultar["controladoria"]; erro: string | null }) {
  const linhas = useMemo(
    () =>
      [
        ...(dados?.sioe ?? []).map((item) => ({ dia: item.dia, fim: item.fim, nome: item.nome, fonte: "SIOE" as const, vale: item.valeNoPrazo })),
        ...(dados?.nacionais ?? []).map((item) => ({ dia: item.dia, fim: null, nome: item.nome, fonte: "nacional" as const, vale: true })),
      ].sort((a, b) => a.dia.localeCompare(b.dia)),
    [dados]
  );
  const anos = [...new Set(linhas.map((linha) => linha.dia.slice(0, 4)))];
  return (
    <Painel>
      <div className="flex items-start gap-3 border-b border-[#e6eef0] px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-sky-50 text-sky-800" aria-hidden>
          <Landmark className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">Feriados da Controladoria (SIOE) e nacionais</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Só consulta. Mudam na planilha de feriados do SIOE.{" "}
            {dados?.anosNoSioe.length ? `A planilha tem ${dados.anosNoSioe.join(", ")}.` : ""}{" "}
            {dados && dados.anos.some((ano) => !dados.anosNoSioe.includes(ano))
              ? `Em ${dados.anos.filter((ano) => !dados.anosNoSioe.includes(ano)).join(", ")}, entram os nacionais calculados.`
              : ""}
          </p>
        </div>
      </div>
      {erro ? (
        <div className="p-4">
          <Aviso tom="erro">{erro}</Aviso>
        </div>
      ) : (
        <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
          {anos.map((ano) => (
            <section key={ano} aria-label={`Feriados de ${ano}`}>
              <h4 className="mb-1 text-xs font-semibold text-foreground">{ano}</h4>
              <ul className="space-y-1">
                {linhas
                  .filter((linha) => linha.dia.startsWith(ano))
                  .map((linha) => (
                    <li key={`${linha.fonte}-${linha.dia}-${linha.nome}`} className={cn("flex items-baseline gap-2 text-xs", !linha.vale && "text-muted-foreground")}>
                      <span className={cn("shrink-0 tabular-nums", linha.fim ? "w-[8.75rem]" : "w-[4.5rem]")}>
                        {dataBr(linha.dia)}
                        {linha.fim ? ` a ${dataBr(linha.fim)}` : ""}
                      </span>
                      <span className={cn("min-w-0 flex-1", !linha.vale && "line-through decoration-slate-300")}>{linha.nome}</span>
                      {linha.fonte === "nacional" ? <span className="shrink-0 text-[10px] uppercase text-muted-foreground">calc.</span> : null}
                      {!linha.vale ? <span className="shrink-0 text-[10px] text-muted-foreground">não suspende</span> : null}
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Painel>
  );
}

function ondeValeNoVios(feriado: FeriadoDoViosParaVer): string {
  const partes = [feriado.estados ? feriado.estados.join(", ") : null, feriado.jurisdicoes ? feriado.jurisdicoes.join(", ").toLowerCase() : null].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Todos os processos";
}

function FeriadosDoVios({ dados, erro }: { dados: FeriadosParaConsultar["vios"]; erro: string | null }) {
  return (
    <Painel>
      <div className="flex items-start gap-3 border-b border-[#e6eef0] px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#eeedf5] text-[#48466e]" aria-hidden>
          <CalendarDays className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">Feriados do VIOS</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Só consulta. Mudam no VIOS, em Agenda › Feriados; o robô relê no Atualizar do Fluxo do VIOS.
            {dados?.lidoEm ? ` Última leitura: ${formatarDataHora(dados.lidoEm)}.` : ""}
          </p>
        </div>
      </div>
      {erro ? (
        <div className="p-4">
          <Aviso tom="erro">{erro}</Aviso>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#f7fbfc] text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-1.5 font-medium">Data</th>
                <th className="px-2 py-1.5 font-medium">Nome</th>
                <th className="px-2 py-1.5 font-medium">Adia tarefa processual</th>
                <th className="px-4 py-1.5 font-medium">Onde vale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f5]">
              {(dados?.feriados ?? []).map((feriado) => (
                <tr key={feriado.id} className={cn(!feriado.postergaProcessuais && "text-muted-foreground")}>
                  <td className="whitespace-nowrap px-4 py-1.5 tabular-nums">
                    {dataBr(feriado.dataInicio)}
                    {feriado.dataFim > feriado.dataInicio ? ` a ${dataBr(feriado.dataFim)}` : ""}
                  </td>
                  <td className="px-2 py-1.5">{feriado.nome ?? "—"}</td>
                  <td className="px-2 py-1.5">{feriado.postergaProcessuais ? "Sim" : "Não"}</td>
                  <td className="px-4 py-1.5">{feriado.postergaProcessuais ? ondeValeNoVios(feriado) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Painel>
  );
}

/* ------------------------------------------------------------------- aba */

export function FeriadosDaVistagem({
  painel,
  salvando,
  onSalvar,
}: {
  painel: PainelDeRegras;
  salvando: boolean;
  onSalvar: (lista: DiaDoTribunal[]) => void;
}) {
  const [consulta, setConsulta] = useState<FeriadosParaConsultar | null>(null);
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState<{ indice: number | null } | null>(null);
  const lista = painel.configuracoes.diasDosTribunais;

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const resposta = await authFetch("/api/operacoes-legais/vistagem/configuracoes/feriados");
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.error ?? "Não foi possível carregar os feriados.");
      setConsulta(corpo as FeriadosParaConsultar);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível carregar os feriados.");
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Fecha o modal quando o salvamento termina (o painel volta com a lista nova).
  useEffect(() => {
    setEditando(null);
  }, [lista]);

  return (
    <div className="space-y-4">
      <DeOndeVem />
      <DiasPorTribunal painel={painel} salvando={salvando} onSalvar={onSalvar} onEditar={(indice) => setEditando({ indice })} />
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      {consulta ? (
        <div className="grid gap-4">
          <FeriadosDaControladoria dados={consulta.controladoria} erro={consulta.controladoriaErro} />
          <FeriadosDoVios dados={consulta.vios} erro={consulta.viosErro} />
        </div>
      ) : !erro ? (
        <Painel>
          <Carregando rotulo="Carregando os feriados do SIOE e do VIOS" />
        </Painel>
      ) : null}
      {editando ? (
        <DialogoDoDia
          inicial={editando.indice === null ? null : lista[editando.indice] ?? null}
          tribunais={consulta?.tribunais ?? [...new Set(lista.flatMap((linha) => linha.tribunais))].filter((t) => t !== TODOS_OS_TRIBUNAIS).sort()}
          salvando={salvando}
          onFechar={() => setEditando(null)}
          onSalvar={(linha) =>
            onSalvar(
              normalizarDiasDosTribunais(
                editando.indice === null ? [...lista, linha] : lista.map((atual, posicao) => (posicao === editando.indice ? linha : atual))
              )
            )
          }
        />
      ) : null}
    </div>
  );
}
