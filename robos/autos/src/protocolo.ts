import { createHash } from "node:crypto";
import { setTimeout as dormir } from "node:timers/promises";
import type { APIResponse } from "playwright";
import type { ConectorJusbr } from "./conectores/jusbr.ts";
import { EsperaEsgotada, FalhaDoConector, type Ambiente } from "./conectores/tipos.ts";
import { classificar, listaDoCatalogo, resumoDaFicha } from "./peticoes-jusbr.ts";
import type { FilaDePeticoes, PassoDoProtocolo, ProtocoloPedido } from "./peticoes.ts";
import {
  LIMITE_TOTAL_BYTES,
  ORIGEM_TPU,
  SITUACOES,
  cnjComMascara,
  contagemDosTiposDoTribunal,
  dataDoFiltro,
  descricaoDoArquivo,
  escolherTipo,
  faseDaPeticao,
  mensagemDoPortal,
  nomesDosTipos,
  pedidoDeUpload,
  peticaoNova,
  peticoesDaPagina,
  preferenciasDaPeca,
  preferenciasDaPeticao,
  reciboDaResposta,
  tipoDoAnexo,
  tiposDoCatalogo,
  tiposDoTribunal,
  type DocumentoDaPeticao,
  type PeticaoListada,
} from "./protocolo-jusbr.ts";

/**
 * Mala Direta, fase 2, pelo lado do robô: um processo que a controladoria mandou ao robô na tela do Orquestra.
 *
 * Ordem (igual à tela "nova petição" do Portal de Serviços):
 * 1. a ficha do processo diz se a petição sai no próprio portal (eproc, STJ e processos sem "Peticionar" param aqui);
 * 2. se uma volta anterior já criou o rascunho, confere a situação dele antes de tudo (nunca protocola duas vezes);
 * 3. com rascunho aberto por outra pessoa no mesmo processo, para (não cria um segundo);
 * 4. baixa a peça e os anexos do Orquestra, sobe cada um no portal (URL pré-assinada) e cria o rascunho com eles;
 *    o id do rascunho vai ao Orquestra na hora;
 * 5. modo "rascunho": para aqui, para a pessoa conferir e protocolar no portal;
 *    modo "protocolar": protocola UMA vez (o pedido de protocolo nunca se repete sozinho) e traz o recibo.
 */

/** Falha em que repetir sozinho não adianta: o processo vira "erro" com o motivo, e a controladoria decide. */
export class ProtocoloRecusado extends Error {}

export interface ResultadoDoProtocolo {
  etapa: "rascunho" | "protocolada";
  mensagem: string;
}

type Bruto = Record<string, unknown>;
const objeto = (valor: unknown): Bruto | null => (valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Bruto) : null);
const lista = (valor: unknown): unknown[] => (Array.isArray(valor) ? valor : []);
const curta = (erro: unknown) => (erro instanceof Error ? erro.message.split("\n")[0].slice(0, 200) : String(erro).slice(0, 200));

/** Recibo em base64 até 3 MB: a Vercel aceita ~4,5 MB por pedido. */
const LIMITE_RECIBO_BYTES = 3 * 1024 * 1024;

async function corpoDe(resposta: APIResponse): Promise<unknown> {
  return resposta.json().catch(() => null);
}

/** Resposta boa ou falha: 5xx é passageira (tenta de novo depois); o resto é recusa do portal, com a mensagem dele. */
async function exigirOk(resposta: APIResponse, oQue: string): Promise<unknown> {
  const corpo = await corpoDe(resposta);
  if (resposta.ok()) return corpo;
  if (resposta.status() >= 500) throw new FalhaDoConector(`O Jus.br falhou em ${oQue} (${mensagemDoPortal(corpo, resposta.status())}).`);
  throw new ProtocoloRecusado(`O Jus.br recusou ${oQue} (${mensagemDoPortal(corpo, resposta.status())}).`);
}

/** Baixa um PDF do Orquestra (link assinado de 10 min) e confere que é PDF. */
async function baixarPdf(url: string, nome: string): Promise<Buffer> {
  let ultimo: unknown = null;
  for (let tentativa = 1; tentativa <= 3; tentativa += 1) {
    try {
      const resposta = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!resposta.ok) throw new Error(`status ${resposta.status}`);
      const bytes = Buffer.from(await resposta.arrayBuffer());
      if (bytes.subarray(0, 1024).indexOf("%PDF-") < 0) throw new ProtocoloRecusado(`"${nome}" não é um PDF.`);
      return bytes;
    } catch (erro) {
      if (erro instanceof ProtocoloRecusado) throw erro;
      ultimo = erro;
      await dormir(3_000 * tentativa);
    }
  }
  throw new FalhaDoConector(`Não consegui baixar "${nome}" do Orquestra (${curta(ultimo)}).`);
}

