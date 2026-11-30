import { ShieldAlert } from "lucide-react";

/** Acesso negado dos Comunicados (a tela de Férias falava de dados de RH). */
export function CommsAcessoNegado({ gestao = false }: { gestao?: boolean }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-lg border border-[#dce9eb] bg-white px-6 py-8 text-center shadow-[0_1px_2px_rgba(4,32,47,0.05)]">
      <span className="grid size-11 place-items-center rounded-full bg-[#eef5f7] text-[#3e84a8]">
        <ShieldAlert className="size-5" aria-hidden />
      </span>
      <div>
        <p className="font-semibold text-[#0d2a38]">Acesso restrito</p>
        <p className="mt-1 text-sm text-[#5a717b]">
          {gestao
            ? "Publicam comunicados o RH, o Marketing e os líderes (para a própria equipe). Se você precisa publicar, fale com Pessoas e Cultura."
            : "Os comunicados ainda estão em teste com Pessoas e Cultura. Logo eles chegam para todo o escritório."}
        </p>
      </div>
    </div>
  );
}
