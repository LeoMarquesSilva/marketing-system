"use client";

import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  Maximize2,
  Check,
  CircleDashed,
  CloudUpload,
  Globe,
  History,
  LoaderCircle,
  Mail,
  MapPin,
  PencilLine,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  TriangleAlert,
  UserRoundSearch,
  Users,
  Landmark,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AutosDoProcesso } from "@/lib/processos/autos-types";
import { GRUPOS_CAMPO, camposDoGrupo, estaPreenchido, formatarValor, rotuloDoCampo, type CampoProcesso, type GrupoCampo } from "@/lib/processos/campos";
import { POLOS, rotuloDoPapel, type Contato, type EnvioVios, type Parte, type ProcessoDetalhe } from "@/lib/processos/types";
import { cn } from "@/lib/utils";
import { DialogoAcao } from "../vistagem/dialogo-acao";
import { BOTAO_FAIXA, FaixaDoProcesso } from "../vistagem/faixa-processo";
import { Celula } from "../vistagem/ficha-pasta";
import { Aviso, Carregando, Painel, PainelTopo, Selo, Vazio, type TomSelo } from "../vistagem/ui";
import { AcessoProcessos } from "./acesso-processos";
import { CabecalhoDoProcesso } from "./cabecalho-processo";
import { PainelAcordos } from "./acordos-painel";
import { PainelAutos } from "./autos-painel";
import { EditarCampos, RotuloComAjuda } from "./editar-campos";
import { EditarParte } from "./editar-parte";
import { BarraPreenchimento } from "./preenchimento-ui";
import { formatarDataHora, mensagemDeErro, processosApi } from "./processos-api";
import { ValorAtualizado, identificacaoDoProcesso } from "./memoria-calculo";
import { ValorAtualizadoTrabalhista } from "./memoria-trabalhista";
import { PainelRecCredito } from "./rec-credito-painel";
import { AcordoNaFicha } from "./acordo-na-ficha";
import { PainelTrabalhista } from "./trabalhista-painel";
import { ehTrabalhista } from "@/lib/processos/trabalhista";
import { perfilDaArea, ROTULO_DO_PERFIL, type PerfilArea } from "@/lib/processos/areas";
import { PainelSugestoes } from "./sugestoes-painel";
import { PainelVinculos } from "./vinculos-painel";
import { PainelPrazos } from "./prazos-painel";
import { VisualizadorAutos } from "./visualizador-autos";

const ENVIO_ABERTO = new Set(["pendente", "enviado", "erro"]);

const SELO_ENVIO: Record<EnvioVios["status"], { tom: TomSelo; rotulo: string }> = {
  pendente: { tom: "alerta", rotulo: "Na fila" },
  enviado: { tom: "marca", rotulo: "Enviado ao robô" },
  confirmado: { tom: "sucesso", rotulo: "Confirmado no VIOS" },
  erro: { tom: "perigo", rotulo: "Erro" },
  cancelado: { tom: "neutro", rotulo: "Cancelado" },
};

const ORIGEM: Record<string, string> = { manual: "na tela", vios: "sincronização do VIOS", ia: "sugestão da IA", datajud: "sugestão do DataJud", cnj: "sugestão pelo número CNJ" };
/** Selo no histórico para o que veio de sugestão aprovada. */
const SELO_ORIGEM: Record<string, string> = { ia: "IA", datajud: "DataJud", cnj: "CNJ" };
const CAMPO_DO_HISTORICO: Record<string, string> = { partes: "Partes", saneamento: "Saneamento", autos: "Autos", trabalhista: "Trabalhista", negociacao: "Negociação de acordo" };

const ICONE_CONTATO = { celular: Phone, telefone: Phone, email: Mail, site: Globe } as const;

/** Grupos de campos que a ficha mostra para cada área do contencioso: as decisões e os campos da área. */
const GRUPOS_DA_AREA: Partial<Record<PerfilArea, GrupoCampo[]>> = {
  civel: ["decisoes_contencioso"],
  contencioso: ["decisoes_contencioso"],
  tributario: ["tributario", "decisoes_contencioso"],
  insolvencia: ["insolvencia", "decisoes_contencioso"],
  contratos: ["contratos", "decisoes_contencioso"],
};

export function FichaClient({ id, de = null }: { id: string; de?: string | null }) {
  return (
    <AcessoProcessos>
      <Ficha id={id} de={de} />
    </AcessoProcessos>
  );
}

