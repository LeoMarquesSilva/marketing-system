"use client";

import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, UserRoundPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { problemaDoPedido, type Candidata, type ModoDoRobo, type PedidoDeRedistribuicao, type Redistribuicao } from "@/lib/gestao-prazos/redistribuicoes";
import { chaveNome } from "@/lib/vistagem/agendamento";
import { CiDoVios, CnjNoTribunal } from "../pauta/comum";
import { CampoData } from "../vistagem/campo-data";
import { AvatarPessoa } from "../vistagem/combobox-busca";
import { SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, Busca, Carregando, Vazio } from "../vistagem/ui";
import { diaMes, mensagemDeErro, prazosApi, semAcento } from "./comum";
import { Celula, LINHA, Pessoas, Tabela, quebravel, type Coluna } from "./tabela";

const COLUNAS: Coluna[] = [
  { rotulo: "CI", grupo: "vios", largura: "w-[4rem]" },
  { rotulo: "Etapa", grupo: "vios", largura: "w-[4.5rem]" },
  { rotulo: "Data", grupo: "vios", largura: "w-[3.5rem]" },
  { rotulo: "D-1", grupo: "vios", largura: "w-[3.5rem]" },
  { rotulo: "Tarefa", grupo: "vios", largura: "" },
  { rotulo: "Responsável", grupo: "vios", largura: "w-[10rem]" },
  { rotulo: "Novo responsável", grupo: "juridico", largura: "w-[12rem]" },
  { rotulo: "Nova data", grupo: "juridico", largura: "w-[9rem]" },
];

const COMO_CHEGA: Record<ModoDoRobo, string> = {
  manual: "O robô ainda não grava as trocas: troque também no VIOS. A linha vira OK sozinha quando a leitura do VIOS (2h e 12h) mostrar a troca, ou quando você marcar.",
  simular: "O robô está em simulação: abre a tarefa no VIOS, preenche e não grava.",
  gravar: "O robô troca no VIOS em seguida e a linha vira OK.",
};

/** Só para barrar o sábado e o domingo no calendário; feriado, o servidor recusa com o motivo. */
const naoEhFimDeSemana = (iso: string) => ![0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());

