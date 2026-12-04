import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as dormir } from "node:timers/promises";
import type { Page } from "playwright";
import { FalhaDoCertificado, assinaturaDaFonte, diasParaVencer, lerCertificado, type CertificadoCliente } from "./certificado.ts";
import { lerConfig, type Config } from "./config.ts";
import { ConectorDcpTjrj, mapearDcp } from "./conectores/dcp-tjrj.ts";
import { conectoresEproc } from "./conectores/eproc.ts";
import { tribunalEprocDoCnj } from "./conectores/eproc-urls.ts";
import { conectoresEsaj } from "./conectores/esaj.ts";
import { lerCnj, nomeDoPdf, tribunalEsajDoCnj } from "./conectores/esaj-urls.ts";
import { navegadorDoRoboAberto } from "./conectores/mapeamento.ts";
import { lerPedidoDeMapa } from "./conectores/mapeamento-urls.ts";
import { ConectorPjeTjrj, mapearPje } from "./conectores/pje.ts";
import { ConectorJusbr } from "./conectores/jusbr.ts";
import { EsperaEsgotada, FalhaDoConector, SegredoDeJustica, type Ambiente, type Conector, type ResultadoDoDownload } from "./conectores/tipos.ts";
import { Fila, PedidoEncerrado, type Pedido } from "./fila.ts";
import { abrirNavegador, guardarDiagnostico, type Navegador } from "./navegador.ts";
import { navegadorParadoDemais } from "./navegador-parado.ts";
import { planoDaReserva, repasseDoMigrado } from "./reserva.ts";
import { Descansos } from "./descanso.ts";
import { FilaDePeticoes, SemMalaDireta, sondarPeticoes, type ProcessoParaSondar, type ProtocoloPedido } from "./peticoes.ts";
import { protocolarNoJusbr } from "./protocolo.ts";
import { mapearTribunais } from "./tribunais-jusbr.ts";
import { digitosDoCnj } from "./conectores/jusbr-urls.ts";

/**
 * Robô de autos do ORQESTRAI. Consome a fila proc_autos_pedidos (pelas rotas /api/robos/autos), baixa os
 * autos no tribunal com a sessão do advogado e sobe o PDF ao bucket privado. A leitura pela IA acontece
 * depois, no ORQESTRAI.
 *
 *   npm run robo          fica rodando e atende a fila
 *   npm run uma-vez       atende o que estiver na fila e sai
 *   npm run login [-- TJCE]        só abre a sessão do tribunal (TJSP se não disser qual)
 *   npm run login -- eproc [TJRJ]  só abre a sessão do eproc (TJSP se não disser qual)
 *   npm run inspecionar -- <CNJ>   abre o processo e descreve a tela, sem baixar (com "eproc" antes do número, no eproc;
 *                                  o tribunal sai do número: 8.26 é o TJSP, 8.19 o TJRJ)
 *   npm run mapear -- <dcp|pje> <CNJ> [2g]   sistema que o robô ainda não atende (DCP e PJe do TJRJ): abre o login,
 *                                  espera a pessoa entrar e descreve cada tela da consulta em diagnostico/, sem baixar
 */

/**
 * Um conector por sistema e tribunal ("esaj:TJSP", "eproc:TJSP", "eproc:TJRJ", "dcp:TJRJ", "pje:TJRJ"…). Os
 * próximos entram aqui. O DCP e o PJe do TJRJ seguem pelo eproc do TJRJ quando o processo já migrou.
 */
const EPROC_TJRJ = conectoresEproc.find((conector) => conector.chave === "eproc:TJRJ");
/** O Jus.br (consulta unificada do CNJ) atende todos os tribunais: chave "jusbr:BR". */
const JUSBR = new ConectorJusbr();
const TODOS_OS_CONECTORES: Conector[] = [...conectoresEsaj, ...conectoresEproc, new ConectorDcpTjrj(EPROC_TJRJ), new ConectorPjeTjrj(EPROC_TJRJ), JUSBR];

/**
 * Os conectores que este robô atende (ROBO_CONECTORES): a chave inteira ("esaj:TJCE") ou só o sistema ("eproc").
 * Serve para dividir o trabalho entre dois robôs, ex.: o eproc no servidor e o e-SAJ no Mac (Web Signer).
 *
 * O DCP e o PJe do TJRJ só seguem pelo eproc do TJRJ, no mesmo pedido, quando este robô também atende o eproc do TJRJ.
 * Sem ele (ex.: o robô do Jus.br com o PJe, que entra pelo mesmo login da PDPJ), o processo migrado volta à fila no
 * eproc, para o robô que já tem esse login: um advogado não abre dois logins no mesmo eproc.
 */
