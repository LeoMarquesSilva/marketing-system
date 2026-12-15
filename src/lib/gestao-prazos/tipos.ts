/**
 * Gestão de Prazos (14/12/2026): a planilha "FATAIS e D-1" da Insolvência. FATAIS são os Protocolar que passaram da data
 * e seguem abertos; D-1, os Protocolar com data de hoje.
 */

export type Quadro = "fatal" | "d1";

export const ROTULO_QUADRO: Record<Quadro, string> = { fatal: "Fatais", d1: "D-1" };

export interface PrazoDoDia {
  id: string;
  dia: string;
  quadro: Quadro;
  ci: string;
  dataTarefa: string;
  ciProcesso: string | null;
  cnj: string | null;
  carteira: string | null;
  tarefa: string | null;
  responsaveisProtocolo: string[];
  revisorVios: string | null;
  viosSituacao: string | null;
  viosData: string | null;
  viosEnviadoEm: string | null;
  viosRevisadoEm: string | null;
  viosProtocoladoEm: string | null;
  enviado: boolean | null;
  revisado: boolean | null;
  protocolado: boolean | null;
  reagendado: string | null;
  observacao: string | null;
  responsavelRevisao: string | null;
  computavelFatal: boolean | null;
  computavelMotivo: string | null;
  atualizadoPor: string | null;
  atualizadoEm: string | null;
}

/** Prazo aberto há mais de 30 dias: fica fora da lista, mas aparece num aviso para quem acompanha. */
export interface PrazoAntigo {
  ci: string;
  data: string;
  tarefa: string | null;
  carteira: string | null;
}

export interface ListaDoDia {
  dia: string;
  hoje: string;
  /** Dias que já têm lista, do mais novo para o mais antigo. */
  dias: string[];
  prazos: PrazoDoDia[];
  antigos: PrazoAntigo[];
  viosLidoEm: string | null;
  /** Nomes da Insolvência para "Responsável pela Revisão". */
  pessoas: string[];
  /** Foto pela chave do nome (chaveNome); só quem tem. */
  fotos: Record<string, string>;
  eu: string;
  /** Marca "Computável como fatal?" e confere com o VIOS na hora. */
  acompanha: boolean;
}

export interface MudancaDoPrazo {
  id: number;
  campo: string;
  de: string | null;
  para: string | null;
  por: string | null;
  em: string;
}

/** As respostas de "Reagendado / Cancelado" que a equipe já usava na planilha, sem as variações de escrita. */
export const OPCOES_REAGENDADO = [
  { valor: "nao", rotulo: "Não" },
  { valor: "reagendado", rotulo: "Sim (reagendado)" },
  { valor: "cancelado", rotulo: "Sim (cancelado)" },
  { valor: "solicitado_reagendamento", rotulo: "Solicitado reagendamento" },
  { valor: "solicitado_cancelamento", rotulo: "Solicitado cancelamento" },
  { valor: "pendente_cliente", rotulo: "Pendente cliente" },
  { valor: "pendente_documento", rotulo: "Pendente documento" },
  { valor: "protocolo_juridico", rotulo: "Protocolo pelo jurídico" },
] as const;

export type Reagendado = (typeof OPCOES_REAGENDADO)[number]["valor"];

export function rotuloReagendado(valor: string | null | undefined): string {
  return OPCOES_REAGENDADO.find((o) => o.valor === valor)?.rotulo ?? valor ?? "";
}

/** Campos que cada um preenche: os do jurídico e os de quem acompanha. */
export const CAMPOS_JURIDICO = ["enviado", "revisado", "protocolado", "reagendado", "observacao", "responsavelRevisao"] as const;
export const CAMPOS_ACOMPANHAMENTO = ["computavelFatal", "computavelMotivo"] as const;
export type CampoEditavel = (typeof CAMPOS_JURIDICO)[number] | (typeof CAMPOS_ACOMPANHAMENTO)[number];

export const COLUNA_DO_CAMPO: Record<CampoEditavel, string> = {
  enviado: "enviado",
  revisado: "revisado",
  protocolado: "protocolado",
  reagendado: "reagendado",
  observacao: "observacao",
  responsavelRevisao: "responsavel_revisao",
  computavelFatal: "computavel_fatal",
  computavelMotivo: "computavel_motivo",
};