export function RedistribuirDialog({
  pessoas,
  fotos,
  hoje,
  robo,
  buscaInicial,
  aoFechar,
  aoGravar,
}: {
  pessoas: string[];
  fotos: Record<string, string>;
  hoje: string;
  robo: ModoDoRobo;
  /** CI da tarefa, quando a janela é aberta a partir de uma linha. */
  buscaInicial: string;
  aoFechar: () => void;
  aoGravar: (gravadas: Redistribuicao[]) => void;
}) {
  const [tarefas, setTarefas] = useState<Candidata[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const [quemSai, setQuemSai] = useState("");
  const [busca, setBusca] = useState(buscaInicial);
  const [pedidos, setPedidos] = useState<Record<string, PedidoDeRedistribuicao>>({});

  useEffect(() => {
    let vivo = true;
    prazosApi
      .get<Candidata[]>("/redistribuicoes/candidatas")
      .then((lidas) => (vivo ? setTarefas(lidas) : null))
      .catch((e) => (vivo ? setErro(mensagemDeErro(e)) : null));
    return () => {
      vivo = false;
    };
  }, []);

  const comPessoa = (nome: string, contagem?: number): OpcaoSeletor => ({
    valor: nome,
    rotulo: nome,
    icone: <AvatarPessoa nome={nome} foto={fotos[chaveNome(nome)]} className="size-5" />,
    contagem,
  });
  const contagem = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of tarefas ?? []) for (const nome of t.responsaveis) n.set(nome, (n.get(nome) ?? 0) + 1);
    return [...n].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [tarefas]);

  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  const escolhidas = Object.values(pedidos);
  // Sem pessoa nem busca, mostra o que já foi escolhido: a lista inteira passa de cem tarefas.
  const visiveis = (tarefas ?? []).filter((t) => {
    if (!quemSai && !termos.length) return Boolean(pedidos[t.ci]);
    if (quemSai && !t.responsaveis.includes(quemSai)) return false;
    const texto = semAcento([t.ci, t.cnj, t.cnj?.replace(/\D/g, ""), t.tarefa, t.carteira, ...t.responsaveis].filter(Boolean).join(" "));
    return termos.every((termo) => texto.includes(termo));
  });

  function mudar(t: Candidata, mudanca: Partial<PedidoDeRedistribuicao>) {
    setPedidos((atuais) => {
      const sai = quemSai && t.responsaveis.includes(quemSai) ? quemSai : t.responsaveis[0];
      const novo = { ...(atuais[t.ci] ?? { ci: t.ci, responsavel: sai, novoResponsavel: null, novaData: null }), ...mudanca };
      if (novo.novoResponsavel || novo.novaData) return { ...atuais, [t.ci]: novo };
      return Object.fromEntries(Object.entries(atuais).filter(([ci]) => ci !== t.ci));
    });
  }

  const problemas = new Map(
    (tarefas ?? []).flatMap((t) => {
      const problema = pedidos[t.ci] ? problemaDoPedido(pedidos[t.ci], t, { hoje, ehDiaUtil: naoEhFimDeSemana }) : null;
      return problema ? [[t.ci, problema] as const] : [];
    })
  );

  async function gravar() {
    setGravando(true);
    setErro(null);
    try {
      aoGravar(await prazosApi.post<Redistribuicao[]>("/redistribuicoes", { itens: escolhidas }));
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
      setGravando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(aberto) => (aberto || gravando ? null : aoFechar())}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-3 sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>Redistribuir prazos</DialogTitle>
          <DialogDescription>Escolha o novo responsável, a nova data ou os dois. Ao trocar quem envia, o Protocolar vai junto. {COMO_CHEGA[robo]}</DialogDescription>
        </DialogHeader>
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-72">
            <SeletorBusca
              rotulo="Quem sai"
              valor={quemSai}
              onChange={setQuemSai}
              opcoes={contagem.map(([nome, n]) => comPessoa(nome, n))}
              todos={{ rotulo: "Todas as pessoas", contagem: tarefas?.length }}
              rotuloVazio="Prazos de quem?"
              buscaPlaceholder="Buscar pessoa…"
            />
          </div>
          <Busca value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="CI, CNJ, tarefa, carteira…" aria-label="Buscar tarefa" />
        </div>

        <div className="@container min-h-40 flex-1 overflow-y-auto rounded-md border border-[#dce6e9]">
          {!tarefas ? (
            erro ? null : <Carregando rotulo="Lendo os prazos abertos" />
          ) : visiveis.length ? (
            <Tabela rotuladaPor="redistribuir-tabela" colunas={COLUNAS} className="@3xl:min-w-[64rem]">
              {visiveis.map((t) => {
                const pedido = pedidos[t.ci];
                const problema = problemas.get(t.ci);
                return (
                  <tr key={t.ci} className={`${LINHA} ${pedido ? "bg-[#e8f8f8]" : "bg-white"}`}>
                    <Celula rotulo="CI" className="order-2 @3xl:text-center">
                      <CiDoVios ci={t.ci} />
                    </Celula>
                    <Celula rotulo="Etapa" className="order-2 @3xl:text-center">
                      {t.tipo === "ENVIAR" ? "Enviar" : "Revisar"}
                    </Celula>
                    <Celula rotulo="Data" className="order-3 tabular-nums @3xl:text-center">
                      {diaMes(t.data)}
                    </Celula>
                    <Celula rotulo="D-1" className="order-3 @3xl:text-center">
                      <span className="font-semibold tabular-nums text-red-700">{diaMes(t.protocolarEm)}</span>
                    </Celula>
                    <Celula rotulo="Tarefa" className="order-1 col-span-full">
                      <span className="block font-medium leading-4 text-foreground [overflow-wrap:anywhere]">{t.tarefa ? quebravel(t.tarefa) : "Tarefa sem nome"}</span>
                      <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {t.carteira}
                        {t.cnj ? <CnjNoTribunal cnj={t.cnj} className="text-xs" /> : null}
                      </span>
                    </Celula>
                    <Celula rotulo="Responsável" className="order-4 col-span-full">
                      <Pessoas nomes={t.responsaveis} fotos={fotos} />
                    </Celula>
                    <Celula rotulo="Novo responsável" className="order-5 col-span-full @xl:col-span-1">
                      <SeletorBusca
                        rotulo={`Novo responsável da CI ${t.ci}`}
                        valor={pedido?.novoResponsavel ?? ""}
                        onChange={(v) => mudar(t, { novoResponsavel: v || null })}
                        opcoes={pessoas.filter((nome) => !t.responsaveis.some((r) => chaveNome(r) === chaveNome(nome))).map((nome) => comPessoa(nome))}
                        todos={{ rotulo: "Não muda" }}
                        rotuloVazio={<span className="truncate text-muted-foreground">Escolha…</span>}
                        buscaPlaceholder="Buscar pessoa…"
                        className="h-7 gap-1 px-1.5 text-xs shadow-none"
                      />
                    </Celula>
                    <Celula rotulo="Nova data" className="order-5 col-span-full @xl:col-span-1">
                      <CampoData
                        compacto
                        permitirVazio
                        rotulo={`Nova data da CI ${t.ci}`}
                        valor={pedido?.novaData ?? ""}
                        onChange={(v) => mudar(t, { novaData: v || null })}
                        min={hoje}
                        ehDiaUtil={naoEhFimDeSemana}
                        bloquearNaoUtil
                      />
                      {problema ? <p className="mt-1 text-xs leading-4 text-red-700">{problema}</p> : null}
                    </Celula>
                  </tr>
                );
              })}
            </Tabela>
          ) : (
            <Vazio icone={UserRoundPen} titulo={quemSai || termos.length ? "Nenhum prazo aberto com esta busca." : "Escolha de quem são os prazos ou busque a tarefa."}>
              {quemSai || termos.length ? "A lista traz o Enviar e o Revisar ainda abertos na última leitura do VIOS." : null}
            </Vazio>
          )}
        </div>
        <span id="redistribuir-tabela" className="sr-only">
          Prazos para redistribuir
        </span>

        <DialogFooter className="items-center">
          <span className="mr-auto text-sm text-muted-foreground">{escolhidas.length ? `${escolhidas.length} ${escolhidas.length === 1 ? "tarefa escolhida" : "tarefas escolhidas"}` : "Nenhuma tarefa escolhida"}</span>
          <Button variant="ghost" onClick={aoFechar} disabled={gravando}>
            Cancelar
          </Button>
          <Button onClick={() => void gravar()} disabled={gravando || !escolhidas.length || problemas.size > 0}>
            {gravando ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            Redistribuir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
