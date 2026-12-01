import type { PericiaTipo } from "./tipos";

/**
 * Perícia médica ou técnica pelo texto da tarefa no VIOS (pedido da equipe, 01/12/2026: cor própria para cada uma). A
 * tarefa é sempre "PERÍCIA"; o tipo aparece na descrição ("PERICIA MEDICA", "perícia médica, na Clínica …", "LOCAL DA
 * PERÍCIA TÉCNICA", insalubridade). Sem pista, ou com as duas, null: a equipe escolhe na tela.
 */
export function tipoDaPericiaPeloTexto(texto: string | null | undefined): PericiaTipo | null {
  const t = (texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  if (!t.trim()) return null;
  const medica = /pericia\s*medica|medic[oa]\s+perit|clinica|consultorio|hospital|ortoped|psiquiatr|doenca ocupacional/.test(t);
  const tecnica = /pericia\s*tecnica|engenheir|insalubr|pericul|ergonom|galpao|vistoria/.test(t);
  if (medica === tecnica) return null;
  return medica ? "medica" : "tecnica";
}
