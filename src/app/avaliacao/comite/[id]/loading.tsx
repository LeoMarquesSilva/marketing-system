/** Esqueleto do comitê: cabeçalho, números e pauta. */
export default function ComiteLoading() {
  const block = "animate-pulse rounded-xl bg-[#e9eff1]";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando o comitê">
      <div className={`${block} h-5 w-40`} />
      <div className={`${block} h-32`} />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div key={item} className={`${block} h-24`} />
        ))}
      </div>
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className={`${block} h-20`} />
      ))}
    </div>
  );
}