export class ProtocoloNoJusbr {
  /** O que vai ao Orquestra junto de cada passo (sem dados das partes). */
  readonly detalhe: Bruto = {};

  constructor(
    private readonly ambiente: Ambiente,
    private readonly jusbr: ConectorJusbr,
    private readonly fila: FilaDePeticoes,
    private readonly pedido: ProtocoloPedido
  ) {}

  private get rotulo(): string {
    return `Mala Direta #${this.pedido.numeroLote} · ${this.pedido.cnj}`;
  }

  /** Conta um passo ao Orquestra; repete se a rede falhar (o passo é o mesmo). 409: o Orquestra já tem o passo. */
  private async contar(passo: Omit<PassoDoProtocolo, "id">): Promise<void> {
    let ultimo: unknown = null;
    for (let tentativa = 1; tentativa <= 3; tentativa += 1) {
      try {
        await this.fila.contarProtocolo({ id: this.pedido.id, detalhe: this.detalhe, ...passo });
        return;
      } catch (erro) {
        if (/respondeu 409/.test(curta(erro))) return;
        ultimo = erro;
        await dormir(5_000 * tentativa);
      }
    }
    throw new Error(`O Orquestra não recebeu o passo "${passo.etapa}" (${curta(ultimo)}).`);
  }

  private api(digitos: string, metodo: "GET" | "POST" | "PUT" | "DELETE", caminho: string, corpo?: unknown, repetir = true): Promise<APIResponse> {
    return this.jusbr.pedirNaApi(this.ambiente, digitos, metodo, caminho, { corpo, repetir });
  }

