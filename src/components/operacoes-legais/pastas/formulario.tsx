"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { LoaderCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { observacaoComModelo } from "@/lib/pastas/regras";
import { DESCRICAO_TIPO, ROTULO_TIPO, TIPOS, type DadosDaSolicitacao, type ListasDoFormulario, type TipoSolicitacao } from "@/lib/pastas/tipos";
import { cn } from "@/lib/utils";
import { ComboboxBusca, type OpcaoBusca } from "../vistagem/combobox-busca";
import { Seletor } from "../vistagem/seletor";
import { Aviso, campoClasse } from "../vistagem/ui";
import { ErroDaApi, mensagemDeErro, pastasApi } from "./comum";

export type ModoDoFormulario = "novo" | "editar" | "corrigir";

const VAZIO: DadosDaSolicitacao = {
  tipo: "abertura_agendamentos",
  processo: "",
  departamento: null,
  area: null,
  tipoAcao: null,
  cliente: null,
  demandaRisco: false,
  descricao: "",
  observacao: "",
  enviar: { responsavel: null, data: null },
  revisar: { responsavel: null, data: null },
  protocolo: { responsavel: null, data: null },
};

const TITULO: Record<ModoDoFormulario, string> = {
  novo: "Novo pedido de abertura de pasta",
  editar: "Editar o pedido",
  corrigir: "Corrigir e reenviar ao cadastro",
};

function opcoes(lista: string[]): OpcaoBusca[] {
  return lista.map((nome) => ({ id: nome, nome }));
}

function Rotulo({ texto, obrigatorio = false, erro, children, className }: { texto: string; obrigatorio?: boolean; erro?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <span className="block text-xs font-medium text-muted-foreground">
        {texto}
        {obrigatorio ? <span className="text-red-600"> *</span> : null}
      </span>
      {children}
      {erro ? <span className="block text-xs text-red-700">{erro}</span> : null}
    </div>
  );
}

/**
 * O formulário do Power Apps ("Abertura / Encerramento Pasta"), com as opções da própria lista da Central. Serve para o
 * pedido novo, para editar antes de alguém assumir e para corrigir o que o cadastro devolveu.
 */
