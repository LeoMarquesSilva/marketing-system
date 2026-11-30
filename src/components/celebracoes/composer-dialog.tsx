"use client";

import { useRef, useState } from "react";
import { Building2, Check, ImagePlus, Loader2, Megaphone, PartyPopper, Search, Trophy, UserRoundCheck, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ChoiceChips } from "@/components/rh/form-controls";
import { EmployeeAvatar } from "@/components/ferias/employee-avatar";
import { NAVY } from "@/components/inicio/celebration-social";
import { celebCall, uploadCelebImage } from "@/lib/celebracoes/client";
import { CELEB_BODY_MAX, type MuralItem, type MuralPerson, type PostAudience, type PostTopic } from "@/lib/celebracoes/types";
import { CELEBRATION_PRAISES, type CelebrationPraiseKey } from "@/lib/inicio/celebrations";
import { awardSealSrc } from "@/lib/rh/bp-awards/types";
import { searchKey } from "@/lib/rh/registration/combo-search";
import { cn } from "@/lib/utils";
import { FOCUS, INK, MUTED, PRIMARY } from "./celeb-visuals";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <div>
        <p className={cn("text-sm font-semibold", INK)}>{label}</p>
        {hint && <p className={cn("text-xs", MUTED)}>{hint}</p>}
      </div>
      {children}
    </div>
  );
}

const PLACEHOLDER: Record<PostTopic, string> = {
  conquista: "Conte a vitória: o que aconteceu, quem fez acontecer e por que importa.",
  aviso: "Escreva o aviso para a equipe.",
  outro: "O que vamos celebrar?",
};