  async executar(): Promise<ResultadoDoProtocolo> {
    const { pedido } = this;
    // 1. A ficha: só segue o que o portal peticiona direto.
    const { digitos, status, fichas } = await this.jusbr.fichaComStatus(this.ambiente, pedido.cnj);
    if (status !== 200 || !fichas.length) {
      throw new ProtocoloRecusado(status === 403 ? "O Jus.br negou o acesso a este processo (sigilo?)." : "O Jus.br não achou o processo.");
    }
    const atual = resumoDaFicha(fichas).atual;
    if (!atual) throw new ProtocoloRecusado("O Jus.br achou o número, mas sem a fase atual do processo.");
    const { situacao, mensagem } = classificar(atual);
    this.detalhe.ficha = { tribunal: atual.tribunal, grau: atual.grau, orgao: atual.orgao, codex: atual.codex, situacao };
    if (situacao !== "pode" || !atual.dataDistribuicao) throw new ProtocoloRecusado(`${mensagem} O robô só protocola o que sai direto no portal.`);

    // 2. Rascunho de uma volta anterior: a situação dele decide (nunca protocolar duas vezes).
    if (pedido.peticaoIdJusbr) {
      const retomado = await this.retomar(digitos, pedido.peticaoIdJusbr);
      if (retomado) return retomado;
      this.ambiente.registrar(`${this.rotulo}: o rascunho ${pedido.peticaoIdJusbr} não está mais no Jus.br; montando outro.`);
    }

    // 3. O processo como a API de petição vê.
    const respostaDoProcesso = await this.api(digitos, "GET", `/v1/peticoes/processo/${digitos}?dataDistribuicao=${atual.dataDistribuicao}`);
    const processo = objeto(lista(objeto(await exigirOk(respostaDoProcesso, "a consulta do processo para petição"))?.dadosResposta)[0]);
    if (!processo) throw new ProtocoloRecusado("A API de petição do Jus.br não devolveu o processo.");
    const fase = faseDaPeticao(processo, atual.dataDistribuicao);
    if (!fase) throw new ProtocoloRecusado("A API de petição do Jus.br devolveu o processo sem a fase atual.");
    this.detalhe.permitePeticionar = fase.bruta.permitePeticionar ?? null;
    const numeroProcesso = String(processo.numeroProcesso ?? digitos);

    // Rascunho aberto no mesmo processo (de uma pessoa, ou de um robô que caiu antes de contar o id): não cria outro.
    const filtro = dataDoFiltro(atual.dataDistribuicao);
    if (filtro) {
      const abertos = await this.api(digitos, "GET", `/v1/peticoes?numeroProcesso=${encodeURIComponent(numeroProcesso)}&dataDistribuicao=${encodeURIComponent(filtro)}&status=EE`);
      if (abertos.ok()) {
        const rascunhos = peticoesDaPagina(await corpoDe(abertos));
        if (rascunhos.length) {
          throw new ProtocoloRecusado(
            `Já existe rascunho no Jus.br para este processo (petição ${rascunhos.map((r) => r.id).join(", ")}). Confira em "Minhas petições": apague ou protocole por lá, e mande de novo ao robô se for o caso.`
          );
        }
      } else this.detalhe.rascunhosAbertos = `não consegui ver (status ${abertos.status()})`;
    }

    // 4. Tipos de documento do tribunal.
    const tribunalSigla = String(objeto(fase.bruta.tribunal)?.sigla ?? atual.tribunal ?? "");
    const jtr = String(objeto(fase.bruta.tribunal)?.jtr ?? atual.jtr ?? "");
    const tribunal = objeto(lista(objeto(await exigirOk(await this.api(digitos, "GET", `/v1/tribunal/listar?jtrTribunal=${encodeURIComponent(jtr)}`), "a configuração do tribunal"))?.dadosResposta)[0]);
    if (!tribunal) throw new ProtocoloRecusado(`O Jus.br não devolveu a configuração do ${tribunalSigla || "tribunal"}.`);
    const catalogo = listaDoCatalogo(await exigirOk(await this.api(digitos, "GET", "/v1/tipo/documento?size=1000"), "a lista de tipos de documento")) ?? [];
    let tpu: unknown[] | null = null;
    if (Number(objeto(tribunal.origemTipoDocumento)?.id) === ORIGEM_TPU) {
      const corpoTpu = await exigirOk(await this.api(digitos, "GET", "/v1/tpu/tipoDocumentos"), "os tipos de documento da TPU");
      tpu = Array.isArray(corpoTpu) ? corpoTpu : listaDoCatalogo(corpoTpu);
    }
    const tipos = tiposDoTribunal(tribunal, catalogo, tpu);
    const tipoPeticao = escolherTipo(tiposDoCatalogo(catalogo), preferenciasDaPeticao(`${pedido.tipo} ${pedido.modeloNome}`));
    if (!tipoPeticao) throw new ProtocoloRecusado("A lista de tipos de petição do Jus.br veio sem o tipo padrão (50).");
    // Sem tipo que sirva, a lista do tribunal fica no detalhe do protocolo, para escolher a regra sem adivinhar.
    const anotarLista = () => {
      this.detalhe.listaDoTribunal = {
        tribunal: tribunalSigla,
        origem: tipos.origem,
        contagem: contagemDosTiposDoTribunal(tribunal),
        peca: nomesDosTipos(tipos.principal),
        anexos: nomesDosTipos(tipos.anexos),
      };
    };
    const tipoPeca = escolherTipo(tipos.principal, preferenciasDaPeca(tipos.origem, tipoPeticao, `${pedido.tipo} ${pedido.modeloNome}`));
    if (!tipoPeca) {
      anotarLista();
      throw new ProtocoloRecusado(
        `Nenhum tipo de documento do ${tribunalSigla} serve para a peça (procurei o do ato, "Petição" e "Manifestação" entre ${tipos.principal.length} tipos; origem ${tipos.origem}). A lista do tribunal ficou no detalhe do protocolo.`
      );
    }
    this.detalhe.tipos = { origem: tipos.origem, peticao: `${tipoPeticao.descricao} (${tipoPeticao.id})`, peca: `${tipoPeca.descricao} (${tipoPeca.id})` };
    if (tipos.formularios.length) this.detalhe.formularios = tipos.formularios.map((f) => f.descricao);

    // 5. Arquivos: baixa do Orquestra, sobe no portal.
    const sigiloso = Number(processo.nivelSigilo ?? 0) > 0;
    const arquivos = [{ ...pedido.peca, principal: true }, ...pedido.anexos.map((anexo) => ({ ...anexo, principal: false }))];
    const documentos: DocumentoDaPeticao[] = [];
    const bytesDe: Buffer[] = [];
    let total = 0;
    for (const [ordem, arquivo] of arquivos.entries()) {
      const bytes = await baixarPdf(arquivo.url, arquivo.nome);
      total += bytes.length;
      if (total > LIMITE_TOTAL_BYTES) throw new ProtocoloRecusado(`Peça e anexos passam de 20 MB juntos (limite do Jus.br).`);
      const tipo = arquivo.principal ? tipoPeca : tipoDoAnexo(arquivo.nome, tipos);
      if (!tipo) {
        anotarLista();
        throw new ProtocoloRecusado(`Não achei um tipo de documento para o anexo "${arquivo.nome}" na lista do ${tribunalSigla}. A lista do tribunal ficou no detalhe do protocolo.`);
      }
      const hash = createHash("sha1").update(bytes).digest("hex");
      if (documentos.some((d) => d.hash === hash)) throw new ProtocoloRecusado(`"${arquivo.nome}" é o mesmo arquivo de outro documento ("Documento já anexado" no portal).`);
      documentos.push({
        id: null,
        hash,
        base64: null,
        file: {},
        // A peça leva o nome do modelo (é o título do documento no processo); os anexos, o nome do arquivo, como na tela.
        descricao: arquivo.principal && pedido.modeloNome.trim().length >= 3 ? pedido.modeloNome.trim().slice(0, 250) : descricaoDoArquivo(arquivo.nome),
        idTipoDocumento: tipo.id,
        nomeTipoDocumento: tipo.descricao,
        idOrigemTipoDocumento: String(tipos.origem),
        mimeType: "application/pdf",
        nome: arquivo.nome,
        ordem,
        principal: arquivo.principal,
        sigiloso,
        tamanho: bytes.length,
        url: null,
      });
      bytesDe.push(bytes);
    }
    this.detalhe.documentos = documentos.map((d) => ({ nome: d.nome, tipo: d.nomeTipoDocumento, tamanho: d.tamanho, principal: d.principal }));
    for (const [i, documento] of documentos.entries()) {
      const resposta = await this.api(digitos, "POST", `/v1/documentos/${encodeURIComponent(numeroProcesso)}/upload/url`, pedidoDeUpload(documento));
      const dados = objeto(await exigirOk(resposta, `o envio de "${documento.nome}"`));
      const destino = objeto(dados?.dadosResposta) ?? dados;
      if (!destino?.hash) throw new ProtocoloRecusado(`O Jus.br não aceitou "${documento.nome}" (sem o hash na resposta).`);
      if (typeof destino.urlPreSigned === "string" && destino.urlPreSigned) {
        const statusDoPut = await this.jusbr.enviarParaUrl(this.ambiente, destino.urlPreSigned, bytesDe[i], documento.mimeType);
        if (statusDoPut < 200 || statusDoPut >= 300) {
          if (statusDoPut >= 500 || statusDoPut === 0) throw new FalhaDoConector(`O envio de "${documento.nome}" ao Jus.br falhou (status ${statusDoPut}).`);
          throw new ProtocoloRecusado(`O Jus.br recusou o arquivo "${documento.nome}" (status ${statusDoPut}).`);
        }
      }
    }

    // 6. O rascunho. Sem repetir sozinho: se a resposta se perder, a próxima volta acha o rascunho aberto e para.
    const peticao = peticaoNova({ processo, fase, idTipoDocumento: tipoPeticao.id, documentos, formularios: tipos.formularios });
    const criada = objeto(await exigirOk(await this.api(digitos, "POST", "/v1/peticoes", peticao, false), "o rascunho"));
    const salva = objeto(criada?.dadosResposta) ?? criada;
    const id = salva?.id;
    if (id === undefined || id === null || id === "") throw new ProtocoloRecusado("O Jus.br criou o rascunho, mas não devolveu o número dele. Confira em \"Minhas petições\".");
    const peticaoId = String(id);
    await this.contar({ etapa: "rascunho_criado", peticaoId });
    this.ambiente.registrar(`${this.rotulo}: rascunho ${peticaoId} criado no Jus.br com ${documentos.length} documento(s).`);

    if (pedido.modo === "rascunho") return this.pararNoRascunho(peticaoId, "");
    if (tipos.formularios.length) {
      return this.pararNoRascunho(
        peticaoId,
        `O ${tribunalSigla} pede ${tipos.formularios.map((f) => `"${f.descricao}"`).join(", ")} na petição: o robô não preenche. Complete no Jus.br e protocole por lá.`
      );
    }
    return this.protocolar(digitos, peticaoId, salva!);
  }