export function FormularioPedido({
  aberto,
  modo,
  id,
  inicial,
  devolucao,
  listas,
  aoFechar,
  aoSalvar,
}: {
  aberto: boolean;
  modo: ModoDoFormulario;
  /** Pedido que está sendo editado ou corrigido. */
  id?: string;
  inicial?: DadosDaSolicitacao | null;
  /** O que o cadastro pediu para corrigir (na correção). */
  devolucao?: string | null;
  listas: ListasDoFormulario | null;
  aoFechar: () => void;
  aoSalvar: (id: string) => void;
}) {
  const [dados, setDados] = useState<DadosDaSolicitacao>(inicial ?? VAZIO);
  const [resposta, setResposta] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setDados(inicial ?? VAZIO);
    setResposta("");
    setErros({});
    setErro(null);
  }, [aberto, inicial]);

  const tiposDeAcao = useMemo(() => opcoes(listas?.tiposDeAcao ?? []), [listas]);
  const clientes = useMemo(() => opcoes(listas?.clientes ?? []), [listas]);
  const pessoas = useMemo(() => opcoes(listas?.pessoas ?? []), [listas]);

  /** Tira o erro dos campos que a pessoa acabou de mexer. */
  function limparErros(...campos: string[]) {
    setErros((atual) => {
      const copia = { ...atual };
      for (const campo of campos) delete copia[campo];
      return copia;
    });
  }

  function mudar<K extends keyof DadosDaSolicitacao>(campo: K, valor: DadosDaSolicitacao[K]) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
    limparErros(campo);
  }

  function mudarEtapa(campo: "enviar" | "revisar" | "protocolo", parte: "responsavel" | "data", valor: string) {
    setDados((atual) => ({ ...atual, [campo]: { ...atual[campo], [parte]: valor || null } }));
    if (campo === "enviar") limparErros("enviar", "enviarData");
  }

  function escolherTipoDeAcao(tipoAcao: string) {
    setDados((atual) => ({ ...atual, tipoAcao: tipoAcao || null, observacao: observacaoComModelo(atual.observacao, tipoAcao || null) }));
    limparErros("tipoAcao");
  }

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      if (modo === "novo") {
        const criado = await pastasApi.post<{ id: string }>("", dados);
        aoSalvar(criado.id);
      } else {
        await pastasApi.patch(`/${id}`, { acao: modo, dados, resposta: resposta.trim() || undefined });
        aoSalvar(id!);
      }
    } catch (e) {
      setErro(mensagemDeErro(e));
      if (e instanceof ErroDaApi) setErros(e.erros);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => (!v && !salvando ? aoFechar() : null)}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-[#e6eef0] px-5 py-4 text-left">
          <DialogTitle>{TITULO[modo]}</DialogTitle>
          <DialogDescription>
            {modo === "corrigir"
              ? "Ajuste o que o cadastro apontou e reenvie: o pedido volta para a fila."
              : "O cadastro de Operações Legais abre a pasta no VIOS e agenda o fluxo. Os campos com * são obrigatórios."}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {devolucao ? <Aviso tom="alerta" titulo="O que o cadastro pediu para corrigir">{devolucao}</Aviso> : null}
          {listas && !listas.daCentral ? (
            <Aviso tom="alerta">Não deu para ler as opções da Central do SharePoint agora: tipo de ação e cliente aceitam o texto digitado.</Aviso>
          ) : null}

          <Rotulo texto="Tipo de solicitação" obrigatorio erro={erros.tipo}>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Tipo de solicitação">
              {TIPOS.map((tipo) => (
                <button
                  key={tipo}
                  type="button"
                  role="radio"
                  aria-checked={dados.tipo === tipo}
                  onClick={() => mudar("tipo", tipo as TipoSolicitacao)}
                  className={cn(
                    "rounded-md border px-3 py-2 text-left transition-colors",
                    dados.tipo === tipo ? "border-[#347796] bg-[#e8f8f8] ring-1 ring-[#347796]" : "border-[#dce9eb] bg-white hover:bg-[#f6fafb]"
                  )}
                >
                  <span className="block text-sm font-semibold text-[#10293a]">{ROTULO_TIPO[tipo]}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{DESCRICAO_TIPO[tipo]}</span>
                </button>
              ))}
            </div>
          </Rotulo>

          <div className="grid gap-4 sm:grid-cols-2">
            <Rotulo texto="Processo" obrigatorio erro={erros.processo}>
              <Input
                value={dados.processo}
                onChange={(e) => mudar("processo", e.target.value)}
                placeholder="Número do processo, CI ou nome do serviço"
                aria-invalid={Boolean(erros.processo) || undefined}
                maxLength={255}
              />
            </Rotulo>
            <Rotulo texto="Cliente" obrigatorio erro={erros.cliente}>
              <ComboboxBusca
                opcoes={clientes}
                valor={dados.cliente ?? ""}
                onChange={(nome) => mudar("cliente", nome || null)}
                placeholder="Buscar o cliente"
                rotulo="Cliente"
                permitirOutro
                invalido={Boolean(erros.cliente)}
              />
            </Rotulo>
            <Rotulo texto="Departamento" obrigatorio erro={erros.departamento}>
              <Seletor
                rotulo="Departamento"
                valor={dados.departamento ?? ""}
                onChange={(valor) => mudar("departamento", valor || null)}
                placeholder="Escolha o departamento"
                opcoes={(listas?.departamentos ?? []).map((valor) => ({ valor, rotulo: valor }))}
                invalido={Boolean(erros.departamento)}
              />
            </Rotulo>
            <Rotulo texto="Área / equipe" obrigatorio erro={erros.area}>
              <Seletor
                rotulo="Área / equipe"
                valor={dados.area ?? ""}
                onChange={(valor) => mudar("area", valor || null)}
                placeholder="Escolha a área"
                opcoes={(listas?.areas ?? []).map((valor) => ({ valor, rotulo: valor }))}
                invalido={Boolean(erros.area)}
              />
            </Rotulo>
            <Rotulo texto="Tipo de ação" obrigatorio erro={erros.tipoAcao}>
              <ComboboxBusca
                opcoes={tiposDeAcao}
                valor={dados.tipoAcao ?? ""}
                onChange={escolherTipoDeAcao}
                placeholder="Buscar o tipo de ação"
                rotulo="Tipo de ação"
                permitirOutro={!tiposDeAcao.length}
                invalido={Boolean(erros.tipoAcao)}
              />
            </Rotulo>
            <Rotulo texto="Demanda de risco">
              <label className="flex h-10 items-center gap-2 rounded-md border border-input px-3 text-sm">
                <input type="checkbox" className="size-4 accent-[#347796]" checked={dados.demandaRisco} onChange={(e) => mudar("demandaRisco", e.target.checked)} />
                Marcar a pasta como demanda de risco
              </label>
            </Rotulo>
          </div>

          <Rotulo texto="Descrição do prazo" obrigatorio erro={erros.descricao}>
            <Input
              value={dados.descricao}
              onChange={(e) => mudar("descricao", e.target.value)}
              placeholder="Ex.: Fluxo de defesa com base na data da audiência UNA"
              aria-invalid={Boolean(erros.descricao) || undefined}
              maxLength={255}
            />
          </Rotulo>

          <div className="space-y-3 rounded-md border border-[#dce9eb] p-3">
            <p className="text-xs font-semibold uppercase text-[#285f7a]">Responsáveis e datas</p>
            {(
              [
                ["enviar", "Enviar / resp. principal", true],
                ["revisar", "Revisar / resp. secundário", false],
                ["protocolo", "Protocolo", false],
              ] as const
            ).map(([campo, rotulo, obrigatorio]) => (
              <div key={campo} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
                <Rotulo texto={rotulo} obrigatorio={obrigatorio} erro={campo === "enviar" ? erros.enviar : undefined}>
                  <ComboboxBusca
                    opcoes={pessoas}
                    valor={dados[campo].responsavel ?? ""}
                    onChange={(nome) => mudarEtapa(campo, "responsavel", nome)}
                    placeholder="Buscar a pessoa"
                    rotulo={rotulo}
                    pessoas
                    permitirVazio={!obrigatorio}
                    invalido={campo === "enviar" && Boolean(erros.enviar)}
                  />
                </Rotulo>
                <Rotulo texto="Data" obrigatorio={obrigatorio} erro={campo === "enviar" ? erros.enviarData : undefined}>
                  <input
                    type="date"
                    className={campoClasse}
                    value={dados[campo].data ?? ""}
                    onChange={(e) => mudarEtapa(campo, "data", e.target.value)}
                    aria-label={`Data: ${rotulo}`}
                    aria-invalid={(campo === "enviar" && Boolean(erros.enviarData)) || undefined}
                  />
                </Rotulo>
              </div>
            ))}
          </div>

          <Rotulo texto="Publicação / observação / fluxo de agendamento" obrigatorio erro={erros.observacao}>
            <Textarea
              value={dados.observacao}
              onChange={(e) => mudar("observacao", e.target.value)}
              rows={8}
              placeholder="Cole a publicação, descreva o fluxo de agendamento (tarefas, datas e responsáveis) ou os dados do serviço."
              aria-invalid={Boolean(erros.observacao) || undefined}
            />
          </Rotulo>

          {modo === "corrigir" ? (
            <Rotulo texto="Recado para o cadastro (opcional)">
              <Textarea value={resposta} onChange={(e) => setResposta(e.target.value)} rows={2} placeholder="Ex.: incluí a parte contrária na observação" />
            </Rotulo>
          ) : null}
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        </div>
        <DialogFooter className="border-t border-[#e6eef0] px-5 py-3">
          <Button variant="outline" onClick={aoFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando || !listas}>
            {salvando ? <LoaderCircle className="animate-spin" /> : <Send />}
            {modo === "novo" ? "Enviar pedido" : modo === "corrigir" ? "Reenviar ao cadastro" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
