/** Esqueleto do mural: barra de publicar, filtros, posts e a coluna de datas. */
export default function CelebracoesLoading() {
  const block = "animate-pulse rounded-2xl bg-[#e9eff1]";
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,40rem)_19rem] lg:justify-center" aria-busy="true" aria-label="Carregando o mural de celebrações">
      <div className="space-y-5">
        <div className={`${block} h-16`} />
        <div className={`${block} h-11 w-[30rem] max-w-full rounded-xl`} />
        {[0, 1, 2].map((item) => (
          <div key={item} className={`${block} h-96`} />
        ))}
      </div>
      <div className={`${block} hidden h-80 lg:block`} />
    </div>
  );
}