  private async pararNoRascunho(peticaoId: string, mensagem: string): Promise<ResultadoDoProtocolo> {
    await this.contar({ etapa: "rascunho", peticaoId, ...(mensagem ? { mensagem } : {}) });
    return { etapa: "rascunho", mensagem: mensagem || `rascunho ${peticaoId} pronto no Jus.br para conferir e protocolar.` };
  }

  /** A petição na lista "Minhas petições" (filtrada pelo processo) ou, se não estiver lá, pelo filtro de rascunhos. */
  private async situacao(digitos: string, peticaoId: string): Promise<PeticaoListada | null> {
    const minhas = await this.api(digitos, "GET", `/v1/peticoes/minhas-peticoes?numeroProcesso=${encodeURIComponent(cnjComMascara(this.pedido.cnj))}&page=0&size=50`);
    if (minhas.ok()) {
      const achada = peticoesDaPagina(await corpoDe(minhas)).find((p) => p.id === peticaoId);
      if (achada) return achada;
    }
    const porId = await this.api(digitos, "GET", `/v1/peticoes?idPeticao=${encodeURIComponent(peticaoId)}`);
    if (porId.ok()) return peticoesDaPagina(await corpoDe(porId)).find((p) => p.id === peticaoId) ?? null;
    if (!minhas.ok() && minhas.status() >= 500) throw new FalhaDoConector(`O Jus.br não mostrou a lista de petições (status ${minhas.status()}).`);
    return null;
  }