function conectoresDoRobo(config: Config): Conector[] {
  if (!config.conectores.length) return TODOS_OS_CONECTORES;
  const escolhidos = TODOS_OS_CONECTORES.filter((conector) => config.conectores.some((item) => conector.chave.toLowerCase() === item || conector.chave.toLowerCase().startsWith(`${item}:`)));
  if (!escolhidos.length) throw new Error(`ROBO_CONECTORES não corresponde a nenhum conector. Existem: ${TODOS_OS_CONECTORES.map((item) => item.chave).join(", ")}.`);
  if (escolhidos.some((conector) => conector.chave === "eproc:TJRJ")) return escolhidos;
  return escolhidos.map((conector) => (conector.chave === "dcp:TJRJ" ? new ConectorDcpTjrj() : conector.chave === "pje:TJRJ" ? new ConectorPjeTjrj() : conector));
}

let CONECTORES: Conector[] = TODOS_OS_CONECTORES;

/**
 * O conector pedido na linha de comando: sistema "eproc", "dcp" ou "pje" (TJRJ) ou e-SAJ (padrão), e o tribunal ("TJCE")
 * ou o do número do processo; TJSP se nada disser.
 */
function conectorDaLinhaDeComando(cnj?: string): Conector {
  // Protótipo do Jus.br: só pela linha de comando, fora da fila.
  if (argumentos.some((item) => item.toLowerCase() === "jusbr")) return JUSBR;
  const doTjrj = argumentos.map((item) => item.toLowerCase()).find((item) => item === "dcp" || item === "pje");
  if (doTjrj) {
    const conector = CONECTORES.find((item) => item.chave === `${doTjrj}:TJRJ`);
    if (!conector) throw new Error(`Este robô não atende o ${doTjrj} do TJRJ. Atende: ${CONECTORES.map((item) => item.chave).join(", ")}.`);
    return conector;
  }
  const sistema = argumentos.some((item) => item.toLowerCase() === "eproc") ? "eproc" : "esaj";
  const doNumero = cnj ? (sistema === "eproc" ? tribunalEprocDoCnj(cnj) : tribunalEsajDoCnj(cnj))?.sigla : undefined;
  const sigla = doNumero ?? argumentos.find((item) => /^TJ[A-Z]{2,3}$/.test(item)) ?? "TJSP";
  const conector = CONECTORES.find((item) => item.chave === `${sistema}:${sigla}`);
  if (!conector) throw new Error(`Este robô ainda não atende o ${sistema} do ${sigla}. Atende: ${CONECTORES.map((item) => item.chave).join(", ")}.`);
  return conector;
}

const argumentos = process.argv.slice(2);
const modo = argumentos.includes("--login")
  ? "login"
  : argumentos.includes("--provar")
    ? "provar"
    : argumentos.includes("--inspecionar")
    ? "inspecionar"
    : argumentos.includes("--mapear")
      ? "mapear"
      : argumentos.includes("--uma-vez")
        ? "uma-vez"
        : "continuo";

function registrar(mensagem: string): void {
  console.log(`[${new Date().toLocaleTimeString("pt-BR")}] ${mensagem}`);
}

// Uma espera esquecida num conector (ex.: waitForResponse que venceu depois de o pedido já ter falhado) não pode
// derrubar o robô no meio de outro pedido: vira aviso no log, só a primeira linha (sem o "Call log" do Playwright).
process.on("unhandledRejection", (erro) => {
  registrar(`Aviso: erro solto ignorado (${erro instanceof Error ? erro.message.split("\n")[0] : String(erro).split("\n")[0]}).`);
});

/** Só a primeira linha, sem o "Call log" do Playwright (que pode citar o que foi digitado na tela). */
function mensagemLimpa(erro: unknown): string {
  if (erro instanceof FalhaDoConector) return erro.message;
  const texto = erro instanceof Error ? erro.message : String(erro);
  return `Falha inesperada no robô: ${texto.split("\n")[0].slice(0, 300)}`;
}

/** Carrega o certificado em arquivo, se houver, e avisa do vencimento. Não registra nada do conteúdo. */
async function carregarCertificado(config: Config): Promise<CertificadoCliente | null> {
  const certificado = await lerCertificado(config.certificado);
  if (!certificado) return null;
  const dias = diasParaVencer(certificado.validoAte);
  registrar(`Certificado em arquivo carregado (${certificado.origem}), apresentado só a ${certificado.origens.join(", ")}.`);
  if (dias !== null && dias < 0) registrar(`ATENÇÃO: o certificado venceu em ${certificado.validoAte.slice(0, 10)}. Envie o novo pelo painel.`);
  else if (dias !== null && dias <= 30) registrar(`ATENÇÃO: o certificado vence em ${dias} dia${dias === 1 ? "" : "s"} (${certificado.validoAte.slice(0, 10)}).`);
  return certificado;
}

