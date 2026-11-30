"use client";

import { useMemo, useState } from "react";
import { HandHeart, Loader2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceChips, PersonPicker } from "@/components/rh/form-controls";
import { commsCall as call } from "@/lib/comunicados/client";
import { CIVIL_KEYS, type CivilValueKey } from "@/lib/rh/gamificacao/catalog";
import type { Kudos } from "@/lib/rh/gamificacao/types";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { cn } from "@/lib/utils";
import { awardSealSrc } from "@/lib/rh/bp-awards/types";
import { BODY, CIVIL_LABEL, FOCUS, INK, MUTED, PRIMARY } from "./gami-visuals";

const PRESETS = [5, 10, 20, 30, 50, 100];

export function GivePointsDialog({
  open,
  onOpenChange,
  people,
  allowanceLeft,
  maxPerPerson,
  given,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  people: PdiPerson[];
  allowanceLeft: number;
  maxPerPerson: number;
  given: Kudos[];
  onDone: () => void;
}) {
  const [to, setTo] = useState<string | null>(null);
  const [amount, setAmount] = useState<string>("");
  const [value, setValue] = useState<CivilValueKey | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leftForPerson = useMemo(() => {
    if (!to) return Math.min(allowanceLeft, maxPerPerson);
    const already = given.filter((item) => item.to.id === to).reduce((sum, item) => sum + item.points, 0);
    return Math.max(0, Math.min(allowanceLeft, maxPerPerson - already));
  }, [to, given, allowanceLeft, maxPerPerson]);

  const options = useMemo(() => {
    const list = PRESETS.filter((preset) => preset <= leftForPerson).map((preset) => ({ value: String(preset), label: String(preset) }));
    if (leftForPerson > 0 && !PRESETS.includes(leftForPerson)) list.push({ value: String(leftForPerson), label: `Tudo que resta (${leftForPerson})` });
    return list;
  }, [leftForPerson]);

  const chosen = Number(amount) || 0;
  const ready = Boolean(to && chosen > 0 && chosen <= leftForPerson && value && message.trim().length >= 3);

  const reset = () => {
    setTo(null);
    setAmount("");
    setValue(null);
    setMessage("");
    setError(null);
  };

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await call("/api/gamificacao/pontos", { method: "POST", body: { to_employee_id: to, points: chosen, civil_value: value, message: message.trim() } });
      reset();
      onOpenChange(false);
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível dar os pontos.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent showCloseButton={false} className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="flex-row items-start gap-3 space-y-0 border-b border-[#eef3f5] px-5 py-4 text-left">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#fdf0f3] text-[#a33a5b]">
            <HandHeart className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className={cn("text-base font-semibold", INK)}>Dar pontos a um colega</DialogTitle>
            <DialogDescription className={cn("text-[13px]", MUTED)}>
              Você ainda tem <strong className="font-semibold text-[#0d2a38]">{allowanceLeft}</strong> {allowanceLeft === 1 ? "ponto" : "pontos"} para dar neste ciclo, até {maxPerPerson} por pessoa.
            </DialogDescription>
          </div>
          <button type="button" onClick={() => onOpenChange(false)} aria-label="Fechar" className={cn("rounded-lg p-1.5 text-[#5a717b] hover:bg-[#f4f8f9]", FOCUS)}>
            <X className="size-4" aria-hidden />
          </button>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <section className="space-y-2">
            <h3 className={cn("text-sm font-semibold", INK)}>Para quem</h3>
            <PersonPicker
              label="Colega"
              value={to}
              people={people}
              onChange={(id) => {
                setTo(id);
                setAmount("");
              }}
              placeholder="Escolher colega"
            />
          </section>

          <section className="space-y-2">
            <h3 className={cn("text-sm font-semibold", INK)}>Quantos pontos</h3>
            {to && leftForPerson === 0 ? (
              <p className={cn("text-sm", MUTED)}>{allowanceLeft === 0 ? "Sua cota deste ciclo acabou." : `Você já deu o máximo (${maxPerPerson}) para essa pessoa neste ciclo.`}</p>
            ) : options.length ? (
              <ChoiceChips label="Pontos" value={amount} onChange={setAmount} options={options} />
            ) : (
              <p className={cn("text-sm", MUTED)}>Sua cota deste ciclo acabou.</p>
            )}
          </section>

          <section className="space-y-2">
            <h3 className={cn("text-sm font-semibold", INK)}>Em qual valor CIVIL</h3>
            <div role="radiogroup" aria-label="Valor CIVIL" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CIVIL_KEYS.map((key) => {
                const selected = value === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setValue(key)}
                    className={cn(
                      "flex min-h-12 items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-sm transition-colors",
                      FOCUS,
                      selected ? "border-[#04202f] bg-[#04202f] text-white" : "border-[#e1ebee] bg-white text-[#0d2a38] hover:border-[#9fc9d2]"
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={awardSealSrc(key)} alt="" className="size-8 shrink-0 rounded-full bg-[#04202f] object-contain p-0.5" />
                    <span className="font-semibold">{CIVIL_LABEL[key]}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <label htmlFor="gami-mensagem" className={cn("text-sm font-semibold", INK)}>
              Por quê
            </label>
            <Textarea
              id="gami-mensagem"
              value={message}
              onChange={(event) => setMessage(event.target.value.slice(0, 1000))}
              rows={4}
              placeholder="Conte o que a pessoa fez. Quem recebe vê a sua mensagem."
              className="resize-none text-sm"
            />
            <p className={cn("text-right text-[12px] tabular-nums", MUTED)}>{message.length}/1000</p>
          </section>

          {error && <p className={cn("rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800")}>{error}</p>}
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-[#eef3f5] px-5 py-4 sm:flex-row sm:items-center sm:justify-end">
          <button type="button" onClick={() => onOpenChange(false)} className={cn("h-10 rounded-lg px-4 text-sm font-semibold hover:bg-[#f4f8f9]", BODY, FOCUS)}>
            Cancelar
          </button>
          <button type="button" onClick={submit} disabled={!ready || busy} className={cn("inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold", PRIMARY, FOCUS)}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {chosen > 0 ? `Dar ${chosen} ${chosen === 1 ? "ponto" : "pontos"}` : "Dar pontos"}
          </button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
