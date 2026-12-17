import "server-only";

import { temLinhaNaFila, type EnvioDaLinha } from "@/lib/processos/entrada-robo";
import { sama } from "@/lib/vistagem/sama";
import { admin } from "@/lib/vistagem/server";
import { avisosDeFalha, partesQueFaltaram, processoDaFila, type ErroDeRobo } from "./erros";
import { impressao, PREFIXO_DA_ROTINA, semNumeros } from "./impressao";

/**
 * Onde cada robô e cada rotina guarda o próprio erro. Robô novo: acrescente a fonte aqui; rotina do Orquestra sem tabela
 * própria: chame `registrarFalhaDaRotina`.
 */

const LIMITE = 1000;
/** O disparo se repete de minuto em minuto: com estas tentativas, não foi só uma queda rápida. */
const TENTATIVAS_PRESA = 5;
/** O que a Fênix anota e não é falha dela: a pessoa não pôs o link (já é avisada no Teams) ou não havia o que fazer. */
const NAO_E_ERRO_DA_FENIX = /^(Sem o link da pasta da peça|Não achei uma tarefa REVISAR aberta)/i;

export type LinhaDaFonte = Record<string, unknown>;
type Consulta = PromiseLike<{ data: unknown; error: { message: string } | null }>;

const texto = (valor: unknown): string | null => (valor === null || valor === undefined || valor === "" ? null : String(valor));

export const ROBO_POR_OPERACAO: Record<string, string> = {
  criar: "Agendamento no VIOS",
  cancelar: "Cancelamento de tarefa no VIOS",
  prorrogar: "Prorrogação no VIOS",
  redistribuir: "Redistribuição no VIOS",
  abrir_pasta: "Abertura de pasta no VIOS",
  abrir_atendimento: "Abertura de atendimento no VIOS",
  sintese: "Atualização da síntese no VIOS",
};

interface Fonte {
  nome: string;
  consulta: (desde: string) => Consulta;
  erros: (linha: LinhaDaFonte) => ErroDeRobo[];
}

const um = (robo: string, chave: string, linha: LinhaDaFonte, campos: { processo?: unknown; erro: unknown; em: unknown }): ErroDeRobo[] => [
  { chave: `${chave}:${texto(linha.id)}`, robo, processo: texto(campos.processo), erro: texto(campos.erro) ?? "Erro sem descrição.", em: texto(campos.em) },
];

