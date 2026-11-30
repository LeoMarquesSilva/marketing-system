"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Handshake, LoaderCircle, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { etapaDoAcordo, rotuloDaEtapa, rotuloDoStatus, type Negociacao } from "@/lib/processos/negociacao";
import { cn } from "@/lib/utils";
import { Selo } from "../vistagem/ui";
import { formatarDataHora, mensagemDeErro, processosApi } from "./processos-api";

const BASE = "/acordos-trabalhistas";

/**
 * Na ficha de um processo trabalhista: se ele está em acordos (e em que etapa da esteira), com o atalho para a
 * negociação dele na aba Acordos; fora de acordos, o botão para incluir.
 */
export function AcordoNaFicha({ processoId, onFeito, onErro }: { processoId: string; onFeito: (mensagem: string) => void; onErro: (mensagem: string) => void }) {
  const [estado, setEstado] = useState<{ negociacao: Negociacao; esteira: boolean } | null>(null);
  const [versao, setVersao] = useState(0);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let ativo = true;
    processosApi.get<{ negociacao: Negociacao; esteira: boolean }>(`${BASE}/${processoId}`).then(
      (resposta) => {
        if (ativo) setEstado({ negociacao: resposta.negociacao, esteira: resposta.esteira });
      },
      () => {
        if (ativo) setEstado(null);
      }
    );
    return () => {
      ativo = false;
    };
  }, [processoId, versao]);

  // Sem a migration da esteira, todo processo conta como em acordos: a faixa não mostra nada para não confundir.
  if (!estado?.esteira) return null;
  const n = estado.negociacao;

  async function mudar(acao: "incluir" | "retirar") {
    setOcupado(true);
    try {
      await processosApi.post(BASE, { acao, processoIds: [processoId] });
      onFeito(acao === "incluir" ? "Processo incluído em acordos: ele está em Acordos › Preparar e enviar." : "Processo retirado de acordos. A negociação e o histórico ficam guardados.");
      setVersao((atual) => atual + 1);
    } catch (falha) {
      onErro(mensagemDeErro(falha));
    } finally {
      setOcupado(false);
    }
  }

  if (!n.emAcordos) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-[#c9dde6] bg-white px-4 py-2.5 text-sm">
        <Handshake className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="text-muted-foreground">Fora de acordos.</span>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => void mudar("incluir")} disabled={ocupado}>
          {ocupado ? <LoaderCircle className="animate-spin" /> : <Plus />} Incluir em acordos
        </Button>
      </div>
    );
  }

  const etapa = etapaDoAcordo(n.status);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-2.5 text-sm", "border-[#c8c6dc] bg-[#f4f3fa]")}>
      <span className="flex items-center gap-2 font-semibold text-[#2f2d52]">
        <Handshake className="size-4 shrink-0" aria-hidden /> Em acordos
      </span>
      <Selo tom="etiqueta" titulo={rotuloDoStatus(n.status)}>
        {rotuloDaEtapa(etapa)}
      </Selo>
      <span className="text-xs text-[#48466e]">
        {[
          n.incluidoEm ? `incluído em ${formatarDataHora(n.incluidoEm)}${n.incluidoPorNome ? ` por ${n.incluidoPorNome}` : ""}` : null,
          n.enviadoEm ? `e-mail enviado em ${formatarDataHora(n.enviadoEm)}` : null,
          n.respondidoEm ? `respondido em ${formatarDataHora(n.respondidoEm)}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
      <div className="ml-auto flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => void mudar("retirar")} disabled={ocupado} title="Tira o processo de acordos (a negociação fica guardada)">
          {ocupado ? <LoaderCircle className="animate-spin" /> : <X />} Retirar
        </Button>
        <Button asChild size="sm">
          <Link href={`/operacoes-legais/processos/trabalhista?aba=acordos&processo=${processoId}`}>
            Abrir em Acordos <ArrowRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}