/**
 * A ficha num painel por cima de outra tela (a entrada de clientes): fecha e volta para onde estava, sem perder a
 * lista. A página inteira abre em outra aba. Quem a usa já passou pelo controle de acesso de Processos.
 */
export function FichaNoPainel({ id, de, onFechar }: { id: string; de: keyof typeof ORIGENS; onFechar: () => void }) {
  return <Ficha id={id} de={de} onFechar={onFechar} />;
}

function ValorDoCampo({ item, processo }: { item: CampoProcesso; processo: ProcessoDetalhe }) {
  const valor = processo.valores[item.chave];
  // Valor da ação atualizado: o cálculo do TJSP desde a distribuição; o número do VIOS fica embaixo, para comparar.
  // Trabalhista: a regra da Justiça do Trabalho (ADC 58/59 e Lei 14.905/2024); clicar abre a memória.
  if (item.chave === "valor_acao_atualizado" && processo.atualizacaoTrabalhista?.valorDaCausa) {
    const vios = estaPreenchido(valor) ? formatarValor(item, valor) : null;
    return (
      <>
        <ValorAtualizadoTrabalhista memoria={processo.atualizacaoTrabalhista} conta="valorDaCausa" className="text-sm font-medium text-foreground" />
        <p className="text-xs text-muted-foreground">
          Regra da Justiça do Trabalho
          {vios ? <> · no VIOS: <span className="tabular-nums">{vios}</span></> : null}
        </p>
      </>
    );
  }
  if (item.chave === "valor_acao_atualizado" && processo.valorAcaoTjsp) {
    const vios = estaPreenchido(valor) ? formatarValor(item, valor) : null;
    return (
      <>
        <ValorAtualizado memoria={processo.valorAcaoTjsp} processo={identificacaoDoProcesso(processo)} vios={vios} className="text-sm font-medium text-foreground" />
        <p className="text-xs text-muted-foreground">
          Cálculo do TJSP, com guias e levantamentos
          {vios ? <> · no VIOS: <span className="tabular-nums">{vios}</span></> : null}
        </p>
      </>
    );
  }
  if (!estaPreenchido(valor)) return <p className="text-sm text-muted-foreground">—</p>;
  if (item.tipo === "lista" && Array.isArray(valor)) {
    return (
      <div className="flex flex-wrap gap-1">
        {valor.map((etiqueta) => (
          <Selo key={etiqueta} tom={/risco|cr[ií]tico/i.test(etiqueta) ? "perigo" : "neutro"}>
            {etiqueta}
          </Selo>
        ))}
      </div>
    );
  }
  const texto = formatarValor(item, valor);
  if (item.tipo === "texto_longo") return <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-6 text-foreground">{texto}</p>;
  if (/^https?:\/\//.test(texto)) {
    return (
      <a href={texto} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-medium text-[#347796] underline decoration-[#347796]/40 underline-offset-4 hover:text-[#285f7a]">
        Abrir o documento
      </a>
    );
  }
  return <p className={cn("break-words text-sm font-medium text-foreground", (item.tipo === "valor" || item.tipo === "data") && "tabular-nums")}>{texto}</p>;
}

function GrupoDeCampos({ grupo, titulo, processo, onEditar }: { grupo: GrupoCampo; titulo: string; processo: ProcessoDetalhe; onEditar: () => void }) {
  const id = useId();
  const campos = camposDoGrupo(grupo);
  const pendentes = new Set(processo.envios.filter((envio) => ENVIO_ABERTO.has(envio.status)).map((envio) => envio.campo));
  return (
    <Painel aria-labelledby={id}>
      <PainelTopo titulo={titulo} id={id}>
        <Button size="sm" variant="outline" onClick={onEditar}>
          <PencilLine /> Editar
        </Button>
      </PainelTopo>
      <div className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
        {campos.map((item) => (
          <Celula key={item.chave} rotulo={<RotuloComAjuda item={item} />} className={item.tipo === "texto_longo" ? "sm:col-span-2 xl:col-span-3" : undefined}>
            <ValorDoCampo item={item} processo={processo} />
            {pendentes.has(item.chave) ? (
              <Selo tom="alerta" icone={CloudUpload} className="mt-1">
                A gravar no VIOS
              </Selo>
            ) : null}
          </Celula>
        ))}
      </div>
    </Painel>
  );
}

function LinhaDeContato({ contato }: { contato: Contato }) {
  const Icone = ICONE_CONTATO[contato.tipo];
  return (
    <li className="flex items-center gap-1.5 text-sm text-foreground">
      <Icone className="size-3.5 shrink-0 text-[#3e84a8]" aria-hidden />
      <span className="break-all">{contato.valor}</span>
      {contato.whatsapp ? <Selo tom="sucesso">WhatsApp</Selo> : null}
    </li>
  );
}

function CartaoDaParte({ parte, partes, onEditar, onExcluir }: { parte: Parte; partes: Parte[]; onEditar: () => void; onExcluir: () => void }) {
  const referente = parte.referenteA ? partes.find((item) => item.id === parte.referenteA)?.nome : null;
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 space-y-1">
          <Link href={`/operacoes-legais/pessoas/${parte.pessoaId}`} title="Abrir o cadastro da pessoa" className="block break-words text-sm font-semibold text-foreground underline-offset-4 hover:text-[#285f7a] hover:underline">
            {parte.nome}
          </Link>
          <div className="flex flex-wrap items-center gap-1">
            <Selo tom={parte.papel === "parte" ? "marca" : "ia"}>{parte.papel === "parte" ? (parte.vinculo ?? "Parte") : rotuloDoPapel(parte.papel)}</Selo>
            {parte.devedor ? <Selo tom="escuro">Devedor</Selo> : null}
            {parte.papel !== "parte" && parte.vinculo ? <span className="text-xs text-muted-foreground">{parte.vinculo}</span> : null}
            {referente ? <span className="text-xs text-muted-foreground">de {referente}</span> : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {parte.documento ? <span className="tabular-nums text-foreground">{parte.documento}</span> : "CPF/CNPJ não informado"}
            {parte.oab ? <span> · OAB {parte.oab}</span> : null}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="icon-sm" variant="ghost" aria-label={`Editar ${parte.nome}`} title="Editar" onClick={onEditar}>
            <PencilLine />
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label={`Excluir ${parte.nome}`} title="Excluir" onClick={onExcluir}>
            <Trash2 />
          </Button>
        </div>
      </div>
      {parte.enderecos.length || parte.contatos.length ? (
        <div className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {parte.enderecos.length ? (
            <ul className="space-y-1">
              {parte.enderecos.map((endereco) => (
                <li key={endereco.id} className="flex items-start gap-1.5 text-sm text-foreground">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#3e84a8]" aria-hidden />
                  <span className="break-words">{[endereco.endereco, endereco.cidade, endereco.uf, endereco.cep].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {parte.contatos.length ? (
            <ul className="space-y-1">
              {parte.contatos.map((contato) => (
                <LinhaDeContato key={contato.id} contato={contato} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {parte.observacao ? <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{parte.observacao}</p> : null}
    </li>
  );
}

type Dialogo = { tipo: "campos"; grupos: GrupoCampo[]; titulo: string } | { tipo: "parte"; parte: Parte | null; polo: Parte["polo"] } | { tipo: "excluir"; parte: Parte } | null;

const ORIGENS = {
  processos: { rotulo: "Processos", href: "/operacoes-legais/processos" },
  saneamento: { rotulo: "Saneamento", href: "/operacoes-legais/processos/saneamento" },
  carteira: { rotulo: "Carteira Rec. Crédito", href: "/operacoes-legais/processos/carteira" },
  trabalhista: { rotulo: "Carteira Trabalhista", href: "/operacoes-legais/processos/trabalhista" },
  entrada: { rotulo: "Entrada de clientes", href: "/operacoes-legais/processos/entrada" },
} as const;

/**
 * Lista de onde a ficha foi aberta (`?de=carteira`, `?de=saneamento`; sem nada, Processos). O botão volta pelo
 * histórico, para a lista voltar como estava; aberta direto num link (sem histórico), vai para a lista.
 */
function useOrigemDaFicha(de: string | null) {
  const router = useRouter();
  const chave = de && de in ORIGENS ? (de as keyof typeof ORIGENS) : null;
  const voltar = (evento: React.MouseEvent) => {
    if (!chave || window.history.length < 2 || evento.metaKey || evento.ctrlKey) return;
    evento.preventDefault();
    router.back();
  };
  return { origem: ORIGENS[chave ?? "processos"], voltar };
}

function Ficha({ id, de, onFechar }: { id: string; de: string | null; onFechar?: () => void }) {
  const tituloId = useId();
  const { origem, voltar } = useOrigemDaFicha(de);
  /** Voltar à lista; no painel, fechar (e abrir a página inteira em outra aba). */
  const botoesDeSaida = (classe?: string) =>
    onFechar ? (
      <>
        <Button asChild size="sm" variant="outline" className={classe}>
          <Link href={`/operacoes-legais/processos/${id}${de ? `?de=${de}` : ""}`} target="_blank" rel="noopener" title="Abrir a ficha numa aba nova, em página inteira">
            <Maximize2 /> Página inteira
          </Link>
        </Button>
        <Button size="sm" variant="outline" className={classe} onClick={onFechar}>
          <X /> Fechar
        </Button>
      </>
    ) : null;
  const [processo, setProcesso] = useState<ProcessoDetalhe | null>(null);
  const [autos, setAutos] = useState<AutosDoProcesso | null>(null);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [ocupado, setOcupado] = useState("");
  // Sugestão aprovada pode ter incluído título, citação, pedido ou lançamento: o painel da Rec. Crédito recarrega.
  const [versaoRec, setVersaoRec] = useState(0);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const resposta = await processosApi.get<{ processo: ProcessoDetalhe }>(`/${id}`);
      setProcesso(resposta.processo);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    }
  }, [id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Os autos vêm à parte: se falharem (ex.: migration da Etapa 2 ainda não aplicada), a ficha abre do mesmo jeito.
  const carregarAutos = useCallback(async () => {
    try {
      const resposta = await processosApi.get<{ autos: AutosDoProcesso }>(`/${id}/autos`);
      setAutos(resposta.autos);
    } catch {
      // mantém o que já está na tela
    }
  }, [id]);

  useEffect(() => {
    void carregarAutos();
  }, [carregarAutos]);

  // Enquanto o robô trabalha ou a IA lê, a ficha se atualiza sozinha; quando o robô entrega, o cadastro também.
  const emAndamento = Boolean(
    autos && (autos.pedidos.some((pedido) => pedido.status === "pendente" || pedido.status === "em_andamento" || pedido.status === "aguardando_pessoa") || autos.documentos.some((documento) => documento.leitura === "lendo"))
  );
  useEffect(() => {
    if (!emAndamento) return;
    const relogio = window.setInterval(() => void carregarAutos(), 15_000);
    return () => window.clearInterval(relogio);
  }, [emAndamento, carregarAutos]);

  /** Consulta o DataJud: a capa que falta é gravada direto (fonte oficial); o que não couber fica na fila. */
  async function completarCapa() {
    setOcupado("capa");
    setErro("");
    try {
      const resposta = await processosApi.post<{ capa: { achou: boolean; sugestoes: number; aplicadas?: number; andamentos?: number; aviso: string | null }; autos: AutosDoProcesso }>(`/${id}/capa`);
      setAutos(resposta.autos);
      const { sugestoes, aplicadas = 0, aviso } = resposta.capa;
      setFeito(
        `${aplicadas ? `${aplicadas} dado${aplicadas === 1 ? "" : "s"} da capa gravado${aplicadas === 1 ? "" : "s"} pelo DataJud e número CNJ.` : "Nada novo para a capa: o que o DataJud tem já está no cadastro."}${sugestoes ? ` ${sugestoes} ficaram para conferir.` : ""}${aviso ? ` ${aviso}` : ""}`
      );
      void carregar();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  function salvo(atualizado: ProcessoDetalhe, mensagem: string) {
    setProcesso(atualizado);
    setDialogo(null);
    setFeito(mensagem);
  }

  async function excluirParte(parte: Parte) {
    setOcupado("excluir");
    try {
      const resposta = await processosApi.del<{ processo: ProcessoDetalhe }>(`/partes/${parte.id}`);
      salvo(resposta.processo, `${parte.nome} saiu do processo.`);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
      setDialogo(null);
    } finally {
      setOcupado("");
    }
  }

  async function marcarItem(chave: string, naoSeAplica: boolean) {
    setOcupado(chave);
    setErro("");
    try {
      const resposta = await processosApi.post<{ processo: ProcessoDetalhe }>(`/${id}/saneamento`, { chave, naoSeAplica });
      setProcesso(resposta.processo);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  if (!processo) {
    return erro ? (
      <Painel>
        <Vazio icone={TriangleAlert} titulo="Não foi possível abrir o processo">
          <p>{erro}</p>
          <div className="mt-3 flex justify-center gap-2">
            <Button variant="outline" onClick={() => void carregar()}>
              <RefreshCw /> Tentar de novo
            </Button>
            {botoesDeSaida() ?? (
              <Button asChild variant="outline">
                <Link href={origem.href} onClick={voltar}>
                  <ArrowLeft /> Voltar à lista
                </Link>
              </Button>
            )}
          </div>
        </Vazio>
      </Painel>
    ) : (
      <Carregando rotulo="Abrindo o processo" />
    );
  }

  const { valores, partes, preenchimento } = processo;
  const texto = (chave: string) => (typeof valores[chave] === "string" ? (valores[chave] as string) : null);
  const etiquetas = Array.isArray(valores.etiquetas) ? valores.etiquetas : [];
  const risco = etiquetas.some((etiqueta) => /demanda de risco/i.test(etiqueta));
  const abertos = processo.envios.filter((envio) => ENVIO_ABERTO.has(envio.status));
  // Processo da área Trabalhista: o cliente é a reclamada; a ficha mostra o saneamento trabalhista no lugar da Rec. Crédito.
  const trabalhista = ehTrabalhista(valores.area);
  // Cível, Tributário, Contratos, Insolvência e as demais: os campos de praxe do contencioso no lugar da Rec. Crédito.
  const perfil = perfilDaArea(valores.area);
  const contencioso = perfil !== "rec_credito" && perfil !== "trabalhista";
  const gruposDoContencioso = GRUPOS_DA_AREA[perfil] ?? [];
  const semDevedor = perfil === "rec_credito" && !partes.some((parte) => parte.devedor);
  const tituloDoGrupo = (grupo: GrupoCampo) => GRUPOS_CAMPO.find((item) => item.id === grupo)?.rotulo ?? grupo;
  // As sugestões da leitura: no topo na Rec. Crédito; na Trabalhista, depois de contrato, pedidos e riscos.
  const sugestoesDaFicha = autos ? (
    <PainelSugestoes
      processo={processo}
      autos={autos}
      onErro={setErro}
      onDecidido={(decisao, mensagem) => {
        setVersaoRec((atual) => atual + 1);
        setProcesso(decisao.processo);
        setAutos(decisao.autos);
        setErro("");
        setFeito(mensagem);
      }}
    />
  ) : null;

  return (
    <div className="space-y-4">
      <VisualizadorAutos />
      <Painel aria-labelledby={tituloId}>
        <FaixaDoProcesso
          numero={texto("cnj") ?? "Sem número CNJ"}
          tribunal={null}
          tituloId={tituloId}
          risco={risco}
          selos={
            <>
              {texto("situacao") ? (
                <Selo tom="escuro" className="bg-white/15 text-white ring-white/30">
                  {texto("situacao")}
                </Selo>
              ) : null}
              {texto("fase") ? (
                <Selo tom="escuro" className="bg-white/15 text-white ring-white/30">
                  {texto("fase")}
                </Selo>
              ) : null}
            </>
          }
        >
          {botoesDeSaida(BOTAO_FAIXA) ?? (
            <Button asChild size="sm" variant="outline" className={BOTAO_FAIXA}>
              <Link href={origem.href} onClick={voltar}>
                <ArrowLeft /> {origem.rotulo}
              </Link>
            </Button>
          )}
        </FaixaDoProcesso>
        <CabecalhoDoProcesso
          processo={processo}
          paginaDePartes={{
            titulo: `Partes e contatos (${partes.length})`,
            acao: (
              <Button size="sm" variant="outline" onClick={() => setDialogo({ tipo: "parte", parte: null, polo: "passivo" })}>
                <Plus /> Incluir
              </Button>
            ),
            conteudo: (
              <div className="overflow-hidden rounded-md border border-[#dce9eb] bg-white">
                <p className="border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-xs text-muted-foreground">
                  Quem participa do processo. Documento, endereços e contatos são do cadastro de Pessoas e valem em todos os processos de cada uma.
                </p>
                {semDevedor && partes.length ? (
                  <div className="border-b border-[#e6eef0] p-3">
                    <Aviso tom="alerta" titulo="Indique o devedor">
                      Nenhuma parte está marcada como devedor. Edite a parte certa e marque “É o devedor” para o saneamento cobrar os contatos dela.
                    </Aviso>
                  </div>
                ) : null}
                {partes.length ? (
                  POLOS.map((polo) => {
                    const doPolo = partes.filter((parte) => parte.polo === polo.valor);
                    if (!doPolo.length) return null;
                    return (
                      <section key={polo.valor}>
                        <h3 className="border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-xs font-semibold uppercase text-[#285f7a]">
                          {polo.rotulo} <span className="font-normal tabular-nums text-muted-foreground">({doPolo.length})</span>
                        </h3>
                        <ul className="divide-y divide-[#e6eef0] border-b border-[#e6eef0] last:border-b-0">
                          {doPolo.map((parte) => (
                            <CartaoDaParte key={parte.id} parte={parte} partes={partes} onEditar={() => setDialogo({ tipo: "parte", parte, polo: parte.polo })} onExcluir={() => setDialogo({ tipo: "excluir", parte })} />
                          ))}
                        </ul>
                      </section>
                    );
                  })
                ) : (
                  <Vazio icone={Users} titulo="Nenhuma parte cadastrada">
                    Inclua o devedor, os sócios, os fiadores e os advogados.
                  </Vazio>
                )}
              </div>
            ),
          }}
          onEditar={(grupos, titulo) => setDialogo({ tipo: "campos", grupos, titulo })}
          onCapaConsultada={(resultado) => {
            setAutos(resultado.autos);
            void carregar();
          }}
        />
      </Painel>

      {/* Recursos e incidentes: o principal (para referência) e os vinculados. */}
      <PainelVinculos key={processo.id} processo={processo} onFeito={setFeito} />

      {/* Prazos em curso: os sugeridos pela leitura (entrada de cliente) e os incluídos à mão, com o fluxo da área. */}
      <PainelPrazos key={`prazos-${processo.id}`} processoId={processo.id} area={typeof processo.valores.area === "string" ? processo.valores.area : null} onFeito={setFeito} />

      {/* Entrada de cliente: os campos da transferência (contrário, bloqueio, defesas, renúncia do advogado anterior). */}
      {camposDoGrupo("entrada").some((campo) => estaPreenchido(processo.valores[campo.chave])) || processo.valores.ci === null || processo.valores.ci === undefined ? (
        <GrupoDeCampos grupo="entrada" titulo={tituloDoGrupo("entrada")} processo={processo} onEditar={() => setDialogo({ tipo: "campos", grupos: ["entrada"], titulo: tituloDoGrupo("entrada") })} />
      ) : null}

      {/* Processo trabalhista: se está em acordos (e em que etapa), com o atalho para a negociação. */}
      {trabalhista ? <AcordoNaFicha processoId={processo.id} onFeito={setFeito} onErro={setErro} /> : null}

      {feito ? <Aviso tom="sucesso">{feito}</Aviso> : null}
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="min-w-0 space-y-4">
          {!trabalhista ? sugestoesDaFicha : null}


          {trabalhista ? (
            <>
              {/* Ordem da equipe trabalhista: contrato de trabalho, pedidos, riscos; depois o resto. */}
              <GrupoDeCampos grupo="contrato" titulo={tituloDoGrupo("contrato")} processo={processo} onEditar={() => setDialogo({ tipo: "campos", grupos: ["contrato"], titulo: tituloDoGrupo("contrato") })} />
              <PainelTrabalhista
                processo={processo}
                depoisDoRisco={
                  <GrupoDeCampos grupo="risco" titulo={tituloDoGrupo("risco")} processo={processo} onEditar={() => setDialogo({ tipo: "campos", grupos: ["risco"], titulo: tituloDoGrupo("risco") })} />
                }
                atualizacao={versaoRec}
                onErro={setErro}
                onProcesso={setProcesso}
                onFeito={(mensagem) => {
                  setErro("");
                  setFeito(mensagem);
                  // O lançamento entra no histórico e no saneamento da ficha.
                  void carregar();
                }}
              />
              {sugestoesDaFicha}
              {(["decisoes", "prescricao"] as const).map((grupo) => {
                const titulo = GRUPOS_CAMPO.find((item) => item.id === grupo)?.rotulo ?? grupo;
                return <GrupoDeCampos key={grupo} grupo={grupo} titulo={titulo} processo={processo} onEditar={() => setDialogo({ tipo: "campos", grupos: [grupo], titulo })} />;
              })}
            </>
          ) : contencioso ? (
            gruposDoContencioso.map((grupo) => (
              <GrupoDeCampos key={grupo} grupo={grupo} titulo={tituloDoGrupo(grupo)} processo={processo} onEditar={() => setDialogo({ tipo: "campos", grupos: [grupo], titulo: tituloDoGrupo(grupo) })} />
            ))
          ) : (
            <>
              <PainelRecCredito
                processoId={processo.id}
                atualizacao={versaoRec}
                onErro={setErro}
                onFeito={(mensagem) => {
                  setErro("");
                  setFeito(mensagem);
                  // O lançamento entra no histórico da ficha.
                  void carregar();
                }}
              />
              {/* Devedor em recuperação judicial ou falência: só o crédito do nosso cliente na lista ou habilitação. */}
              {estaPreenchido(processo.valores.tipo_insolvencia) ? (
                <GrupoDeCampos
                  grupo="insolvencia"
                  titulo="Recuperação judicial do devedor"
                  processo={processo}
                  onEditar={() => setDialogo({ tipo: "campos", grupos: ["insolvencia"], titulo: "Recuperação judicial do devedor" })}
                />
              ) : (
                <Painel>
                  <PainelTopo titulo="Recuperação judicial do devedor" descricao="O devedor não está em recuperação judicial, extrajudicial nem falência no cadastro.">
                    <Button size="sm" variant="outline" onClick={() => setDialogo({ tipo: "campos", grupos: ["insolvencia"], titulo: "Recuperação judicial do devedor" })}>
                      <PencilLine /> Informar
                    </Button>
                  </PainelTopo>
                </Painel>
              )}
            </>
          )}

          <PainelAcordos
            processoId={processo.id}
            atualizacao={versaoRec}
            onErro={setErro}
            onFeito={(mensagem) => {
              setErro("");
              setFeito(mensagem);
              // A parcela paga muda o recuperado e o valor atualizado; a mudança entra no histórico da ficha.
              setVersaoRec((atual) => atual + 1);
              void carregar();
            }}
          />

          {(trabalhista || contencioso ? (["valores"] as const) : (["credito", "valores"] as const)).map((grupo) => {
            const titulo = GRUPOS_CAMPO.find((item) => item.id === grupo)?.rotulo ?? grupo;
            return <GrupoDeCampos key={grupo} grupo={grupo} titulo={titulo} processo={processo} onEditar={() => setDialogo({ tipo: "campos", grupos: [grupo], titulo })} />;
          })}
        </div>

        <div className="min-w-0 space-y-4">
          {autos ? (
            <PainelAutos
              processoId={processo.id}
              autos={autos}
              onAutos={setAutos}
              onErro={setErro}
              onFeito={(mensagem) => {
                setFeito(mensagem);
                // Anexar, pedir e excluir entram no histórico da ficha.
                void carregar();
              }}
            />
          ) : null}
          <Painel>
            <PainelTopo titulo="Saneamento" descricao={
                trabalhista
                  ? "Lista de campos da equipe trabalhista."
                  : contencioso
                    ? `Lista de praxe do contencioso (${ROTULO_DO_PERFIL[perfil]}).`
                    : "Lista de campos da equipe de Recuperação de Crédito."
              }>
              <Button size="sm" variant="outline" disabled={Boolean(ocupado)} onClick={() => void completarCapa()} title="Consulta o DataJud e o número CNJ e sugere a capa que falta: justiça, jurisdição, cidade, vara, distribuição, último andamento">
                {ocupado === "capa" ? <LoaderCircle className="animate-spin" /> : <Landmark />} Completar capa
              </Button>
            </PainelTopo>
            <div className="border-b border-[#e6eef0] px-4 py-3">
              <BarraPreenchimento feitos={preenchimento.feitos} total={preenchimento.total} percentual={preenchimento.percentual} />
            </div>
            <ul className="divide-y divide-[#e6eef0]">
              {preenchimento.itens.map((item) => (
                <li key={item.chave} className="flex items-center gap-2 px-4 py-2">
                  {item.estado === "ok" ? (
                    <Check className="size-4 shrink-0 text-emerald-600" role="img" aria-label="Preenchido" />
                  ) : item.estado === "falta" ? (
                    <CircleDashed className="size-4 shrink-0 text-amber-600" role="img" aria-label="Falta" />
                  ) : (
                    <Ban className="size-4 shrink-0 text-slate-400" role="img" aria-label="Não se aplica" />
                  )}
                  <span className={cn("min-w-0 flex-1 text-sm", item.estado === "nao_se_aplica" ? "text-muted-foreground line-through" : "text-foreground")}>{item.rotulo}</span>
                  {item.automatico ? (
                    <span className="shrink-0 text-xs text-muted-foreground">Opcional</span>
                  ) : item.estado !== "ok" ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      className="shrink-0 text-xs text-muted-foreground"
                      disabled={ocupado === item.chave}
                      title={item.estado === "falta" ? "Tirar este item da conta deste processo" : "Voltar a contar este item"}
                      onClick={() => void marcarItem(item.chave, item.estado === "falta")}
                    >
                      {ocupado === item.chave ? <LoaderCircle className="animate-spin" /> : item.estado === "falta" ? <Ban /> : <RotateCcw />}
                      {item.estado === "falta" ? "Não se aplica" : "Voltar"}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </Painel>

          <Painel>
            <PainelTopo titulo="Gravação no VIOS" descricao={processo.gravacaoSimulada ? "Modo simulado: a fila registra, o VIOS ainda não é alterado." : "As alterações da fila são gravadas no VIOS pelo robô."} />
            {abertos.length ? (
              <ul className="divide-y divide-[#e6eef0]">
                {abertos.map((envio) => (
                  <li key={envio.id} className="space-y-1 px-4 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">{rotuloDoCampo(envio.campo)}</span>
                      <Selo tom={SELO_ENVIO[envio.status].tom}>{SELO_ENVIO[envio.status].rotulo}</Selo>
                    </div>
                    <p className="break-words text-xs text-muted-foreground">
                      <span className="line-through">{envio.valorVios || "vazio"}</span> → <span className="text-foreground">{envio.valorNovo || "vazio"}</span>
                    </p>
                    {envio.erro ? <p className="text-xs text-red-700">{envio.erro}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-sm text-muted-foreground">Nada a gravar: o cadastro está igual ao do VIOS.</p>
            )}
            {processo.sincronizadoEm ? (
              <p className="border-t border-[#e6eef0] px-4 py-2.5 text-xs text-muted-foreground">
                Última sincronização: {formatarDataHora(processo.sincronizadoEm)}
                {processo.viosEditadoEm ? ` · editado no VIOS em ${processo.viosEditadoEm}` : ""}
              </p>
            ) : null}
          </Painel>

          <Painel>
            <PainelTopo titulo="Histórico" />
            {processo.historico.length ? (
              <ul className="max-h-[28rem] divide-y divide-[#e6eef0] overflow-y-auto">
                {processo.historico.map((item) => (
                  <li key={item.id} className="space-y-0.5 px-4 py-2.5">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
                      {CAMPO_DO_HISTORICO[item.campo] ?? rotuloDoCampo(item.campo)}
                      {SELO_ORIGEM[item.origem] ? <Selo tom="ia">{SELO_ORIGEM[item.origem]}</Selo> : null}
                    </p>
                    <p className="line-clamp-3 break-words text-xs text-muted-foreground">
                      {item.anterior ? <span className="line-through">{item.anterior}</span> : null}
                      {item.anterior && item.novo ? " → " : ""}
                      {item.novo ? <span className="text-foreground">{item.novo}</span> : item.anterior ? " → vazio" : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatarDataHora(item.quando)} · {SELO_ORIGEM[item.origem] && item.autor ? `${ORIGEM[item.origem]} aprovada por ${item.autor}` : (item.autor ?? ORIGEM[item.origem] ?? item.origem)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <Vazio icone={History} titulo="Sem alterações ainda" className="py-8" />
            )}
          </Painel>
        </div>
      </div>

      {dialogo?.tipo === "campos" ? (
        <EditarCampos
          processoId={processo.id}
          titulo={dialogo.titulo}
          campos={dialogo.grupos.flatMap((grupo) => camposDoGrupo(grupo))}
          valores={valores}
          gravacaoSimulada={processo.gravacaoSimulada}
          onFechar={() => setDialogo(null)}
          onSalvo={(atualizado) => salvo(atualizado, "Cadastro salvo.")}
        />
      ) : null}
      {dialogo?.tipo === "parte" ? (
        <EditarParte processoId={processo.id} parte={dialogo.parte} outras={partes} poloPadrao={dialogo.polo} onFechar={() => setDialogo(null)} onSalvo={(atualizado) => salvo(atualizado, "Parte salva.")} />
      ) : null}
      {dialogo?.tipo === "excluir" ? (
        <DialogoAcao
          aberto
          onFechar={() => setDialogo(null)}
          ocupado={ocupado === "excluir"}
          icone={UserRoundSearch}
          tom="perigo"
          titulo="Excluir a parte?"
          descricao={`${dialogo.parte.nome} sai deste processo, com os endereços e contatos cadastrados aqui.`}
          rodape={
            <>
              <Button variant="outline" onClick={() => setDialogo(null)} disabled={ocupado === "excluir"}>
                Manter
              </Button>
              <Button variant="destructive" onClick={() => void excluirParte(dialogo.parte)} disabled={ocupado === "excluir"}>
                {ocupado === "excluir" ? <LoaderCircle className="animate-spin" /> : <Trash2 />} Excluir
              </Button>
            </>
          }
        >
          <p className="text-sm text-muted-foreground">O VIOS não é alterado: lá a parte continua no processo.</p>
        </DialogoAcao>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {ocupado ? "Salvando" : ""}
      </span>
    </div>
  );
}