  /** Volta anterior com o rascunho já criado. null: o rascunho sumiu (alguém apagou) e o robô monta outro. */
  private async retomar(digitos: string, peticaoId: string): Promise<ResultadoDoProtocolo | null> {
    const peticao = await this.situacao(digitos, peticaoId);
    if (!peticao) return null;
    const codigo = peticao.situacao ?? "?";
    this.detalhe.retomada = { peticaoId, situacao: codigo };
    if (codigo === "AJ" || codigo === "J") return this.fecharComRecibo(digitos, peticaoId, peticao.numeroRecibo);
    if (codigo === "RT") throw new ProtocoloRecusado(`O tribunal recusou a petição ${peticaoId}${peticao.mensagemTribunal ? `: ${peticao.mensagemTribunal}` : "."}`);
    if (codigo !== "EE") throw new ProtocoloRecusado(`A petição ${peticaoId} está como "${SITUACOES[codigo] ?? codigo}" no Jus.br. Confira em "Minhas petições".`);
    if (this.pedido.modo === "rascunho") return this.pararNoRascunho(peticaoId, "");
    // Protocolar o rascunho que já existe, como ele está no portal (com os documentos que o robô subiu).
    const completo = await this.api(digitos, "GET", `/v1/peticoes?idPeticao=${encodeURIComponent(peticaoId)}`);
    const corpo = objeto(await exigirOk(completo, "a leitura do rascunho"));
    const salva = (lista(corpo?.content).length ? lista(corpo?.content) : lista(objeto(corpo?.dadosResposta)?.content)).map(objeto).find((p) => p && String(p.id) === peticaoId);
    if (!salva) throw new ProtocoloRecusado(`Não consegui abrir o rascunho ${peticaoId} no Jus.br para protocolar. Confira em "Minhas petições".`);
    if (!lista(salva.peticaoDocumentos).length) throw new ProtocoloRecusado(`O rascunho ${peticaoId} está sem documentos no Jus.br. Apague-o em "Minhas petições" e mande de novo ao robô.`);
    return this.protocolar(digitos, peticaoId, salva);
  }

  /**
   * Protocola UMA vez. Queda no meio: espera e confere a situação; se o portal não mostrar como protocolada, o processo
   * vira "erro" (uma pessoa confere em "Minhas petições" antes de mandar de novo).
   */
  private async protocolar(digitos: string, peticaoId: string, salva: Bruto): Promise<ResultadoDoProtocolo> {
    const corpo = {
      ...salva,
      peticaoDocumentos: lista(salva.peticaoDocumentos).map((d) => {
        const item = objeto(d) ?? {};
        const documento = objeto(item.documento);
        return documento ? { ...item, documento: { ...documento, base64: null } } : item;
      }),
    };
    this.ambiente.registrar(`${this.rotulo}: protocolando a petição ${peticaoId} no Jus.br.`);
    let resposta: APIResponse;
    try {
      resposta = await this.api(digitos, "POST", "/v1/peticoes/protocolar", corpo, false);
    } catch (erro) {
      await dormir(20_000);
      const depois = await this.situacao(digitos, peticaoId).catch(() => null);
      if (depois && (depois.situacao === "AJ" || depois.situacao === "J")) return this.fecharComRecibo(digitos, peticaoId, depois.numeroRecibo);
      throw new ProtocoloRecusado(
        `A conexão caiu ao protocolar (${curta(erro)}) e o Jus.br não mostra a petição ${peticaoId} como protocolada. Confira em "Minhas petições" antes de mandar de novo.`
      );
    }
    const dados = await corpoDe(resposta);
    if (!resposta.ok()) {
      throw new ProtocoloRecusado(`O Jus.br recusou o protocolo (${mensagemDoPortal(dados, resposta.status())}). O rascunho ${peticaoId} continua no portal.`);
    }
    const devolvido = objeto(objeto(dados)?.dadosResposta) ?? objeto(dados);
    const idProtocolado = devolvido?.idPeticao ? String(devolvido.idPeticao) : peticaoId;
    return this.fecharComRecibo(digitos, idProtocolado, null);
  }