async function principal(): Promise<void> {
  const config = lerConfig();
  CONECTORES = conectoresDoRobo(config);
  // O mapear confere os argumentos antes de abrir o navegador, e não divide o Chrome com o robô ligado.
  const pedidoDeMapa = modo === "mapear" ? lerPedidoDeMapa(argumentos) : null;
  if (typeof pedidoDeMapa === "string") throw new Error(pedidoDeMapa);
  if (pedidoDeMapa && (await navegadorDoRoboAberto(config))) {
    throw new Error(
      "O Chrome do robô já está aberto (o robô está rodando em outro terminal). Pare o robô com Ctrl+C na aba dele antes de mapear e ligue de novo depois: os dois usariam a mesma janela."
    );
  }
  const fila = new Fila(config);
  // Sem certificado válido (o painel ainda não enviou, ou a senha não abre), o robô sobe assim mesmo: o login por
  // certificado fica com a pessoa e ele adota o certificado quando um válido chegar.
  let certificado = await carregarCertificado(config).catch((erro) => {
    if (!(erro instanceof FalhaDoCertificado)) throw erro;
    registrar(`Certificado em arquivo indisponível: ${erro.message} O robô segue sem ele.`);
    return null;
  });
  let assinaturaDoCertificado = certificado?.assinatura ?? (await assinaturaDaFonte(config.certificado));
  // Null quando o robô fechou o navegador com a fila parada (navegador-parado.ts): reabre no próximo pedido.
  let navegador: Navegador | null = await abrirNavegador(config, certificado);
  let encerrando = false;
  const encerrar = async () => {
    if (encerrando) return;
    encerrando = true;
    registrar("Encerrando o robô.");
    await navegador?.fechar();
    process.exit(0);
  };

  /** O navegador aberto (os modos de linha de comando e o pedido em curso sempre têm um). */
  function navegadorAtual(): Navegador {
    if (!navegador) throw new FalhaDoConector("O navegador do robô está fechado.");
    return navegador;
  }

  /** Reabre o navegador que o robô fechou com a fila parada. */
  async function reabrirSeFechado(): Promise<void> {
    if (navegador) return;
    registrar("Pedido na fila: reabrindo o navegador.");
    navegador = await abrirNavegador(config, certificado);
  }

  /**
   * O painel trocou o certificado? Confere entre um pedido e outro (é só ler um arquivo pequeno). Com um
   * certificado novo e válido, o robô fecha o navegador e reabre com ele; com um inválido, segue com o anterior.
   */
  async function conferirTrocaDoCertificado(): Promise<void> {
    if (!config.certificado.pfx && !config.certificado.pasta) return;
    const assinatura = await assinaturaDaFonte(config.certificado).catch(() => assinaturaDoCertificado);
    if (assinatura === assinaturaDoCertificado) return;
    assinaturaDoCertificado = assinatura;
    try {
      const novo = await carregarCertificado(config);
      if (!navegador) {
        // Fechado com a fila parada: o certificado novo vale quando ele reabrir.
        certificado = novo;
        registrar("Certificado novo: vale quando o navegador reabrir.");
        return;
      }
      registrar("Certificado novo: reabrindo o navegador com ele.");
      await navegador.fechar();
      certificado = novo;
      navegador = await abrirNavegador(config, certificado);
    } catch (erro) {
      registrar(`O certificado novo não foi aceito (${erro instanceof FalhaDoCertificado ? erro.message : mensagemLimpa(erro)}). O robô segue com o anterior.`);
    }
  }
  process.on("SIGINT", () => void encerrar());
  process.on("SIGTERM", () => void encerrar());

  function ambientePara(pedido: Pedido | null): Ambiente {
    const { contexto, pagina } = navegadorAtual();
    let ultimoSinalDeVida = Date.now();
    return {
      config,
      contexto,
      pagina,
      registrar,
      diagnostico: (alvo: Page, etapa: string) => guardarDiagnostico(config, alvo, etapa),
      async sinalDeVida() {
        if (!pedido || Date.now() - ultimoSinalDeVida < 60_000) return;
        ultimoSinalDeVida = Date.now();
        try {
          await fila.seguir(pedido.id);
        } catch (erro) {
          // Cancelado na ficha: larga o download. Falha de rede não derruba o download (o próximo sinal tenta de novo).
          if (erro instanceof PedidoEncerrado) throw erro;
          registrar(`Sinal de vida ao ORQESTRAI falhou: ${mensagemLimpa(erro)}`);
        }
      },
      async aguardarPessoa(motivo, instrucao, resolvido) {
        if (config.esperaPessoaMs <= 0) {
          // Ninguém vai resolver por aqui (sem janela, ou ESPERA_PESSOA_MINUTOS=0): marca o motivo e larga o pedido na
          // hora, para a fila seguir. O ORQESTRAI tira o pedido da fila depois de algumas tentativas.
          registrar(`Precisaria de uma pessoa (${motivo}): ${instrucao} Sem espera configurada: o pedido fica aguardando pessoa e o robô segue.`);
          if (pedido) await fila.aguardarPessoa(pedido.id, motivo);
          throw new EsperaEsgotada(`O ${motivo === "segundo_fator" ? "código de verificação" : motivo} precisa de uma pessoa e o robô não espera (ESPERA_PESSOA_MINUTOS=0 ou sem janela).`);
        }
        registrar(`>>> PRECISA DE UMA PESSOA: ${instrucao}`);
        if (config.telaRemotaUrl) registrar(`Tela do robô: ${config.telaRemotaUrl}`);
        process.stdout.write("\u0007");
        if (pedido) await fila.aguardarPessoa(pedido.id, motivo);
        const limite = Date.now() + config.esperaPessoaMs;
        let ultimoSinal = Date.now();
        while (Date.now() < limite) {
          await dormir(2_000);
          if (await resolvido().catch(() => false)) {
            if (pedido) await fila.seguir(pedido.id);
            registrar("Resolvido. O robô segue.");
            return;
          }
          // Sinal de vida a cada minuto: a ficha continua mostrando que o robô espera a pessoa.
          if (pedido && Date.now() - ultimoSinal > 60_000) {
            await fila.aguardarPessoa(pedido.id, motivo);
            ultimoSinal = Date.now();
          }
        }
        throw new EsperaEsgotada(`Ninguém concluiu a etapa (${motivo}) em ${Math.round(config.esperaPessoaMs / 60_000)} min.`);
      },
    };
  }

  if (modo === "login") {
    await conectorDaLinhaDeComando().entrar(ambientePara(null));
    registrar("Sessão do tribunal aberta e guardada no perfil do robô.");
    await navegadorAtual().fechar();
    return;
  }

  if (modo === "provar") {
    // Baixa os autos de um processo para downloads/prova-<número>.pdf, sem a fila e sem entregar ao ORQESTRAI.
    // O navegador fica aberto (a sessão do tribunal continua valendo).
    const cnj = argumentos.find((item) => lerCnj(item));
    if (!cnj) throw new Error("Informe o número do processo: npm run provar -- jusbr 0000000-00.0000.8.26.0000");
    const conector = conectorDaLinhaDeComando(cnj);
    const destino = join(config.pastas.downloads, `prova-${cnj.replace(/\D/g, "")}.pdf`);
    const pedido: Pedido = { id: "prova", processoId: "prova", cnj, sistema: conector.chave.split(":")[0], tribunal: conector.chave.split(":")[1], status: "em_andamento", segredoLiberado: false, tentativas: 1, pecasBaixadas: [] };
    const inicio = Date.now();
    const resultado = await conector.baixar(ambientePara(null), pedido, destino);
    registrar(`Prova concluída em ${Math.round((Date.now() - inicio) / 1000)} s: ${resultado?.semNovidades ? "nada novo" : `${resultado?.pecas?.length ?? 0} peças em ${destino}`}.`);
    // Sai sem fechar o navegador: a conexão com o Chrome mantinha o processo vivo.
    process.exit(0);
  }

  if (modo === "inspecionar") {
    const cnj = argumentos.find((item) => lerCnj(item));
    if (!cnj) throw new Error("Informe o número do processo: npm run inspecionar -- 0000000-00.0000.8.26.0000 (ou -- eproc 0000000-00.0000.8.26.0000)");
    try {
      await conectorDaLinhaDeComando(cnj).inspecionar?.(ambientePara(null), cnj);
    } finally {
      await navegadorAtual().fechar();
    }
    return;
  }

  if (pedidoDeMapa) {
    try {
      const ambiente = ambientePara(null);
      if (pedidoDeMapa.sistema === "dcp") await mapearDcp(ambiente, pedidoDeMapa.cnj);
      else await mapearPje(ambiente, pedidoDeMapa.cnj, pedidoDeMapa.grau);
    } finally {
      await navegadorAtual().fechar();
    }
    return;
  }

  if (config.soMalaDireta && !CONECTORES.includes(JUSBR)) throw new Error("MALA_DIRETA=so precisa do Jus.br: ROBO_CONECTORES=jusbr.");
  registrar(
    config.soMalaDireta
      ? `Robô "${config.nome}" só da Mala Direta (MALA_DIRETA=so), em ${config.orqestraiUrl}. Não atende a fila de autos nem as capas do DataJud.`
      : `Robô "${config.nome}" atendendo ${CONECTORES.map((conector) => conector.chave).join(", ")} em ${config.orqestraiUrl}.`
  );
  registrar(
    config.navegadorParadoMs > 0
      ? `Com a fila parada por ${Math.round(config.navegadorParadoMs / 60_000)} min, o navegador fecha e reabre no próximo pedido (NAVEGADOR_FECHAR_PARADO_MINUTOS).`
      : "O navegador fica aberto com a fila parada (NAVEGADOR_FECHAR_PARADO_MINUTOS)."
  );
  // Desde quando a fila está vazia (null com pedido em curso): conta para fechar o navegador parado.
  let paradoDesde: number | null = null;
  // Conectores que esperaram uma pessoa em vão: ficam fora da fila deste robô por um tempo (descanso.ts).
  const descansos = new Descansos();
  // Com a fila de autos vazia, o robô completa a capa dos processos pelo DataJud, um por vez.
  let proximaCapa = 0;
  let capasFeitas = 0;
  async function completarUmaCapa(): Promise<number> {
    try {
      const capa = await fila.proximaCapa();
      if (capa.nada) return Date.now() + 60 * 60_000;
      if (capa.recusado) {
        registrar("DataJud recusou por excesso de consultas: o robô espera 10 min para a próxima capa.");
        return Date.now() + 10 * 60_000;
      }
      capasFeitas += 1;
      // Uma linha a cada 10 consultas (e na última), para o terminal não encher.
      if (capasFeitas % 10 === 1 || capa.restantes === 0) {
        registrar(`Capa pelo DataJud: ${capasFeitas} consultada${capasFeitas === 1 ? "" : "s"} nesta execução; faltam ${capa.restantes}. A última ${capa.achou ? `deixou ${capa.sugestoes} sugest${capa.sugestoes === 1 ? "ão" : "ões"}` : "não está no DataJud"}.`);
      }
      return Date.now() + config.pausaCapaMs;
    } catch (erro) {
      registrar(`Capa pelo DataJud falhou: ${mensagemLimpa(erro)}`);
      return Date.now() + 5 * 60_000;
    }
  }

  // Mala Direta (só no serviço com MALA_DIRETA=so): consulta (só lendo) no Jus.br os processos das malas diretas do
  // Orquestra (peticoes.ts). Reabre o navegador só se houver processo a consultar.
  const filaDePeticoes = new FilaDePeticoes(config);
  const sondaMalaDireta = config.sondarMalaDireta && CONECTORES.includes(JUSBR);
  if (sondaMalaDireta) registrar("Mala Direta: consulta no Jus.br (só leitura) os processos das malas em andamento (MALA_DIRETA_SONDAR=nao desliga).");
  let proximaSondagem = 0;
  let catalogoEnviadoEm = 0;
  // Um processo que a busca do Jus.br aceitou (da consulta ou do protocolo): o mapa dos tribunais renova o token com ele.
  let processoParaOToken: string | null = null;
  async function sondarMalaDireta(): Promise<number> {
    if (!descansos.ativos([JUSBR.chave], Date.now()).length) return Date.now() + 5 * 60_000;
    let itens: ProcessoParaSondar[];
    try {
      itens = await filaDePeticoes.proximos();
    } catch (erro) {
      // Orquestra sem a Mala Direta (versão antiga no ar): pergunta de novo daqui a 6 h.
      if (erro instanceof SemMalaDireta) return Date.now() + 6 * 60 * 60_000;
      registrar(`Mala Direta: não consegui pedir os processos (${mensagemLimpa(erro)}).`);
      return Date.now() + 10 * 60_000;
    }
    if (!itens.length) return Date.now() + 10 * 60_000;
    try {
      await reabrirSeFechado();
      const catalogo = Date.now() - catalogoEnviadoEm > 24 * 60 * 60_000;
      const { resultados, catalogoEnviado, digitosValidos } = await sondarPeticoes(ambientePara(null), JUSBR, filaDePeticoes, itens, catalogo);
      if (catalogoEnviado) catalogoEnviadoEm = Date.now();
      if (digitosValidos) processoParaOToken = digitosValidos;
      registrar(`Mala Direta: ${itens.length} processo(s) consultado(s) no Jus.br, só leitura (${Object.entries(resultados).map(([situacao, n]) => `${n} ${situacao}`).join(", ")}).`);
      // Pode haver mais: pede de novo na próxima volta.
      return Date.now();
    } catch (erro) {
      if (erro instanceof EsperaEsgotada) {
        descansos.descansar(JUSBR.chave, Date.now(), config.pausaAposPessoaMs);
        registrar(`Mala Direta: ${erro.message} A consulta fica para depois.`);
        return Date.now() + Math.max(config.pausaAposPessoaMs, 10 * 60_000);
      }
      registrar(`Mala Direta: a consulta falhou (${mensagemLimpa(erro)}).`);
      return Date.now() + 10 * 60_000;
    } finally {
      // O navegador acabou de trabalhar: a contagem para fechá-lo parado recomeça.
      paradoDesde = Date.now();
    }
  }

  // Mala Direta, fase 2 (protocolo.ts): o que a controladoria validou (a validação é a ordem de protocolar) passa na
  // frente dos autos, até PROTOCOLOS_POR_VOLTA processos seguidos. Fila vazia: pergunta de novo a cada 2 min.
  const PROTOCOLOS_POR_VOLTA = 10;
  const protocolaMalaDireta = config.protocolarMalaDireta && CONECTORES.includes(JUSBR);
  if (config.soMalaDireta) {
    registrar(
      protocolaMalaDireta
        ? "Mala Direta: protocola no Jus.br o que a controladoria validar (MALA_DIRETA_PROTOCOLO=nao desliga)."
        : "Mala Direta: protocolo pelo robô desligado (MALA_DIRETA_PROTOCOLO=nao)."
    );
  }
  let proximoProtocolo = 0;
  async function protocolarMalaDireta(): Promise<number> {
    if (!descansos.ativos([JUSBR.chave], Date.now()).length) return Date.now() + 5 * 60_000;
    try {
      for (let feitos = 0; feitos < PROTOCOLOS_POR_VOLTA && !encerrando; feitos += 1) {
        let pedido: ProtocoloPedido | null;
        try {
          pedido = await filaDePeticoes.proximoProtocolo();
        } catch (erro) {
          // Orquestra sem a fase 2 (versão antiga no ar): pergunta de novo daqui a 6 h.
          if (erro instanceof SemMalaDireta) return Date.now() + 6 * 60 * 60_000;
          registrar(`Mala Direta: não consegui pedir a fila de protocolo (${mensagemLimpa(erro)}).`);
          return Date.now() + 10 * 60_000;
        }
        if (!pedido) return Date.now() + 2 * 60_000;
        await reabrirSeFechado();
        const linha = await protocolarNoJusbr(ambientePara(null), JUSBR, filaDePeticoes, pedido);
        processoParaOToken = digitosDoCnj(pedido.cnj) ?? processoParaOToken;
        registrar(`Mala Direta #${pedido.numeroLote} · ${pedido.cnj}${pedido.modo === "rascunho" ? " (só o rascunho)" : ""}: ${linha}`);
      }
      // Pode haver mais: os autos têm a vez e a fila de protocolo volta na próxima volta.
      return Date.now();
    } catch (erro) {
      if (erro instanceof EsperaEsgotada) {
        descansos.descansar(JUSBR.chave, Date.now(), config.pausaAposPessoaMs);
        registrar(`Mala Direta: ${erro.message} O protocolo fica para depois.`);
        return Date.now() + Math.max(config.pausaAposPessoaMs, 10 * 60_000);
      }
      registrar(`Mala Direta: o protocolo falhou (${mensagemLimpa(erro)}).`);
      return Date.now() + 10 * 60_000;
    } finally {
      // O navegador acabou de trabalhar: a contagem para fechá-lo parado recomeça.
      if (paradoDesde !== null) paradoDesde = Date.now();
    }
  }

  // Mapa dos tribunais (tribunais-jusbr.ts, só leitura): uma vez por semana e depois de cada implantação, assim que a
  // consulta ou o protocolo passar por um processo. Vai ao Orquestra (bucket jusbr/tribunais.json).
  const SEMANA_MS = 7 * 24 * 60 * 60_000;
  let proximoMapa = 0;
  async function mapearTribunaisDoJusbr(): Promise<number> {
    if (!processoParaOToken) return Date.now() + 10 * 60_000;
    if (!descansos.ativos([JUSBR.chave], Date.now()).length) return Date.now() + 5 * 60_000;
    try {
      await reabrirSeFechado();
      const mapa = await mapearTribunais(ambientePara(null), JUSBR, processoParaOToken);
      await filaDePeticoes.gravarMapa(mapa);
      const lidos = mapa.tribunais.filter((t) => t.status === 200).length;
      registrar(`Mala Direta: mapa dos tribunais no Jus.br enviado ao Orquestra (${lidos} de ${mapa.tribunais.length} tribunais lidos, só leitura).`);
      return Date.now() + SEMANA_MS;
    } catch (erro) {
      if (erro instanceof EsperaEsgotada) descansos.descansar(JUSBR.chave, Date.now(), config.pausaAposPessoaMs);
      registrar(`Mala Direta: o mapa dos tribunais falhou (${mensagemLimpa(erro)}). Tento de novo em 6 h.`);
      return Date.now() + 6 * 60 * 60_000;
    } finally {
      paradoDesde = Date.now();
    }
  }

  while (!encerrando) {
    await conferirTrocaDoCertificado();
    if (protocolaMalaDireta && Date.now() >= proximoProtocolo) proximoProtocolo = await protocolarMalaDireta();
    let pedido: Pedido | null = null;
    const pedir = descansos.ativos(CONECTORES.map((conector) => conector.chave), Date.now());
    try {
      // O serviço da Mala Direta não pega autos: eles ficam com o robô de autos.
      if (pedir.length && !config.soMalaDireta) pedido = await fila.proximo(pedir);
    } catch (erro) {
      registrar(`Não consegui consultar a fila: ${mensagemLimpa(erro)}`);
    }
    // Decisão do escritório (24/11/2026): processo em segredo de justiça que o robô abre com o login do advogado é
    // processo do advogado; baixa sem esperar a liberação na ficha. SEGREDO_JUSTICA=esperar volta à regra antiga.
    if (pedido && config.segredoSempreLiberado && !pedido.segredoLiberado) pedido = { ...pedido, segredoLiberado: true };
    if (!pedido) {
      if (modo === "uma-vez") break;
      paradoDesde ??= Date.now();
      if (navegadorParadoDemais({ aberto: Boolean(navegador), paradoDesdeMs: paradoDesde, agoraMs: Date.now(), limiteMs: config.navegadorParadoMs })) {
        registrar(`Fila parada há ${Math.round((Date.now() - paradoDesde) / 60_000)} min: fechando o navegador para liberar memória. Ele reabre no próximo pedido.`);
        const aberto = navegador;
        navegador = null;
        await aberto?.fechar().catch((erro) => registrar(`O navegador não fechou direito: ${mensagemLimpa(erro)}`));
      }
      if (config.capaDataJud && !config.soMalaDireta && Date.now() >= proximaCapa) proximaCapa = await completarUmaCapa();
      if (sondaMalaDireta && Date.now() >= proximaSondagem) proximaSondagem = await sondarMalaDireta();
      if (sondaMalaDireta && Date.now() >= proximoMapa) proximoMapa = await mapearTribunaisDoJusbr();
      await dormir(config.intervaloMs);
      continue;
    }
    paradoDesde = null;

    const chave = pedido.sistema === "jusbr" ? JUSBR.chave : `${pedido.sistema}:${pedido.tribunal}`;
    const conector = CONECTORES.find((item) => item.chave === chave);
    const cnj = lerCnj(pedido.cnj);
    const destino = join(config.pastas.downloads, `${pedido.id}.pdf`);
    registrar(`Pedido ${pedido.cnj} (${pedido.tribunal}), tentativa ${pedido.tentativas}.`);
    // O conector que está trabalhando agora (o do pedido ou o da reserva): é ele que descansa se a pessoa não vier.
    let emUso = chave;
    try {
      if (!conector || !cnj) throw new FalhaDoConector(`Este robô não atende ${pedido.sistema} do ${pedido.tribunal}.`);
      // Fechado com a fila parada: reabre aqui, dentro do pedido (se não abrir, o pedido volta como erro).
      await reabrirSeFechado();
      let resultado: ResultadoDoDownload | void = undefined;
      let repassado = false;
      try {
        resultado = await conector.baixar(ambientePara(pedido), pedido, destino);
      } catch (erro) {
        // O Jus.br não trouxe os autos (tribunal ainda não integrado, documentos incompletos, instabilidade): segue
        // pelo robô do tribunal no mesmo pedido, se este robô o tiver; se não (robô só do Jus.br), repassa o pedido.
        // Reserva em descanso (esperou a pessoa em vão há pouco): repassa em vez de cair na mesma espera.
        const plano = planoDaReserva(pedido, erro, CONECTORES.filter((item) => descansos.ativos([item.chave], Date.now()).length));
        if (!plano) throw erro;
        const sistemaDaReserva = plano.reserva.split(":")[0];
        if (plano.tipo === "repassar") {
          await fila.repassar(pedido.id, plano.reserva);
          registrar(`${mensagemLimpa(erro)} Repassado ao robô do tribunal (${plano.reserva}).`);
          repassado = true;
        } else {
          registrar(`${mensagemLimpa(erro)} Seguindo pelo ${plano.reserva}.`);
          emUso = plano.reserva;
          const doTribunal = await plano.conector.baixar(ambientePara(pedido), { ...pedido, sistema: sistemaDaReserva }, destino);
          resultado = { ...(doTribunal ?? {}), sistema: doTribunal?.sistema ?? sistemaDaReserva };
        }
      }
      if (repassado) {
        // O pedido voltou à fila no sistema do tribunal: nada a entregar daqui.
      } else if (resultado?.semNovidades) {
        await fila.semNovidades(pedido.id, resultado.sistema, resultado.capa);
        registrar(`Autos de ${pedido.cnj} conferidos: nenhuma peça nova desde o último download.`);
      } else {
        registrar(resultado?.arquivos && resultado.arquivos.length > 1 ? `PDF baixado em ${resultado.arquivos.length} partes. Enviando ao ORQESTRAI.` : "PDF baixado. Enviando ao ORQESTRAI.");
        await fila.entregar(pedido.id, destino, nomeDoPdf(cnj), resultado?.pecas, resultado?.sistema, resultado?.arquivos, resultado?.capa, resultado?.restantes);
        registrar(`Autos de ${pedido.cnj} entregues${resultado?.pecas?.length ? ` (${resultado.pecas.length} peças)` : ""}. A leitura pela IA segue no ORQESTRAI.`);
        if (resultado?.restantes) registrar(`Faltam ${resultado.restantes} documentos de ${pedido.cnj}: voltaram ao fim da fila num pedido novo.`);
      }
    } catch (erro) {
      const migradoPara = repasseDoMigrado(erro);
      if (erro instanceof PedidoEncerrado) {
        registrar(`Pedido ${pedido.cnj} saiu da fila (cancelado ou encerrado na ficha).`);
      } else if (migradoPara) {
        // O PJe ou o DCP disseram que o processo migrou para o eproc, que este robô não atende: o robô do eproc o pega.
        try {
          await fila.repassar(pedido.id, migradoPara);
          registrar(`${mensagemLimpa(erro)} Repassado ao robô do eproc (${migradoPara}).`);
        } catch (falha) {
          if (!(falha instanceof PedidoEncerrado)) {
            registrar(`${pedido.cnj}: ${mensagemLimpa(erro)} O repasse ao ${migradoPara} falhou: ${mensagemLimpa(falha)}`);
            await fila.erro(pedido.id, mensagemLimpa(erro)).catch(() => undefined);
          }
        }
      } else if (erro instanceof SegredoDeJustica) {
        registrar(`${pedido.cnj}: segredo de justiça sem liberação. O pedido espera a decisão de uma pessoa na ficha.`);
        await fila.aguardarPessoa(pedido.id, "segredo_justica").catch(() => undefined);
      } else if (erro instanceof EsperaEsgotada) {
        descansos.descansar(emUso, Date.now(), config.pausaAposPessoaMs);
        const pausa = descansos.minutosRestantes(emUso, Date.now());
        registrar(
          `${erro.message} O pedido continua aguardando pessoa${pausa ? `; o robô deixa o ${emUso} de lado por ${pausa} min e segue com os outros pedidos` : "; o robô tenta de novo adiante"}.`
        );
      } else {
        const mensagem = mensagemLimpa(erro);
        registrar(`${pedido.cnj}: ${mensagem}`);
        await fila.erro(pedido.id, mensagem).catch((falha) => registrar(`Não consegui registrar o erro no ORQESTRAI: ${mensagemLimpa(falha)}`));
      }
    } finally {
      // O PDF não fica nesta máquina: ou subiu ao bucket privado, ou é descartado.
      await rm(destino, { force: true }).catch(() => undefined);
      // Partes de um PDF grande ("<pedido>-parteN.pdf") também saem.
      for (const nome of await readdir(config.pastas.downloads).catch(() => [] as string[])) {
        if (nome.startsWith(`${pedido.id}-parte`)) await rm(join(config.pastas.downloads, nome), { force: true }).catch(() => undefined);
      }
    }
    if (!encerrando) await dormir(config.pausaEntrePedidosMs);
  }
  await navegador?.fechar();
}

principal().catch((erro) => {
  console.error(mensagemLimpa(erro));
  process.exit(1);
});
