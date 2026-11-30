/** Esqueleto da Gestão da avaliação: ciclo, etapas, números e lista. */
export default function GestaoAvaliacaoLoading() {
  const block = "animate-pulse rounded-xl bg-[#e9eff1]";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando a gestão da avaliação">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <div className={`${block} h-7 w-64`} />
          <div className={`${block} h-4 w-80 max-w-full`} />
        </div>
        <div className={`${block} h-10 w-32`} />
      </div>
      <div className={`${block} h-64`} />
      <div className={`${block} h-12 w-[30rem] max-w-full`} />
      {[0, 1, 2, 3, 4].map((item) => (
        <div key={item} className={`${block} h-14`} />
      ))}
    </div>
  );
}
