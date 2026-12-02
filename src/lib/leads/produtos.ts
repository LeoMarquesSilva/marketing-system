/**
 * Catálogo dos materiais de produto (e-books com formulário). Cada material tem a sua página pública
 * (/materiais/<slug>, com links por canal), o PDF no bucket dos e-mails, as perguntas de qualificação
 * e a régua de temperatura. Usado pela página, pelas APIs e pela aba Materiais do E-mail marketing.
 */

import type { PerguntaQualificacao, RegraQualificacao } from "./qualificacao";
import { PERGUNTAS_6X1, PRODUTO_6X1, REGRA_6X1 } from "./qualificacao-6x1";
import { PERGUNTAS_FERIAS, PRODUTO_FERIAS, REGRA_FERIAS } from "./qualificacao-ferias";

export const ASSETS_PRODUTOS =
  "https://qwihfvagemzlyypeohpc.supabase.co/storage/v1/object/public/MARKETING-SYSTEM-EMAILS/produtos/";

export interface MaterialProduto {
  /** Valor da coluna product em product_lead_responses e product_material_events. */
  id: string;
  /** /materiais/<slug> e /api/materiais/<slug>. */
  slug: string;
  /** Nome curto do material ("Fim da escala 6x1"). */
  nome: string;
  area: string;
  /** Arquivos em MARKETING-SYSTEM-EMAILS/produtos/. */
  pdf: string;
  capa: string;
  socio: { nome: string; tratamento: string; cargo: string; email: string; avatar: string };
  perguntas: PerguntaQualificacao[];
  regra: RegraQualificacao;
  /** Regras de temperatura em texto, para a equipe. */
  regrasTexto: string[];
}

const DANIEL = {
  nome: "Daniel Pressatto",
  tratamento: "Dr. Daniel Pressatto",
  cargo: "Sócio de Área · Trabalhista",
  email: "daniel@bismarchipires.com.br",
  avatar: "daniel-pressatto-avatar.jpg",
};

export const MATERIAIS: MaterialProduto[] = [
  {
    id: PRODUTO_FERIAS,
    slug: "ferias-coletivas",
    nome: "Férias coletivas",
    area: "Trabalhista",
    pdf: "ebook-ferias-coletivas-bismarchi-pires.pdf",
    capa: "ebook-ferias-coletivas-capa.jpg",
    socio: DANIEL,
    perguntas: PERGUNTAS_FERIAS,
    regra: REGRA_FERIAS,
    regrasTexto: [
      "Quente: pediu contato com o sócio, ou somou 11 pontos ou mais (de 16).",
      "Frio: não usa férias coletivas, ou somou até 5 pontos.",
      "Morno: os demais (6 a 10 pontos, sem pedido de contato).",
    ],
  },
  {
    id: PRODUTO_6X1,
    slug: "fim-da-escala-6x1",
    nome: "Fim da escala 6x1",
    area: "Trabalhista",
    pdf: "ebook-fim-da-escala-6x1-bismarchi-pires.pdf",
    capa: "ebook-fim-da-escala-6x1-capa.jpg",
    socio: DANIEL,
    perguntas: PERGUNTAS_6X1,
    regra: REGRA_6X1,
    regrasTexto: [
      "Quente: pediu contato com o sócio, ou somou 11 pontos ou mais (de 16).",
      "Frio: não tem escala 6x1 nem jornada acima de 40 h, ou somou até 5 pontos.",
      "Morno: os demais (6 a 10 pontos, sem pedido de contato).",
    ],
  },
];

export const materialPorSlug = (slug: string | null | undefined) => MATERIAIS.find((m) => m.slug === slug) ?? null;
export const materialPorId = (id: string | null | undefined) => MATERIAIS.find((m) => m.id === id) ?? null;

export function materialOuErro(slug: string): MaterialProduto {
  const material = materialPorSlug(slug);
  if (!material) throw new Error(`Material desconhecido: ${slug}`);
  return material;
}
