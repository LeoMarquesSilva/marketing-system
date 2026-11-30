/** Esqueleto da Gestão do mural: cabeçalho, números, gráfico, lista e configurações. */
export default function GestaoCelebracoesLoading() {
  const block = "animate-pulse rounded-2xl bg-[#e9eff1]";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando a gestão do mural">
      <div className="flex flex-wrap items-center gap-4">
        <div className={`${block} size-12 sm:size-14`} />
        <div className="min-w-0 flex-1 basis-56 space-y-2">
          <div className={`${block} h-7 w-48 rounded-lg`} />
          <div className={`${block} h-4 w-72 max-w-full rounded-md`} />
        </div>
        <div className={`${block} h-12 w-full rounded-xl sm:w-44`} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className={`${block} h-24 sm:h-28`} />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className={`${block} h-72`} />
        <div className={`${block} h-72`} />
      </div>
      <div className={`${block} h-64`} />
    </div>
  );
}
