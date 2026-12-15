import "server-only";

import { createResponsumClient } from "@/lib/cafe-cultura/responsum";

/**
 * Abre chamado no Responsum (help desk do escritório) para o LexNextLab: Manutenção em Sistemas › ORQUESTRAI. Grava o
 * que o próprio site grava ao criar um chamado; o responsável é o padrão da subcategoria, cadastrado lá.
 */

const CATEGORIA = "manutencao_em_sistemas";
const SUBCATEGORIA = "orquestrai";
const TABELAS = { categorias: "app_c009c0e4f1_categories", subcategorias: "app_c009c0e4f1_subcategories", usuarios: "app_c009c0e4f1_users", chamados: "app_c009c0e4f1_tickets" };
/** Quem aparece como solicitante: quem pediu o agente (o Responsum não tem usuário de robô). */
const SOLICITANTE = "25eeb561-9f2a-40b6-a2fd-69e8cb0f8926";
const SITE = "https://www.responsum.com.br";

export const urlDoChamado = (id: string) => `${SITE}/tickets/${id}`;

type Usuario = { id: string; name: string; department: string | null; is_active: boolean };

export async function abrirChamado(chamado: { titulo: string; descricao: string }): Promise<{ id: string; url: string; responsavel: string | null }> {
  const responsum = await createResponsumClient();
  const falhou = (contexto: string, mensagem: string): never => {
    throw new Error(`Responsum, ${contexto}: ${mensagem}`);
  };

  const { data: categoria, error: erroDaCategoria } = await responsum.from(TABELAS.categorias).select("id, default_assigned_to").eq("key", CATEGORIA).eq("is_active", true).maybeSingle();
  if (erroDaCategoria || !categoria) return falhou("categoria", erroDaCategoria?.message ?? `${CATEGORIA} não existe mais`);
  const { data: subcategoria, error: erroDaSubcategoria } = await responsum
    .from(TABELAS.subcategorias)
    .select("default_assigned_to")
    .eq("category_id", categoria.id)
    .eq("key", SUBCATEGORIA)
    .eq("is_active", true)
    .maybeSingle();
  if (erroDaSubcategoria || !subcategoria) return falhou("subcategoria", erroDaSubcategoria?.message ?? `${SUBCATEGORIA} não existe mais`);

  const solicitanteId = process.env.RESPONSUM_SOLICITANTE_ID?.trim() || SOLICITANTE;
  const responsavelId = (subcategoria.default_assigned_to ?? categoria.default_assigned_to) as string | null;
  const { data: usuarios, error: erroDosUsuarios } = await responsum
    .from(TABELAS.usuarios)
    .select("id, name, department, is_active")
    .in("id", [solicitanteId, ...(responsavelId ? [responsavelId] : [])]);
  if (erroDosUsuarios) return falhou("usuários", erroDosUsuarios.message);
  const solicitante = (usuarios as Usuario[]).find((usuario) => usuario.id === solicitanteId);
  if (!solicitante) return falhou("solicitante", "usuário não encontrado");
  const responsavel = (usuarios as Usuario[]).find((usuario) => usuario.id === responsavelId && usuario.is_active) ?? null;

  const agora = new Date().toISOString();
  const { data: criado, error } = await responsum
    .from(TABELAS.chamados)
    .insert({
      title: chamado.titulo,
      description: chamado.descricao,
      category: CATEGORIA,
      subcategory: SUBCATEGORIA,
      priority: "medium",
      status: "open",
      created_by: solicitante.id,
      created_by_name: solicitante.name,
      created_by_department: solicitante.department,
      created_at: agora,
      updated_at: agora,
      ...(responsavel ? { assigned_to: responsavel.id, assigned_to_name: responsavel.name, assigned_at: agora } : {}),
    })
    .select("id")
    .single();
  if (error || !criado) return falhou("abrir o chamado", error?.message ?? "sem resposta");
  return { id: String(criado.id), url: urlDoChamado(String(criado.id)), responsavel: responsavel?.name ?? null };
}
