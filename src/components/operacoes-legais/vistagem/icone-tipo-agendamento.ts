import type { LucideIcon } from "lucide-react";
import { CalendarClock, ClipboardCheck, Eye, Hourglass } from "lucide-react";
import type { TipoDeAgendamento } from "@/lib/vistagem/check";

/** Ícone de cada tipo de agendamento no filtro (Check e Conferência). */
export const ICONE_DO_TIPO: Record<TipoDeAgendamento, LucideIcon> = {
  CIENCIA_NF: Eye,
  PRAZO: Hourglass,
  PROVIDENCIA: ClipboardCheck,
  COMPROMISSO: CalendarClock,
};
