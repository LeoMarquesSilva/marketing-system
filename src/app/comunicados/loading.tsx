/** Esqueleto da página de Comunicados: cabeçalho, filtros e cartões. */
export default function ComunicadosLoading() {
  const block = "animate-pulse rounded-2xl bg-[#e9eff1]";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando os comunicados">
      <div className={`${block} h-32`} />
      <div className={`${block} h-10 w-[28rem] max-w-full rounded-xl`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <div key={item} className={`${block} h-80`} />
        ))}
      </div>
    </div>
  );
}