/** Publicar ou editar uma conquista, aviso ou celebração, em modal centralizado. */
export function ComposerDialog({
  editing,
  presetPeople,
  people,
  departments,
  onClose,
  onSaved,
}: {
  /** Post sendo editado; sem ele, é um post novo. */
  editing: MuralItem | null;
  /** Pessoas já escolhidas (ex.: "Celebrar" a partir da Gestão). */
  presetPeople?: string[];
  people: MuralPerson[];
  departments: string[];
  onClose: () => void;
  onSaved: (message: string, id: string) => void;
}) {
  const [topic, setTopic] = useState<PostTopic>(editing?.topic ?? "conquista");
  const [audience, setAudience] = useState<PostAudience>(editing?.audience ?? "pessoas");
  const [chosen, setChosen] = useState<string[]>(editing ? editing.celebrated.map((person) => person.id) : (presetPeople ?? []));
  const [department, setDepartment] = useState<string | null>(editing?.department ?? null);
  const [body, setBody] = useState(editing?.body ?? "");
  const [image, setImage] = useState<{ path: string | null; url: string | null; width: number | null; height: number | null } | null>(
    editing?.imageUrl ? { path: null, url: editing.imageUrl, width: editing.imageWidth, height: editing.imageHeight } : null,
  );
  const [civil, setCivil] = useState<CelebrationPraiseKey[]>(editing?.civilValues ?? []);
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const term = searchKey(query);
  const matches = people.filter((person) => !term || searchKey(`${person.name} ${person.department ?? ""}`).includes(term));
  const chosenPeople = chosen.map((id) => people.find((person) => person.id === id)).filter((person): person is MuralPerson => Boolean(person));

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadCelebImage(file);
      setImage({ path: uploaded.path, url: uploaded.url, width: uploaded.width, height: uploaded.height });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível enviar a foto.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const problem = (): string | null => {
    if (audience === "pessoas" && chosen.length === 0) return "Escolha com quem você está celebrando.";
    if (audience === "area" && !department) return "Escolha a área.";
    if (!body.trim() && !image) return "Escreva o texto ou envie uma foto.";
    return null;
  };

  const save = async () => {
    const issue = problem();
    if (issue) {
      setError(issue);
      return;
    }
    setSaving(true);
    setError(null);
    // Na edição, foto mantida volta só como link: o servidor recebe o caminho de antes.
    const keepPath = editing && image && image.path === null ? "keep" : null;
    try {
      const payload = {
        topic,
        audience,
        people: audience === "pessoas" ? chosen : [],
        department: audience === "area" ? department : null,
        body: body.trim(),
        image_path: image?.path ?? null,
        image_width: image?.width ?? null,
        image_height: image?.height ?? null,
        civil_values: civil,
        ...(keepPath ? { keep_image: true } : {}),
      };
      const result = editing
        ? await celebCall<{ id: string }>(`/api/celebracoes/${editing.id}`, { method: "PUT", body: payload })
        : await celebCall<{ id: string }>("/api/celebracoes", { method: "POST", body: payload });
      onSaved(editing ? "Celebração atualizada." : topic === "aviso" ? "Aviso publicado no mural." : "Celebração publicada no mural.", result.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível publicar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl" showCloseButton={!saving}>
        <DialogHeader className="gap-1 border-b border-[#e6eef0] px-6 py-5 pr-14 text-left">
          <DialogTitle className="text-lg">{editing ? "Editar celebração" : "Celebrar no mural"}</DialogTitle>
          <DialogDescription>Uma vitória da equipe, um aviso ou um motivo para comemorar. Todo o escritório vê no mural.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <Field label="O que é">
            <ChoiceChips
              label="O que é"
              value={topic}
              onChange={setTopic}
              options={[
                { value: "conquista", label: "Conquista", icon: Trophy },
                { value: "aviso", label: "Aviso", icon: Megaphone },
                { value: "outro", label: "Celebração", icon: PartyPopper },
              ]}
            />
          </Field>

          <Field label="Com quem" hint={audience === "pessoas" ? "As pessoas escolhidas recebem um aviso no sino." : undefined}>
            <ChoiceChips
              label="Com quem"
              value={audience}
              onChange={setAudience}
              options={[
                { value: "pessoas", label: "Pessoas", icon: UserRoundCheck },
                { value: "area", label: "Uma área", icon: Building2 },
                { value: "todos", label: "Todos", icon: Users },
              ]}
            />
            {audience === "pessoas" && (
              <div className="space-y-2">
                {chosenPeople.length > 0 && (
                  <p className="flex flex-wrap gap-1.5">
                    {chosenPeople.map((person) => (
                      <span key={person.id} className="inline-flex items-center gap-1.5 rounded-full bg-[#e8f8f8] py-0.5 pl-0.5 pr-1 text-sm font-medium text-[#1d5670]">
                        <EmployeeAvatar name={person.name} avatarUrl={person.avatarUrl} className="h-6 w-6" fallbackClassName="text-[10px]" />
                        {person.name}
                        <button
                          type="button"
                          onClick={() => setChosen((current) => current.filter((id) => id !== person.id))}
                          aria-label={`Tirar ${person.name}`}
                          className={cn("grid size-7 place-items-center rounded-full hover:bg-[#c9eeee]", FOCUS)}
                        >
                          <X className="size-3.5" aria-hidden />
                        </button>
                      </span>
                    ))}
                  </p>
                )}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]" aria-hidden />
                  <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoa ou área" className="h-11 rounded-xl pl-9" aria-label="Buscar pessoa" />
                </div>
                <ul className="max-h-56 divide-y divide-[#f0f4f5] overflow-y-auto rounded-xl border border-[#e6eef0]">
                  {matches.length === 0 && <li className={cn("px-3 py-3 text-sm", MUTED)}>Ninguém com esse nome.</li>}
                  {matches.map((person) => {
                    const on = chosen.includes(person.id);
                    return (
                      <li key={person.id}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() => setChosen((current) => (on ? current.filter((id) => id !== person.id) : [...current, person.id]))}
                          className={cn("flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left", FOCUS, on ? "bg-[#f1fafa]" : "hover:bg-[#f7fbfc]")}
                        >
                          <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border", on ? "border-[#1f9ea1] bg-[#1f9ea1] text-white" : "border-[#c9d6da] bg-white")}>
                            {on && <Check className="size-3.5" aria-hidden />}
                          </span>
                          <EmployeeAvatar name={person.name} avatarUrl={person.avatarUrl} className="h-8 w-8" />
                          <span className="min-w-0 flex-1">
                            <span className={cn("block truncate text-sm font-medium", INK)}>{person.name}</span>
                            <span className={cn("block truncate text-xs", MUTED)}>{[person.position, person.department].filter(Boolean).join(" · ")}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {audience === "area" && (
              <ChoiceChips
                label="Área"
                value={department ?? ""}
                onChange={(value) => setDepartment(value || null)}
                options={departments.map((name) => ({ value: name, label: name }))}
              />
            )}
          </Field>

          <Field label="Texto" hint="Dá para usar **negrito**, listas com hífen e colar links.">
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value.slice(0, CELEB_BODY_MAX))}
              rows={6}
              placeholder={PLACEHOLDER[topic]}
              aria-label="Texto"
              className={cn(
                "w-full resize-y rounded-xl border border-[#cfdde2] bg-white px-3.5 py-3 text-[0.95rem] leading-7 text-[#22404d] placeholder:text-[#6f868f]",
                "focus:border-[#47cdd0] focus:outline-none focus:ring-2 focus:ring-[#47cdd0]/30",
              )}
            />
            <p className={cn("text-right text-xs tabular-nums", MUTED)}>
              {body.length} de {CELEB_BODY_MAX}
            </p>
          </Field>

          <Field label="Foto" hint="Opcional. PNG, JPG, WebP ou GIF até 10 MB.">
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={(event) => void pick(event.target.files?.[0])} aria-label="Escolher foto" />
            {image?.url ? (
              <div className="relative overflow-hidden rounded-xl border border-[#e3ecee] bg-[#f4f7f8]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.url} alt="Prévia da foto" className="mx-auto max-h-72 w-auto object-contain" />
                <div className="absolute right-2 top-2 flex gap-2">
                  <Button type="button" variant="secondary" className="h-10 rounded-xl" onClick={() => fileInput.current?.click()} disabled={uploading}>
                    Trocar
                  </Button>
                  <Button type="button" variant="secondary" className="h-10 rounded-xl" onClick={() => setImage(null)} disabled={uploading}>
                    Tirar
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={uploading}
                className={cn("flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#c9d8dc] bg-[#f7fbfc] text-sm text-[#3b5560] hover:bg-[#eef7f8]", FOCUS)}
              >
                {uploading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <ImagePlus className="size-5 text-[#3e84a8]" aria-hidden />}
                {uploading ? "Enviando a foto…" : "Escolher uma foto"}
              </button>
            )}
          </Field>

          {topic !== "aviso" && (
            <Field label="Valores CIVIL" hint="Opcional, até 2. Os colegas também podem reconhecer depois.">
              <div className="flex flex-wrap gap-2">
                {CELEBRATION_PRAISES.map((praise) => {
                  const on = civil.includes(praise.key);
                  const full = civil.length >= 2 && !on;
                  return (
                    <button
                      key={praise.key}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={full}
                      onClick={() => setCivil((current) => (on ? current.filter((key) => key !== praise.key) : [...current, praise.key]))}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-sm transition-colors disabled:opacity-45",
                        FOCUS,
                        on ? "border-[#E1B16D] bg-[#fbefd6] font-semibold text-[#5c4210]" : "border-[#dce9eb] bg-white text-[#3b5560] hover:border-[#E1B16D]/70",
                      )}
                    >
                      <span className="grid size-8 place-items-center rounded-full" style={{ backgroundColor: NAVY }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={awardSealSrc(praise.key)} alt="" className="size-7 object-contain" />
                      </span>
                      {praise.label}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
        </div>

        <DialogFooter className="flex-row flex-wrap items-center gap-2 border-t border-[#e6eef0] px-6 py-4 sm:justify-between">
          <p role="alert" className="min-h-5 flex-1 basis-full text-sm text-red-700 sm:basis-auto">
            {error}
          </p>
          <Button variant="ghost" className="h-11" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button className={cn("h-11 rounded-xl px-5", PRIMARY)} onClick={save} disabled={saving || uploading}>
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {editing ? "Salvar" : "Publicar no mural"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
