"use client";

import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ROTULO_CAMPO, rotuloReagendado, type MudancaDoPrazo, type PrazoDoDia } from "@/lib/gestao-prazos/tipos";
import { chaveNome } from "@/lib/vistagem/agendamento";
import { CiDoVios } from "../pauta/comum";
import { AvatarPessoa } from "../vistagem/combobox-busca";
import { Aviso, Carregando, Vazio } from "../vistagem/ui";
import { mensagemDeErro, prazosApi, quando } from "./comum";

function legivel(campo: string, valor: string | null): string {
  if (valor === null) return "em branco";
  if (valor === "true") return "Sim";
  if (valor === "false") return "Não";
  return campo === "reagendado" ? rotuloReagendado(valor) : valor;
}

export function HistoricoDialog({ prazo, fotos, aoFechar }: { prazo: PrazoDoDia; fotos: Record<string, string>; aoFechar: () => void }) {
  const [mudancas, setMudancas] = useState<MudancaDoPrazo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    prazosApi
      .get<MudancaDoPrazo[]>(`/${prazo.id}`)
      .then((lidas) => (vivo ? setMudancas(lidas) : null))
      .catch((e) => (vivo ? setErro(mensagemDeErro(e)) : null));
    return () => {
      vivo = false;
    };
  }, [prazo.id]);

  return (
    <Dialog open onOpenChange={(aberto) => (aberto ? null : aoFechar())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Histórico do prazo</DialogTitle>
          <DialogDescription>
            {prazo.tarefa} · CI <CiDoVios ci={prazo.ci} />
          </DialogDescription>
        </DialogHeader>
        {erro ? (
          <Aviso tom="erro">{erro}</Aviso>
        ) : !mudancas ? (
          <Carregando rotulo="Carregando o histórico" />
        ) : mudancas.length === 0 ? (
          <Vazio icone={History} titulo="Nada foi preenchido neste prazo ainda." />
        ) : (
          <ol className="divide-y divide-[#e6eef0]">
            {mudancas.map((m) => (
              <li key={m.id} className="py-2.5 text-sm">
                <p className="text-foreground [overflow-wrap:anywhere]">
                  <span className="font-medium">{ROTULO_CAMPO[m.campo] ?? m.campo}</span>: {legivel(m.campo, m.de)} → {legivel(m.campo, m.para)}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  {m.por ? <AvatarPessoa nome={m.por} foto={fotos[chaveNome(m.por)]} className="size-5" /> : null}
                  {m.por ?? "—"}, {quando(m.em)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
