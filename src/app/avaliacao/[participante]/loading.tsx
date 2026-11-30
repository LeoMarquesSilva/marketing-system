/** Esqueleto do formulário: cabeçalho da pessoa e cartões dos critérios. */
export default function AvaliacaoFormLoading() {
  const block = "animate-pulse rounded-xl bg-[#e9eff1]";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando a avaliação">
      <div className={`${block} h-5 w-40`} />
      <div className={`${block} h-32`} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className={`${block} h-64`} />
          ))}
        </div>
        <div className={`${block} hidden h-96 lg:block`} />
      </div>
    </div>
  );
}
