"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, FolderCheck, FolderPlus, LoaderCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cnjDoPedido } from "@/lib/pastas/pedido";
import type { ListasDoPedido, Solicitacao } from "@/lib/pastas/tipos";
import { cn } from "@/lib/utils";
import { lerCnj } from "@/lib/vistagem/capa-abertura";
import type { VistagemDetalhe } from "@/lib/vistagem/types";
import { ComboboxBusca } from "../vistagem/combobox-busca";
import { EditorVistagem, type EditorDoPedido } from "../vistagem/juridico-client";
import { IconeArea } from "../vistagem/marcas";
import { Seletor } from "../vistagem/seletor";
import { Aviso, Carregando, Painel, PainelTopo, campoClasse } from "../vistagem/ui";
import { AcessoPastas, ErroDaApi, mensagemDeErro, pastasApi } from "./comum";

const SOLICITACOES = "/operacoes-legais/pastas/solicitacoes";

interface Campos {
  processo: string;
  escritorio: string;
  cliente: string;
  tipoAcao: string;
  demandaRisco: boolean;
  dataReferencia: string;
  observacao: string;
}

const VAZIO: Campos = { processo: "", escritorio: "", cliente: "", tipoAcao: "", demandaRisco: false, dataReferencia: "", observacao: "" };

type PastaExistente = { ci: string; cliente: string | null; grupo: string | null; area: string | null; situacao: string | null; advogado: string | null } | null;

function Rotulo({ texto, obrigatorio = false, erro, dica, children, className }: { texto: string; obrigatorio?: boolean; erro?: string; dica?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <span className="block text-xs font-medium text-muted-foreground">
        {texto}
        {obrigatorio ? <span className="text-red-600"> *</span> : null}
      </span>
      {children}
      {erro ? <span className="block text-xs text-red-700">{erro}</span> : dica ? <span className="block text-xs text-muted-foreground">{dica}</span> : null}
    </div>
  );
}

export function NovoPedidoClient() {
  return (
    <AcessoPastas>
      <NovoPedido />
    </AcessoPastas>
  );
}

/**
 * O pedido de abertura de pasta no lugar do formulário do Power Apps (01/12/2026): o processo pelo CNJ, a área, o
 * cliente e a ação no topo e, embaixo, as tarefas no mesmo editor da Vistagem. Ao enviar, o pedido vai sozinho ao robô
 * (abre a pasta e lança as tarefas); o que o robô não conseguir fica nas Pendências da controladoria. `?pedido=<id>&acao=editar|corrigir`
 * reabre um pedido para mudar.
 */
