/** Esqueleto da Gestão de comunicados: cabeçalho, cinco cartões de número, filtros e lista. */
export default function GestaoComunicadosLoading() {
  const block = "animate-pulse rounded-2xl bg-[#e9eff1]";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando a gestão de comunicados">
      <div className="flex flex-wrap items-center gap-4">
        <div className={`${block} size-12 sm:size-14`} />
        <div className="min-w-0 flex-1 basis-56 space-y-2">
          <div className={`${block} h-7 w-48 rounded-lg`} />
          <div className={`${block} h-4 w-72 max-w-full rounded-md`} />
        </div>
        <div className={`${block} h-12 w-full rounded-xl sm:w-52`} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 sm:gap-4 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className={`${block} h-24 sm:h-28 ${item < 3 ? "sm:col-span-2" : "sm:col-span-3"} ${item === 4 ? "col-span-2" : ""} xl:col-span-1`}
          />
        ))}
      </div>
      <div className={`${block} h-11 w-[32rem] max-w-full rounded-xl`} />
      {[0, 1, 2, 3, 4].map((item) => (
        <div key={item} className={`${block} h-28`} />
      ))}
    </div>
  );
}
