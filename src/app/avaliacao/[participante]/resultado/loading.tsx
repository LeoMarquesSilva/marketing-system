/** Esqueleto do resultado: cabeçalho, teia CIVIL e critérios. */
export default function AvaliacaoResultadoLoading() {
  const block = "animate-pulse rounded-xl bg-[#e9eff1]";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando o resultado">
      <div className={`${block} h-5 w-40`} />
      <div className={`${block} h-32`} />
      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className={`${block} h-96`} />
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className={`${block} h-44`} />
          ))}
        </div>
      </div>
    </div>
  );
}