export const FONTES: Fonte[] = [
  {
    nome: "fila do VIOS",
    consulta: (desde) =>
      sama().from("vios_agendamentos").select("id, operacao, pasta, erro, tentativas, atualizado_em").eq("status", "erro").eq("simular", false).gte("atualizado_em", desde).order("atualizado_em", { ascending: false }).limit(LIMITE),
    erros: (linha) => {
      // Cancelado pelo próprio Orquestra (a publicação voltou para a Conferência): não é erro.
      if (/^Cancelado antes de o robô/i.test(String(linha.erro ?? ""))) return [];
      const robo = ROBO_POR_OPERACAO[String(linha.operacao)] ?? `VIOS (${linha.operacao})`;
      return [{ chave: `vios:${linha.id}:${linha.tentativas ?? 0}`, robo, processo: processoDaFila(texto(linha.pasta)), erro: texto(linha.erro) ?? "Erro sem descrição.", em: texto(linha.atualizado_em) }];
    },
  },
  {
    // O robô não aceita o pedido: ele volta para a fila e a tentativa se repete, sem nunca virar erro.
    nome: "fila do VIOS que não anda",
    consulta: (desde) =>
      sama()
        .from("vios_agendamentos")
        .select("id, operacao, pasta, erro, tentativas, atualizado_em")
        .eq("simular", false)
        .not("status", "in", "(concluido,erro,cancelado)")
        .ilike("erro", "RPA %")
        .gte("tentativas", TENTATIVAS_PRESA)
        .gte("atualizado_em", desde)
        .limit(LIMITE),
    erros: (linha) => [
      {
        chave: `fila-presa:${linha.id}`,
        robo: ROBO_POR_OPERACAO[String(linha.operacao)] ?? `VIOS (${linha.operacao})`,
        processo: processoDaFila(texto(linha.pasta)),
        erro: "O robô não está aceitando o pedido: ele está preso na fila e continua tentando.",
        em: texto(linha.atualizado_em),
      },
    ],
  },
  {
    // Terminou, mas deixou algo por fazer. O lançamento da Vistagem fica de fora: o Check já avisa a divergência dele.
    nome: "avisos do robô do VIOS",
    consulta: (desde) =>
      sama()
        .from("vios_agendamentos")
        .select("id, operacao, pasta, atualizado_em, avisos:resultado->avisos, ci:resultado->>ci_pasta")
        .eq("status", "concluido")
        .eq("simular", false)
        .or("operacao.neq.criar,origem_sistema.not.is.null,reuniao_id.not.is.null")
        .gte("atualizado_em", desde)
        .order("atualizado_em", { ascending: false })
        .limit(LIMITE),
    erros: (linha) => {
      const robo = ROBO_POR_OPERACAO[String(linha.operacao)] ?? `VIOS (${linha.operacao})`;
      const falhas = avisosDeFalha(linha.avisos);
      const partes = linha.operacao === "abrir_pasta" ? partesQueFaltaram(falhas, texto(linha.ci)) : { erro: null, daParte: [], outros: falhas };
      const falha = (aviso: string, situacao: string, erro: string): ErroDeRobo => ({
        chave: `vios-aviso:${linha.id}:${impressao(aviso)}`,
        robo: `${robo}: ${situacao}`,
        processo: processoDaFila(texto(linha.pasta)),
        erro,
        em: texto(linha.atualizado_em),
      });
      return [
        // A chave é a do primeiro aviso: o que já saiu no grupo, um por parte, não sai de novo.
        ...(partes.erro ? [falha(partes.daParte[0], "pasta aberta, faltaram partes", partes.erro)] : []),
        ...partes.outros.map((aviso) => falha(aviso, "terminou com falha", aviso)),
      ];
    },
  },
  {
    // A tarefa que nem chegou à fila do VIOS (as da fila já saem acima).
    nome: "envio da Conferência ao robô",
    consulta: (desde) =>
      admin()
        .from("vistagem_agendamentos")
        .select("id, publicacao_id, envio_erro, envio_atualizado_em, publicacao:vistagem_publicacoes(numero_processo)")
        .eq("envio_status", "erro")
        .is("sama_agendamento_id", null)
        .gte("envio_atualizado_em", desde)
        .limit(LIMITE),
    erros: (linha) => [
      {
        chave: `envio:${linha.id}:${texto(linha.envio_atualizado_em)}`,
        robo: "Envio do agendamento ao robô",
        processo: texto((linha.publicacao as { numero_processo?: string } | null)?.numero_processo),
        erro: texto(linha.envio_erro) ?? "Erro sem descrição.",
        em: texto(linha.envio_atualizado_em),
      },
    ],
  },
  {
    // A linha que nem chegou à fila do VIOS, ou que a pasta abriu e os prazos ficaram para trás.
    nome: "Entrada de clientes",
    consulta: (desde) => admin().from("proc_entrada_itens").select("id, cnj, envio").eq("envio->>situacao", "erro").gte("envio->>enviadoEm", desde).limit(LIMITE),
    erros: (linha) => {
      const envio = linha.envio as EnvioDaLinha;
      // Com pedido na Central é de antes de 16/12/2026; com linha na fila, o erro já sai acima.
      if (envio.pedidoId || (temLinhaNaFila(envio) && !envio.prazosForaDaFila)) return [];
      return [{ chave: `entrada:${linha.id}:${envio.enviadoEm}`, robo: "Entrada de clientes, envio ao robô", processo: processoDaFila(texto(linha.cnj)), erro: texto(envio.erro) ?? "Erro sem descrição.", em: texto(envio.enviadoEm) }];
    },
  },
  {
    nome: "Fênix",
    consulta: (desde) => sama().from("vios_revisoes_envio").select("id, processo, erro, tentativas, atualizado_em").or("status.eq.erro,erro.not.is.null").gte("atualizado_em", desde).order("atualizado_em", { ascending: false }).limit(LIMITE),
    erros: (linha) => {
      const erro = texto(linha.erro) ?? "Erro sem descrição.";
      if (NAO_E_ERRO_DA_FENIX.test(erro)) return [];
      return [{ chave: `fenix:${linha.id}:${linha.tentativas ?? 0}`, robo: "Fênix, revisor de peças", processo: processoDaFila(texto(linha.processo)), erro, em: texto(linha.atualizado_em) }];
    },
  },
  {
    nome: "Fênix, aviso no Teams",
    consulta: (desde) =>
      sama()
        .from("vios_revisoes_envio")
        .select("id, processo, atualizado_em, aviso:resultado->aviso, avisoDoRobo:resultado->rpa->aviso")
        .or("resultado->aviso->>ok.eq.false,resultado->rpa->aviso->>ok.eq.false")
        .gte("atualizado_em", desde)
        .limit(LIMITE),
    erros: (linha) =>
      [linha.aviso, linha.avisoDoRobo]
        .filter((aviso): aviso is { ok: boolean; erro?: string } => (aviso as { ok?: boolean } | null)?.ok === false)
        .slice(0, 1)
        // Sem responsável na tarefa não há a quem avisar: não é falha.
        .filter((aviso) => !/não tem responsável/i.test(aviso.erro ?? ""))
        .map((aviso) => ({ chave: `fenix-aviso:${linha.id}`, robo: "Fênix, aviso no Teams", processo: processoDaFila(texto(linha.processo)), erro: `O aviso da peça não saiu no Teams. ${aviso.erro ?? ""}`.trim(), em: texto(linha.atualizado_em) })),
  },
  {
    nome: "Outlook do SAMA",
    consulta: (desde) => sama().from("outlook_sync_logs").select("id, mensagem_erro, sincronizado_em").eq("status", "ERRO").gte("sincronizado_em", desde).limit(LIMITE),
    erros: (linha) => um("Agenda do Outlook no SAMA", "outlook", linha, { erro: linha.mensagem_erro, em: linha.sincronizado_em }),
  },
  {
    nome: "download dos autos",
    consulta: (desde) => admin().from("proc_autos_pedidos").select("id, cnj, erro, tentativas, atualizado_em").eq("status", "erro").gte("atualizado_em", desde).order("atualizado_em", { ascending: false }).limit(LIMITE),
    erros: (linha) => [{ chave: `autos:${linha.id}:${linha.tentativas ?? 0}`, robo: "Download dos autos", processo: processoDaFila(texto(linha.cnj)), erro: texto(linha.erro) ?? "Erro sem descrição.", em: texto(linha.atualizado_em) }],
  },
  {
    // Cada tentativa de protocolo e cada comprovante têm uma linha no histórico.
    nome: "Mala Direta, protocolo",
    consulta: (desde) =>
      admin().from("mala_direta_historico").select("id, acao, detalhe, em").in("acao", ["Protocolo com erro", "Protocolo não começou", "Protocolo pelo robô", "Rascunho montado no Jus.br", "Comprovante não foi ao SharePoint"]).gte("em", desde).limit(LIMITE),
    erros: (linha) => {
      const detalhe = texto(linha.detalhe) ?? "";
      const base = { chave: `mala:${linha.id}`, robo: "Mala Direta, protocolo", processo: processoDaFila(detalhe), em: texto(linha.em) };
      if (linha.acao === "Protocolo pelo robô") return detalhe.includes("(sem o recibo)") ? [{ ...base, erro: "Protocolada, mas o robô não baixou o recibo: baixe à mão no portal." }] : [];
      if (linha.acao === "Rascunho montado no Jus.br") {
        // Sem motivo depois do texto de sempre, o rascunho foi o que a pessoa pediu.
        const motivo = detalhe.split("protocolar no portal.")[1]?.trim();
        return motivo ? [{ ...base, erro: `A petição parou em rascunho no portal: ${motivo}` }] : [];
      }
      if (linha.acao === "Comprovante não foi ao SharePoint") return [{ ...base, erro: `Comprovante não foi ao SharePoint: ${detalhe || "erro ao enviar"}` }];
      return [{ ...base, erro: detalhe || String(linha.acao) }];
    },
  },
  {
    nome: "Mala Direta, peças",
    consulta: (desde) =>
      admin().from("mala_direta_itens").select("id, cnj, peca_erro, sharepoint_erro, atualizado_em").or("peca_erro.not.is.null,sharepoint_erro.not.is.null").gte("atualizado_em", desde).limit(LIMITE),
    erros: (linha) =>
      (["peca_erro", "sharepoint_erro"] as const).flatMap((campo) =>
        linha[campo] ? [{ chave: `mala:${linha.id}:${campo}:${impressao(linha[campo])}`, robo: campo === "peca_erro" ? "Mala Direta, geração da peça" : "Mala Direta, arquivo no SharePoint", processo: processoDaFila(texto(linha.cnj)), erro: String(linha[campo]), em: texto(linha.atualizado_em) }] : []
      ),
  },
  {
    nome: "Mala Direta, consulta ao Jus.br",
    consulta: (desde) =>
      admin().from("mala_direta_itens").select("id, cnj, jusbr_situacao, jusbr_sondagem, jusbr_sondado_em, referencia, referencia_em").or(`and(jusbr_situacao.eq.erro,jusbr_sondado_em.gte.${desde}),and(referencia->>situacao.eq.erro,referencia_em.gte.${desde})`).limit(LIMITE),
    erros: (linha) => {
      const processo = processoDaFila(texto(linha.cnj));
      const mensagem = (valor: unknown) => texto((valor as { mensagem?: string } | null)?.mensagem);
      const sondagem = linha.jusbr_situacao === "erro" && linha.jusbr_sondado_em ? [{ chave: `jusbr:${linha.id}:${linha.jusbr_sondado_em}`, robo: "Mala Direta, consulta ao Jus.br", processo, erro: mensagem(linha.jusbr_sondagem) ?? "O robô não conseguiu consultar o processo no Jus.br.", em: texto(linha.jusbr_sondado_em) }] : [];
      const referencia = linha.referencia as { situacao?: string } | null;
      if (referencia?.situacao !== "erro" || !linha.referencia_em) return sondagem;
      return [...sondagem, { chave: `renuncia:${linha.id}:${linha.referencia_em}`, robo: "Mala Direta, busca da última renúncia", processo, erro: mensagem(referencia) ?? "O robô não conseguiu procurar a última renúncia.", em: texto(linha.referencia_em) }];
    },
  },
  {
    nome: "Mala Direta, pasta no SharePoint",
    consulta: (desde) => admin().from("mala_direta_lotes").select("id, sharepoint_erro, atualizado_em").not("sharepoint_erro", "is", null).gte("atualizado_em", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `mala-lote:${linha.id}:${impressao(linha.sharepoint_erro)}`, robo: "Mala Direta, pasta no SharePoint", processo: null, erro: String(linha.sharepoint_erro), em: texto(linha.atualizado_em) }],
  },
  {
    nome: "leitura dos autos pela IA",
    consulta: (desde) => admin().from("proc_documentos").select("id, leitura_erro, leitura_iniciada_em, processo:proc_processos(cnj)").eq("leitura_status", "erro").gte("leitura_iniciada_em", desde).limit(LIMITE),
    erros: (linha) => [
      {
        chave: `leitura:${linha.id}:${texto(linha.leitura_iniciada_em)}`,
        robo: "Leitura dos autos pela IA",
        processo: processoDaFila((linha.processo as { cnj?: string } | null)?.cnj),
        erro: texto(linha.leitura_erro) ?? "Erro sem descrição.",
        em: texto(linha.leitura_iniciada_em),
      },
    ],
  },
  {
    nome: "Pauta, leitura do PJe",
    consulta: (desde) => admin().from("aud_leituras").select("id, fonte, tribunal, erro, iniciada_em").not("erro", "is", null).gte("iniciada_em", desde).limit(LIMITE),
    erros: (linha) => um("Pauta de Audiências", "pauta", linha, { processo: [texto(linha.fonte)?.toUpperCase(), texto(linha.tribunal)].filter(Boolean).join(" "), erro: linha.erro, em: linha.iniciada_em }),
  },
  {
    nome: "Pauta, convites",
    consulta: (desde) => admin().from("aud_convites").select("id, erro, versao, updated_at").not("erro", "is", null).gte("updated_at", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `convite:${linha.id}:${linha.versao ?? 0}`, robo: "Pauta de Audiências, convite do Outlook", processo: null, erro: String(linha.erro), em: texto(linha.updated_at) }],
  },
  {
    nome: "Pauta, avisos",
    consulta: (desde) => admin().from("aud_avisos").select("id, erro, criado_em").not("erro", "is", null).gte("criado_em", desde).limit(LIMITE),
    erros: (linha) => um("Pauta de Audiências, aviso no WhatsApp", "aviso-pauta", linha, { erro: linha.erro, em: linha.criado_em }),
  },
  {
    nome: "busca no DJEN",
    consulta: (desde) => admin().from("vistagem_djen_buscas").select("id, erro, executada_em").not("erro", "is", null).gte("executada_em", desde).limit(LIMITE),
    erros: (linha) => um("Busca no DJEN", "djen", linha, { erro: linha.erro, em: linha.executada_em }),
  },
  {
    nome: "arquivo da Kurier",
    consulta: (desde) => admin().from("vistagem_kurier_arquivos").select("id, nome_arquivo, erro, updated_at").eq("status", "erro").gte("updated_at", desde).limit(LIMITE),
    erros: (linha) => um("Importação da Kurier", "kurier", linha, { processo: linha.nome_arquivo, erro: linha.erro, em: linha.updated_at }),
  },
  {
    nome: "Central do SharePoint",
    consulta: (desde) => admin().from("vistagem_publicacoes").select("id, numero_processo, central_erro, central_tentativa_em").not("central_erro", "is", null).gte("central_tentativa_em", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `central:${linha.id}:${impressao(linha.central_erro)}`, robo: "Envio para a Central do SharePoint", processo: texto(linha.numero_processo), erro: String(linha.central_erro), em: texto(linha.central_tentativa_em) }],
  },
  {
    // Uma linha só, regravada a cada leitura: o mesmo erro sai uma vez por dia.
    nome: "leitura da Central do SharePoint",
    consulta: () => admin().from("pastas_central").select("id, erro, lida_em").not("erro", "is", null).limit(1),
    erros: (linha) => [{ chave: `central-leitura:${String(linha.lida_em).slice(0, 10)}:${impressao(semNumeros(linha.erro))}`, robo: "Leitura da Central do SharePoint", processo: null, erro: String(linha.erro), em: texto(linha.lida_em) }],
  },
  {
    nome: "pedido de pasta na Central do SharePoint",
    consulta: (desde) => admin().from("pastas_solicitacoes").select("id, processo, sharepoint_erro, atualizado_em").not("sharepoint_erro", "is", null).gte("atualizado_em", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `pasta-sharepoint:${linha.id}:${impressao(linha.sharepoint_erro)}`, robo: "Pedido de pasta na Central do SharePoint", processo: processoDaFila(texto(linha.processo)), erro: String(linha.sharepoint_erro), em: texto(linha.atualizado_em) }],
  },
  {
    nome: "Controle Processual",
    consulta: (desde) => admin().from("proc_sync_execucoes").select("id, origem, erro, iniciado_em").eq("status", "erro").gte("iniciado_em", desde).limit(LIMITE),
    erros: (linha) => um("Atualização do Controle Processual", "processos", linha, { erro: linha.erro, em: linha.iniciado_em }),
  },
  {
    nome: "correções no VIOS",
    consulta: (desde) => admin().from("proc_vios_envios").select("id, ci, erro, atualizado_em").eq("status", "erro").eq("simulado", false).gte("atualizado_em", desde).limit(LIMITE),
    erros: (linha) => [{ chave: `proc-vios:${linha.id}:${impressao(linha.erro)}`, robo: "Correção do processo no VIOS", processo: processoDaFila(texto(linha.ci)), erro: texto(linha.erro) ?? "Erro sem descrição.", em: texto(linha.atualizado_em) }],
  },
  {
    // As rotinas sem tabela própria registram a falha em `rotina-com-falha.ts`.
    nome: "rotinas do Orquestra",
    consulta: (desde) => admin().from("vigia_ocorrencias").select("chave, robo, detalhe, ocorrido_em").eq("tipo", "erro").like("chave", `${PREFIXO_DA_ROTINA}%`).gte("ocorrido_em", desde).limit(LIMITE),
    erros: (linha) => [{ chave: String(linha.chave), robo: texto(linha.robo) ?? "Rotina do Orquestra", processo: null, erro: texto(linha.detalhe) ?? "Erro sem descrição.", em: texto(linha.ocorrido_em) }],
  },
];
