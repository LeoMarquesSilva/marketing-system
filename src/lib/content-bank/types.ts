/** Tipos do banco de conteúdo compartilhados entre o servidor e a aba Posts. */
import type { DeliveryArtFile } from "@/lib/request-files/art-server";
import type { BankCopyState } from "./copy";
import type {
  BankManual,
  BankNewsInfo,
  BankPerformance,
  BankPrioritySetting,
  BankValidity,
  PublishDateMode,
  RankedBankItem,
} from "./priority";

export type BankItemKind = "request" | "reel";

export interface BankRequestMeta {
  news: BankNewsInfo | null;
  /** Matéria do Gerador que virou o post (para "Refazer com IA"). */
  roteiroId: string | null;
  caption: string | null;
  /** Mensagem para o grupo da equipe (checklist do card). */
  teamMessage: string | null;
  files: DeliveryArtFile[];
}

export interface BankPriorityData {
  /** Chave `${kind}:${id}`. */
  settings: Record<string, BankPrioritySetting>;
  requests: Record<string, BankRequestMeta>;
  /** Reels prontos: mensagem para o grupo da equipe. */
  reels: Record<string, { teamMessage: string | null }>;
  /** Estado da geração dos textos, chave `${kind}:${id}`. */
  copy: Record<string, BankCopyState>;
  performance: BankPerformance | null;
}

export interface BankPriorityUpdate {
  kind: BankItemKind;
  id: string;
  validity?: BankValidity | null;
  publishDate?: string | null;
  publishDateMode?: PublishDateMode | null;
  manual?: BankManual | null;
}

/** O que o modal do post/reel recebe da aba Posts para mostrar e mudar a prioridade. */
export interface BankDetailContext {
  kind: BankItemKind;
  id: string;
  rank: RankedBankItem | null;
  setting: BankPrioritySetting | null;
  news: BankNewsInfo | null;
  roteiroId: string | null;
  caption: string | null;
  teamMessage: string | null;
  copy: BankCopyState | null;
  files: DeliveryArtFile[];
}

export function bankSettingKey(kind: BankItemKind, id: string): string {
  return `${kind}:${id}`;
}
