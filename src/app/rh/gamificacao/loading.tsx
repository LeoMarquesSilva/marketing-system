export default function GestaoGamificacaoLoading() {
  return (
    <div className="space-y-5">
      <div className="h-24 animate-pulse rounded-2xl bg-muted" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-24 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="h-72 animate-pulse rounded-2xl bg-muted lg:col-span-8" />
        <div className="h-72 animate-pulse rounded-2xl bg-muted lg:col-span-4" />
      </div>
    </div>
  );
}