export const ROTULO_CAMPO: Record<string, string> = {
  enviado: "Enviado",
  revisado: "Revisado",
  protocolado: "Protocolado",
  reagendado: "Reagendado / Cancelado",
  observacao: "Observação",
  responsavel_revisao: "Responsável pela Revisão",
  computavel_fatal: "Computável como fatal?",
  computavel_motivo: "Motivo (computável)",
};

/** Linha do banco (snake_case) → a linha da tela. Serve à API e ao tempo real, que entrega a linha crua. */
export function paraPrazo(l: Record<string, unknown>): PrazoDoDia {
  const s = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
  const b = (v: unknown) => (typeof v === "boolean" ? v : null);
  return {
    id: String(l.id),
    dia: String(l.dia),
    quadro: l.quadro === "fatal" ? "fatal" : "d1",
    ci: String(l.ci),
    dataTarefa: String(l.data_tarefa),
    ciProcesso: s(l.ci_processo),
    cnj: s(l.cnj),
    carteira: s(l.carteira),
    tarefa: s(l.tarefa),
    responsaveisProtocolo: Array.isArray(l.responsaveis_protocolo) ? l.responsaveis_protocolo.map(String) : [],
    revisorVios: s(l.revisor_vios),
    viosSituacao: s(l.vios_situacao),
    viosData: s(l.vios_data),
    viosEnviadoEm: s(l.vios_enviado_em),
    viosRevisadoEm: s(l.vios_revisado_em),
    viosProtocoladoEm: s(l.vios_protocolado_em),
    enviado: b(l.enviado),
    revisado: b(l.revisado),
    protocolado: b(l.protocolado),
    reagendado: s(l.reagendado),
    observacao: s(l.observacao),
    responsavelRevisao: s(l.responsavel_revisao),
    computavelFatal: b(l.computavel_fatal),
    computavelMotivo: s(l.computavel_motivo),
    atualizadoPor: s(l.atualizado_por),
    atualizadoEm: s(l.atualizado_em),
  };
}

/** A ordem da planilha: alfabética por quem protocola e, na mesma pessoa, pela carteira, pela data e pela CI. */
export function emOrdem(prazos: readonly PrazoDoDia[]): PrazoDoDia[] {
  const quem = (p: PrazoDoDia) => p.responsaveisProtocolo.join(", ");
  return [...prazos].sort(
    (a, b) =>
      Number(!quem(a)) - Number(!quem(b)) ||
      quem(a).localeCompare(quem(b), "pt-BR") ||
      (a.carteira ?? "").localeCompare(b.carteira ?? "", "pt-BR") ||
      a.dataTarefa.localeCompare(b.dataTarefa) ||
      a.ci.localeCompare(b.ci, "pt-BR", { numeric: true })
  );
}

/** D-1 protocolado num dia anterior (baixa no VIOS): não entra na lista. O protocolado no próprio dia fica. */
export function cumpridoAntes(p: Pick<PrazoDoDia, "dia" | "quadro" | "viosProtocoladoEm">): boolean {
  return p.quadro === "d1" && p.viosProtocoladoEm !== null && p.viosProtocoladoEm < p.dia;
}

/** Ninguém do jurídico preencheu nada ainda. */
export function semPreenchimento(p: PrazoDoDia): boolean {
  return p.enviado === null && p.revisado === null && p.protocolado === null && !p.reagendado;
}

/** Saiu da cobrança do dia sem protocolo: reagendado ou cancelado pelo jurídico. */
export function saiuDoDia(p: PrazoDoDia): boolean {
  return p.reagendado === "reagendado" || p.reagendado === "cancelado";
}

/** Ainda precisa de protocolo hoje. */
export function pendente(p: PrazoDoDia): boolean {
  return p.protocolado !== true && !saiuDoDia(p);
}

/** Observação e motivo são notas curtas de uma linha, como na planilha. */
export const LIMITE_TEXTO = 300;
