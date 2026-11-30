"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, Loader2, Search, UserRoundX } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { searchKey } from "@/lib/rh/registration/combo-search";
import type { ManagerTree, ManagerTreeNode } from "@/lib/rh/desligamentos/types";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { cn } from "@/lib/utils";
import styles from "@/components/rh/organograma/org-tree.module.css";

type Props = { onSelect: (employeeId: string) => void };

function walk(nodes: ManagerTreeNode[], visit: (node: ManagerTreeNode, path: string[]) => void, path: string[] = []) {
  for (const node of nodes) {
    visit(node, path);
    walk(node.children, visit, [...path, node.person.id]);
  }
}

function PersonCard({
  node,
  open,
  highlighted,
  onToggle,
  onSelect,
}: {
  node: ManagerTreeNode;
  open: boolean;
  highlighted: boolean;
  onToggle: () => void;
  onSelect: () => void;
}) {
  const { person } = node;
  const leads = node.direct > 0;
  return (
    <div
      data-employee={person.id}
      className={cn(
        "relative w-[208px] rounded-lg border bg-white shadow-[0_1px_2px_rgba(4,32,47,0.06)] transition-shadow",
        leads ? "border-[#c9dfe4]" : "border-[#e1ebee]",
        highlighted && "ring-2 ring-[#47cdd0] ring-offset-2"
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        title={`${person.name}: abrir ficha`}
        className="flex w-full items-center gap-2.5 rounded-t-lg px-2.5 py-2 text-left outline-none hover:bg-[#f8fbfc] focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
      >
        <PersonPhoto person={person} size="sm" />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold leading-tight text-[#0d2a38]">{person.name}</span>
          <span className="block truncate text-[12px] leading-tight text-[#5a717b]">{person.position ?? "Cargo não informado"}</span>
        </span>
      </button>
      {leads && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex w-full items-center justify-between gap-2 rounded-b-lg border-t border-[#eef3f5] bg-[#f6fafb] px-2.5 py-2.5 text-[12px] font-medium text-[#285f7a] outline-none hover:bg-[#eef6f8] focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
        >
          <span>
            {node.direct} {node.direct === 1 ? "direto" : "diretos"}
            {node.total > node.direct ? ` · ${node.total} no total` : ""}
          </span>
          {open ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
        </button>
      )}
    </div>
  );
}

function Branch({
  node,
  openIds,
  highlightId,
  toggle,
  onSelect,
}: {
  node: ManagerTreeNode;
  openIds: Set<string>;
  highlightId: string | null;
  toggle: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const open = openIds.has(node.person.id);
  return (
    <div className="flex flex-col items-center">
      <PersonCard
        node={node}
        open={open}
        highlighted={highlightId === node.person.id}
        onToggle={() => toggle(node.person.id)}
        onSelect={() => onSelect(node.person.id)}
      />
      {open && node.children.length > 0 && (
        <>
          <div className={styles.stem} />
          <div className={styles.row}>
            {node.children.map((child) => (
              <div key={child.person.id} className={styles.branch}>
                <Branch node={child} openIds={openIds} highlightId={highlightId} toggle={toggle} onSelect={onSelect} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

async function exportTree(tree: ManagerTree) {
  const XLSX = await import("xlsx");
  const rows: Array<Record<string, string | number>> = [];
  const managerName = new Map<string, string>();
  walk(tree.roots, (node, path) => {
    managerName.set(node.person.id, node.person.full_name);
    rows.push({
      Pessoa: node.person.full_name,
      Cargo: node.person.position ?? "",
      Área: node.person.department ?? "",
      "Gestor direto": path.length ? managerName.get(path[path.length - 1]) ?? "" : "",
      "Liderados diretos": node.direct,
      "Liderados no total": node.total,
    });
  });
  for (const person of tree.loose) rows.push({ Pessoa: person.full_name, Cargo: person.position ?? "", Área: person.department ?? "", "Gestor direto": "", "Liderados diretos": 0, "Liderados no total": 0 });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "Gestor direto");
  XLSX.writeFile(book, "organograma por gestor direto.xlsx");
}

/** Organograma "quem responde a quem", pelo gestor direto do cadastro. */
export function OrgManagerTree({ onSelect }: Props) {
  const [tree, setTree] = useState<ManagerTree | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // Em tela estreita a árvore é mais larga que a área: abre já centralizada na primeira raiz.
  useEffect(() => {
    if (!tree?.roots.length) return;
    const frame = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      const card = canvas?.querySelector<HTMLElement>(`[data-employee="${tree.roots[0].person.id}"]`);
      if (!canvas || !card) return;
      const area = canvas.getBoundingClientRect();
      const box = card.getBoundingClientRect();
      canvas.scrollLeft += box.left + box.width / 2 - (area.left + area.width / 2);
    });
    return () => cancelAnimationFrame(frame);
  }, [tree]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/rh/organograma/gestores", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (cancelled) return;
        if (!response.ok || !body) setError(body?.error ?? "Não foi possível montar o organograma.");
        else {
          setTree(body as ManagerTree);
          // Começa com as raízes abertas (o primeiro nível de liderados à vista).
          setOpenIds(new Set((body as ManagerTree).roots.map((root) => root.person.id)));
        }
      })
      .catch(() => !cancelled && setError("Não foi possível montar o organograma."));
    return () => {
      cancelled = true;
    };
  }, []);

  const index = useMemo(() => {
    const map = new Map<string, { person: PdiPerson; path: string[] }>();
    if (tree) walk(tree.roots, (node, path) => map.set(node.person.id, { person: node.person, path }));
    return map;
  }, [tree]);
  const leaderIds = useMemo(() => {
    const ids: string[] = [];
    if (tree) walk(tree.roots, (node) => node.children.length && ids.push(node.person.id));
    return ids;
  }, [tree]);

  const term = searchKey(query);
  const matches = term ? [...index.values()].filter(({ person }) => searchKey(`${person.full_name} ${person.position ?? ""} ${person.department ?? ""}`).includes(term)).slice(0, 6) : [];

  const focus = (id: string) => {
    const entry = index.get(id);
    if (!entry) return;
    setOpenIds((current) => new Set([...current, ...entry.path]));
    setHighlightId(id);
    setQuery("");
  };

  useEffect(() => {
    if (!highlightId) return;
    const frame = requestAnimationFrame(() =>
      rootRef.current?.querySelector(`[data-employee="${highlightId}"]`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" })
    );
    const timer = setTimeout(() => setHighlightId(null), 4500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [highlightId]);

  if (error) return <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>;
  if (!tree)
    return (
      <div className="flex min-h-40 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-[#347796]" aria-label="Montando o organograma" />
      </div>
    );

  const toggle = (id: string) =>
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allOpen = leaderIds.every((id) => openIds.has(id));

  return (
    <div className="space-y-4" ref={rootRef}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-[#3b5560]">
          Quem responde a quem, pelo gestor direto do cadastro (o mesmo do PDI, das 1:1 e do Painel do gestor). Para mudar, PDI › Gestão › Gestores diretos.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]" aria-hidden />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoa" className="pl-9" aria-label="Buscar pessoa no organograma" />
            {matches.length > 0 && (
              <ul className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-[#dce9eb] bg-white shadow-lg">
                {matches.map(({ person }) => (
                  <li key={person.id}>
                    <button type="button" onClick={() => focus(person.id)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[#f4fafb]">
                      <PersonPhoto person={person} size="xs" />
                      <span className="truncate">{person.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={() => setOpenIds(allOpen ? new Set(tree.roots.map((root) => root.person.id)) : new Set(leaderIds))}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#dce9eb] bg-white px-3 text-sm font-semibold text-[#3b5560] outline-none hover:bg-[#f4fafb] focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
          >
            {allOpen ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
            {allOpen ? "Recolher" : "Abrir tudo"}
          </button>
          <button
            type="button"
            onClick={() => exportTree(tree)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#dce9eb] bg-white px-3 text-sm font-semibold text-[#3b5560] outline-none hover:bg-[#f4fafb] focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
          >
            <Download className="size-4" aria-hidden />
            Excel
          </button>
        </div>
      </div>

      <div ref={canvasRef} className={cn(styles.tree, styles.canvas, "overflow-x-auto rounded-lg border border-[#dce9eb] p-6")}>
        <div className="flex min-w-max items-start justify-center gap-10">
          {tree.roots.map((root) => (
            <Branch key={root.person.id} node={root} openIds={openIds} highlightId={highlightId} toggle={toggle} onSelect={onSelect} />
          ))}
        </div>
      </div>

      {tree.loose.length > 0 && (
        <section className="rounded-lg border border-[#dce9eb] bg-white p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0d2a38]">
            <UserRoundX className="size-4 text-[#5a717b]" aria-hidden />
            Sem gestor direto e sem liderados ({tree.loose.length})
          </h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {tree.loose.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  onClick={() => onSelect(person.id)}
                  className="flex min-h-10 items-center gap-2 rounded-full border border-[#e6eef1] py-1 pl-1 pr-3 text-sm text-[#3b5560] outline-none hover:bg-[#f8fbfc] focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
                >
                  <PersonPhoto person={person} size="xs" />
                  {person.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
