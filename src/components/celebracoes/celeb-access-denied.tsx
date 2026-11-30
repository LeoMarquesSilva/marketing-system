import { ShieldAlert } from "lucide-react";

/** Acesso negado do mural de celebrações. */
export function CelebAcessoNegado({ gestao = false }: { gestao?: boolean }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-lg border border-[#dce9eb] bg-white px-6 py-8 text-center shadow-[0_1px_2px_rgba(4,32,47,0.05)]">
      <span className="grid size-11 place-items-center rounded-full bg-[#eef5f7] text-[#3e84a8]">
        <ShieldAlert className="size-5" aria-hidden />
      </span>
      <div>
        <p className="font-semibold text-[#0d2a38]">Acesso restrito</p>
        <p className="mt-1 text-sm text-[#5a717b]">
          {gestao
            ? "A gestão do mural é de Pessoas e Cultura."
            : "O mural de celebrações ainda está em teste com Pessoas e Cultura. Os aniversários continuam na tela inicial."}
        </p>
      </div>
    </div>
  );
}
