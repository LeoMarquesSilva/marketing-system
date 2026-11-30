/** Esqueleto de Minhas avaliações: cabeçalho, ciclo e cartões da equipe. */
export default function MinhasAvaliacoesLoading() {
  const block = "animate-pulse rounded-xl bg-[#e9eff1]";
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Carregando as avaliações">
      <div className="flex items-center gap-4">
        <div className="size-14 animate-pulse rounded-full bg-[#e9eff1] sm:size-16" />
        <div className="flex-1 space-y-2">
          <div className={`${block} h-7 w-72 max-w-full`} />
          <div className={`${block} h-4 w-96 max-w-full`} />
        </div>
      </div>
      <div className={`${block} h-48`} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div key={item} className={`${block} h-40`} />
        ))}
      </div>
    </div>
  );
}
