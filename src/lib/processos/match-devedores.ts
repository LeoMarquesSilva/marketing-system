import { confrontarEnderecos, enderecosDasCitacoes, enderecosDosDevedores, type EnderecoDaFonte, type LinhaDoConfronto } from "./enderecos-confronto";
import { MEIOS_CITACAO, situacaoDaCitacao, type Citacao, type SituacaoCitacao } from "./rec-credito";
import type { Endereco } from "./types";

/**
 * Match dos devedores entre os processos da Rec. Crédito (item 6): o mesmo devedor (mesma pessoa ou mesmo CPF/CNPJ)
 * em vários processos. Se ele já foi citado num processo, o endereço e a data viram pista para os outros processos dele
 * que ainda não tiveram citação. Sem servidor, para a tela de match, a carteira e os testes.
 */

export interface DevedorDoProcesso {
  pessoaId: string;
  nome: string;
  documento: string | null;
  enderecos: Endereco[];
}

export interface ProcessoParaMatch {
  id: string;
  cnj: string | null;
  ci: string | null;
  grupoCliente: string | null;
  cliente: string | null;
  encerrado: boolean;
  devedores: DevedorDoProcesso[];
  citacoes: Pick<Citacao, "endereco" | "resultado" | "tentativaEm" | "meio">[];
}

export interface ProcessoNoMatch {
  id: string;
  cnj: string | null;
  ci: string | null;
  grupoCliente: string | null;
  cliente: string | null;
  encerrado: boolean;
  citacao: SituacaoCitacao;
  /** Outros devedores no mesmo processo (a citação do processo não diz qual deles foi citado). */
  outrosDevedores: number;
}

/** Uma citação positiva do devedor num processo: o que serve de pista para os outros. */
export interface CitacaoPositiva {
  processoId: string;
  cnj: string | null;
  ci: string | null;
  endereco: string | null;
  data: string | null;
  meio: string;
}

export interface DevedorNoMatch {
  chave: string;
  nome: string;
  documento: string | null;
  processos: ProcessoNoMatch[];
  positivas: CitacaoPositiva[];
  /** Processos ativos do devedor ainda sem citação positiva. */
  aCitar: ProcessoNoMatch[];
  /** Citado em algum processo e com outro processo ativo ainda sem citação: a pista que a equipe quer. */
  oportunidade: boolean;
  enderecos: LinhaDoConfronto[];
}

const soDigitos = (texto: string | null) => (texto ?? "").replace(/\D/g, "");

/** O mesmo devedor: o CPF/CNPJ quando há (pessoas repetidas no cadastro), senão a pessoa. */
export function chaveDoDevedor(devedor: Pick<DevedorDoProcesso, "pessoaId" | "documento">): string {
  const documento = soDigitos(devedor.documento);
  return documento.length === 11 || documento.length === 14 ? `doc:${documento}` : `pessoa:${devedor.pessoaId}`;
}

const rotuloDoMeio = (meio: string) => MEIOS_CITACAO.find((item) => item.valor === meio)?.rotulo ?? meio;

/**
 * Junta os processos por devedor. Só entram devedores com mais de um processo (é aí que o match ajuda); as oportunidades
 * (citado num processo, outro ativo sem citação) vêm primeiro.
 */
export function montarMatch(processos: ProcessoParaMatch[], { todos = false }: { todos?: boolean } = {}): DevedorNoMatch[] {
  const porDevedor = new Map<string, { nome: string; documento: string | null; pessoas: Map<string, DevedorDoProcesso>; processos: ProcessoParaMatch[] }>();
  for (const processo of processos) {
    const vistos = new Set<string>();
    for (const devedor of processo.devedores) {
      const chave = chaveDoDevedor(devedor);
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const atual = porDevedor.get(chave) ?? { nome: devedor.nome, documento: devedor.documento, pessoas: new Map<string, DevedorDoProcesso>(), processos: [] as ProcessoParaMatch[] };
      atual.pessoas.set(devedor.pessoaId, devedor);
      atual.processos.push(processo);
      porDevedor.set(chave, atual);
    }
  }
  const devedores: DevedorNoMatch[] = [];
  for (const [chave, grupo] of porDevedor) {
    if (!todos && grupo.processos.length < 2) continue;
    const noMatch: ProcessoNoMatch[] = grupo.processos.map((processo) => ({
      id: processo.id,
      cnj: processo.cnj,
      ci: processo.ci,
      grupoCliente: processo.grupoCliente,
      cliente: processo.cliente,
      encerrado: processo.encerrado,
      citacao: situacaoDaCitacao(processo.citacoes as Citacao[]),
      outrosDevedores: new Set(processo.devedores.map(chaveDoDevedor)).size - 1,
    }));
    const positivas: CitacaoPositiva[] = grupo.processos.flatMap((processo) =>
      processo.citacoes
        .filter((citacao) => citacao.resultado === "positiva")
        .map((citacao) => ({ processoId: processo.id, cnj: processo.cnj, ci: processo.ci, endereco: citacao.endereco?.trim() || null, data: citacao.tentativaEm, meio: rotuloDoMeio(citacao.meio) }))
    );
    positivas.sort((a, b) => (b.data ?? "").localeCompare(a.data ?? ""));
    const aCitar = noMatch.filter((processo) => !processo.encerrado && processo.citacao !== "positiva");
    // Os endereços: o cadastro de cada pessoa do devedor (uma vez só) e as tentativas de citação de todos os processos.
    const fontes: EnderecoDaFonte[] = [
      ...enderecosDosDevedores([...grupo.pessoas.values()].map((pessoa) => ({ papel: "parte" as const, polo: "passivo" as const, devedor: true, nome: pessoa.nome, enderecos: pessoa.enderecos }))),
      ...grupo.processos.flatMap((processo) => enderecosDasCitacoes(processo.citacoes, { id: processo.id, cnj: processo.cnj, ci: processo.ci })),
    ];
    devedores.push({
      chave,
      nome: grupo.nome,
      documento: grupo.documento,
      processos: noMatch.sort((a, b) => Number(a.citacao === "positiva") - Number(b.citacao === "positiva") || Number(a.encerrado) - Number(b.encerrado)),
      positivas,
      aCitar,
      oportunidade: positivas.length > 0 && aCitar.length > 0,
      enderecos: confrontarEnderecos(fontes),
    });
  }
  return devedores.sort((a, b) => Number(b.oportunidade) - Number(a.oportunidade) || b.aCitar.length - a.aCitar.length || b.processos.length - a.processos.length || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** As citações positivas do(s) devedor(es) do processo em OUTROS processos, para o processo que ainda não foi citado. */
export function citadoEmOutrosProcessos(devedores: DevedorNoMatch[], processoId: string): CitacaoPositiva[] {
  const vistas = new Set<string>();
  const resultado: CitacaoPositiva[] = [];
  for (const devedor of devedores) {
    if (!devedor.aCitar.some((processo) => processo.id === processoId)) continue;
    for (const positiva of devedor.positivas) {
      const chave = `${positiva.processoId}|${positiva.data}|${positiva.endereco}`;
      if (positiva.processoId === processoId || vistas.has(chave)) continue;
      vistas.add(chave);
      resultado.push(positiva);
    }
  }
  return resultado;
}