  /** Busca o recibo (o protocolo é assíncrono: tenta algumas vezes) e conta "protocolada", com ou sem o PDF. */
  private async fecharComRecibo(digitos: string, peticaoId: string, numeroConhecido: string | null): Promise<ResultadoDoProtocolo> {
    let numero = numeroConhecido;
    let pdf: Buffer | null = null;
    for (let tentativa = 1; tentativa <= 4 && !pdf; tentativa += 1) {
      try {
        const resposta = await this.api(digitos, "GET", `/v1/peticoes/${encodeURIComponent(peticaoId)}/recibo`);
        if (resposta.ok()) {
          const recibo = reciboDaResposta(await corpoDe(resposta));
          numero ??= recibo.numero;
          let bytes: Buffer | null = null;
          if (recibo.base64) bytes = Buffer.from(recibo.base64, "base64");
          else if (recibo.url) {
            const arquivo = await fetch(recibo.url, { signal: AbortSignal.timeout(60_000) });
            if (arquivo.ok) bytes = Buffer.from(await arquivo.arrayBuffer());
          }
          if (bytes && bytes.subarray(0, 1024).indexOf("%PDF-") >= 0) pdf = bytes;
        }
      } catch (erro) {
        this.detalhe.recibo = `falhou: ${curta(erro)}`;
      }
      if (!pdf) await dormir(10_000 * tentativa);
    }
    if (!numero) numero = (await this.situacao(digitos, peticaoId).catch(() => null))?.numeroRecibo ?? null;
    const numeroFinal = numero ?? `petição ${peticaoId} no Jus.br`;
    const recibo = pdf && pdf.length <= LIMITE_RECIBO_BYTES ? pdf.toString("base64") : undefined;
    if (pdf && !recibo) this.detalhe.recibo = `PDF com ${Math.round(pdf.length / 1024)} KB, grande demais para mandar ao Orquestra`;
    await this.contar({ etapa: "protocolada", peticaoId, numero: numeroFinal, protocoladoEm: new Date().toISOString(), ...(recibo ? { recibo } : {}) });
    return { etapa: "protocolada", mensagem: `protocolada (${numeroFinal})${recibo ? " com o recibo" : ", sem o recibo"}.` };
  }
}

/**
 * Um processo da fila de protocolo, do começo ao fim, contando o desfecho ao Orquestra:
 * recusa do portal → "erro" na hora; falha passageira (rede, Jus.br fora) → "adiar" (na 3ª vira erro).
 * EsperaEsgotada (login precisa de uma pessoa) sobe para quem chamou, depois de contar "adiar". Devolve a linha do log.
 */
export async function protocolarNoJusbr(ambiente: Ambiente, jusbr: ConectorJusbr, fila: FilaDePeticoes, pedido: ProtocoloPedido): Promise<string> {
  const protocolo = new ProtocoloNoJusbr(ambiente, jusbr, fila, pedido);
  try {
    const { etapa, mensagem } = await protocolo.executar();
    return `${etapa}: ${mensagem}`;
  } catch (erro) {
    const mensagem = curta(erro);
    const etapa = erro instanceof ProtocoloRecusado ? "erro" : "adiar";
    await fila.contarProtocolo({ id: pedido.id, etapa, mensagem, detalhe: protocolo.detalhe }).catch((falha) => ambiente.registrar(`Mala Direta: o Orquestra não recebeu o "${etapa}" (${curta(falha)}).`));
    if (erro instanceof EsperaEsgotada) throw erro;
    return `${etapa === "erro" ? "erro" : "fica para depois"}: ${mensagem}`;
  }
}