function NovoPedido() {
  const router = useRouter();
  const busca = useSearchParams();
  const pedidoId = busca.get("pedido");
  const acao = busca.get("acao") === "corrigir" ? "corrigir" : busca.get("acao") === "editar" ? "editar" : null;
  const [campos, setCampos] = useState<Campos>(VAZIO);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [listas, setListas] = useState<ListasDoPedido | null>(null);
  const [original, setOriginal] = useState<Solicitacao | null>(null);
  const [carregandoPedido, setCarregandoPedido] = useState(Boolean(pedidoId));
  const [erro, setErro] = useState<string | null>(null);
  const [soAbrir, setSoAbrir] = useState(false);
  const [pasta, setPasta] = useState<PastaExistente>(null);
  const [resposta, setResposta] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    pastasApi
      .get<ListasDoPedido>("/pedido-listas")
      .then(setListas)
      .catch(() => setListas({ escritorios: [], clientes: [], acoes: [] }));
  }, []);

  // Editar ou corrigir: os dados que o pedido já tem (as tarefas vêm com o editor).
  useEffect(() => {
    if (!pedidoId) return;
    pastasApi
      .get<{ solicitacao: Solicitacao }>(`/${pedidoId}`)
      .then(({ solicitacao }) => {
        setOriginal(solicitacao);
        setCampos({
          processo: solicitacao.processo,
          escritorio: solicitacao.escritorio ?? "",
          cliente: solicitacao.cliente ?? "",
          tipoAcao: solicitacao.tipoAcao ?? "",
          demandaRisco: solicitacao.demandaRisco,
          dataReferencia: solicitacao.dataReferencia ?? "",
          observacao: solicitacao.observacao,
        });
        setSoAbrir(!solicitacao.tarefas?.length);
      })
      .catch((e) => setErro(mensagemDeErro(e)))
      .finally(() => setCarregandoPedido(false));
  }, [pedidoId]);

  const cnj = lerCnj(campos.processo);
  const pronto = Boolean(cnj && campos.escritorio);
  // O editor recarrega quando muda o que define a lista de tarefas e o calendário: área, processo e data de referência.
  // A própria consulta é a chave (a área "Cível | Insolvência" tem barra: não dá para juntar os campos com "|").
  const chaveDoEditor = pronto
    ? new URLSearchParams({
        escritorio: campos.escritorio,
        processo: cnj?.digitos ?? "",
        ...(campos.dataReferencia ? { data: campos.dataReferencia } : {}),
        ...(pedidoId ? { pedido: pedidoId } : {}),
      }).toString()
    : "";

  const carregar = useCallback(async (): Promise<VistagemDetalhe> => {
    const resposta = await pastasApi.get<{ detalhe: VistagemDetalhe; pasta: PastaExistente }>(`/editor?${chaveDoEditor}`);
    setPasta(resposta.pasta);
    return resposta.detalhe;
  }, [chaveDoEditor]);

  const dadosDoPedido = useCallback(
    () => ({
      processo: campos.processo,
      escritorio: campos.escritorio,
      cliente: campos.cliente || null,
      tipoAcao: campos.tipoAcao || null,
      demandaRisco: campos.demandaRisco,
      dataReferencia: campos.dataReferencia || null,
      observacao: campos.observacao,
    }),
    [campos]
  );

  const gravar = useCallback(
    async (agendamentos: unknown[]) => {
      setErros({});
      setErro(null);
      try {
        let id = pedidoId;
        if (pedidoId && acao) await pastasApi.patch(`/${pedidoId}`, { acao, dados: dadosDoPedido(), agendamentos, resposta: resposta.trim() || undefined });
        else id = (await pastasApi.post<{ id: string }>("", { dados: dadosDoPedido(), agendamentos })).id;
        router.push(`${SOLICITACOES}?aberto=${id}`);
      } catch (e) {
        if (e instanceof ErroDaApi && Object.keys(e.erros).length) {
          setErros(e.erros);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        throw e;
      }
    },
    [acao, dadosDoPedido, pedidoId, resposta, router]
  );

  const editor = useMemo<EditorDoPedido>(
    () => ({
      carregar,
      enviar: (corpo) => gravar(corpo.agendamentos),
      rotuloDoEnvio: acao === "corrigir" ? "Reenviar pedido" : acao === "editar" ? "Salvar pedido" : "Enviar pedido",
      destino: "vão com o pedido para o robô abrir a pasta e lançar no VIOS",
    }),
    [acao, carregar, gravar]
  );

  async function enviarSemTarefas() {
    setEnviando(true);
    try {
      await gravar([]);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  function mudar<K extends keyof Campos>(campo: K, valor: Campos[K]) {
    setCampos((atual) => ({ ...atual, [campo]: valor }));
    setErros((atual) => {
      const copia = { ...atual };
      delete copia[campo];
      return copia;
    });
  }

  const opcoesDeCliente = useMemo(() => (listas?.clientes ?? []).map((cliente) => ({ id: cliente.nome, nome: cliente.nome, detalhe: cliente.grupo })), [listas]);
  const opcoesDeAcao = useMemo(() => (listas?.acoes ?? []).map((nome) => ({ id: nome, nome })), [listas]);
  const titulo = acao === "corrigir" ? "Corrigir o pedido" : acao === "editar" ? "Editar o pedido" : "Solicitar cadastro: abertura de pasta";

  const topo = (
    <Painel>
      <PainelTopo
        titulo={
          <span className="flex items-center gap-2">
            <FolderPlus className="size-4 text-[#3e84a8]" aria-hidden />
            {titulo}
          </span>
        }
        descricao="O pedido vai sozinho ao robô: ele abre a pasta no VIOS com os dados do tribunal, cria a ATUALIZAÇÃO DE CADASTRO e lança as tarefas. Se faltar algo da capa, a controladoria completa."
      >
        <Button asChild variant="ghost" size="sm">
          <Link href={SOLICITACOES}>
            <ArrowLeft />
            Voltar
          </Link>
        </Button>
      </PainelTopo>
      <div className="space-y-4 px-4 py-4">
        {acao === "corrigir" && original ? (
          <Aviso tom="alerta" titulo="O que a controladoria pediu para corrigir">
            {[original.inconsistencia, original.inconsistenciaMotivo].filter(Boolean).join(": ") || "Sem o motivo."}
          </Aviso>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Rotulo texto="Processo (CNJ)" obrigatorio erro={erros.processo} dica={cnj ? `${cnj.tribunal ?? "Tribunal"} · ${cnj.grau === "SEGUNDO GRAU" ? "2º grau" : "1º grau"}` : undefined}>
            <Input
              value={campos.processo}
              onChange={(e) => mudar("processo", e.target.value)}
              onBlur={() => (cnj ? mudar("processo", cnjDoPedido(campos.processo) ?? campos.processo) : null)}
              placeholder="0000000-00.0000.0.00.0000"
              className="font-mono"
              aria-invalid={Boolean(erros.processo) || undefined}
            />
          </Rotulo>
          <Rotulo texto="Área" obrigatorio erro={erros.escritorio}>
            <Seletor
              rotulo="Área"
              valor={campos.escritorio}
              onChange={(valor) => mudar("escritorio", valor)}
              placeholder="Escolha a área"
              invalido={Boolean(erros.escritorio)}
              opcoes={(listas?.escritorios ?? []).map((area) => ({ valor: area, rotulo: area, icone: <IconeArea area={area} /> }))}
            />
          </Rotulo>
          <Rotulo texto="Cliente" obrigatorio erro={erros.cliente}>
            <ComboboxBusca
              opcoes={opcoesDeCliente}
              valor={campos.cliente}
              onChange={(nome) => mudar("cliente", nome)}
              placeholder={listas ? "Buscar o cliente" : "Carregando os clientes…"}
              rotulo="Cliente"
              permitirOutro
              invalido={Boolean(erros.cliente)}
            />
          </Rotulo>
          <Rotulo texto="Ação" obrigatorio erro={erros.tipoAcao}>
            <ComboboxBusca
              opcoes={opcoesDeAcao}
              valor={campos.tipoAcao}
              onChange={(nome) => mudar("tipoAcao", nome)}
              placeholder={listas ? "Buscar a ação (como o VIOS escreve)" : "Carregando as ações…"}
              rotulo="Ação"
              permitirOutro
              invalido={Boolean(erros.tipoAcao)}
            />
          </Rotulo>
          <Rotulo texto="Data da intimação ou publicação" erro={erros.dataReferencia} dica="Opcional: os atalhos de dias do prazo contam a partir dela.">
            <input type="date" className={campoClasse} value={campos.dataReferencia} onChange={(e) => mudar("dataReferencia", e.target.value)} aria-label="Data da intimação ou publicação" />
          </Rotulo>
          <Rotulo texto="Demanda de risco">
            <label className="flex h-10 items-center gap-2 rounded-md border border-input px-3 text-sm">
              <input type="checkbox" className="size-4 accent-[#347796]" checked={campos.demandaRisco} onChange={(e) => mudar("demandaRisco", e.target.checked)} />
              Marcar a pasta como demanda de risco
            </label>
          </Rotulo>
        </div>
        <Rotulo texto="Observação para a controladoria" erro={erros.observacao}>
          <Textarea value={campos.observacao} onChange={(e) => mudar("observacao", e.target.value)} rows={3} placeholder="Algo que a controladoria precisa saber (partes, vínculo com outra pasta, protocolo…)" />
        </Rotulo>
        {acao === "corrigir" ? (
          <Rotulo texto="Recado para a controladoria (opcional)">
            <Input value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="Ex.: incluí a parte contrária" />
          </Rotulo>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[#347796]" checked={soAbrir} onChange={(e) => setSoAbrir(e.target.checked)} />
          Só abrir a pasta, sem tarefas
        </label>
        {pasta ? (
          <Aviso tom="info" titulo={`Este processo já tem pasta no VIOS: CI ${pasta.ci}`}>
            {[pasta.cliente, pasta.area, pasta.situacao].filter(Boolean).join(" · ")}. O robô não abre outra: só lança as tarefas nela.
          </Aviso>
        ) : null}
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        {!pronto ? <Aviso tom="info">Informe o processo (CNJ) e a área para escolher as tarefas.</Aviso> : null}
      </div>
      {soAbrir ? (
        <div className="flex justify-end border-t border-[#e6eef0] px-4 py-3">
          <Button onClick={() => void enviarSemTarefas()} disabled={enviando || !pronto}>
            {enviando ? <LoaderCircle className="animate-spin" /> : acao ? <Send /> : <FolderCheck />}
            {acao === "corrigir" ? "Reenviar pedido" : acao === "editar" ? "Salvar pedido" : "Pedir a abertura da pasta"}
          </Button>
        </div>
      ) : null}
    </Painel>
  );

  if (carregandoPedido) return <Carregando rotulo="Carregando o pedido" />;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {pronto && !soAbrir ? (
        <EditorVistagem
          key={chaveDoEditor}
          id={pedidoId ?? "novo"}
          navegacao={null}
          onAbrir={() => undefined}
          onConcluida={() => undefined}
          onTransferida={() => undefined}
          onVoltar={() => router.push(SOLICITACOES)}
          antesDasTarefas={topo}
          pedido={editor}
        />
      ) : (
        topo
      )}
    </div>
  );
}
