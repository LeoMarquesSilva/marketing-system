"use client";

import type { ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import { chaveNome, separarNomes } from "@/lib/vistagem/agendamento";
import { CONTAGENS_PRAZO, type ContagemPrazo } from "@/lib/vistagem/dias-uteis";
import { cn } from "@/lib/utils";
import { AvatarPessoa, ComboboxBusca, type OpcaoBusca } from "./combobox-busca";

/**
 * Campos do cartão de uma tarefa, usados pela Vistagem e pelo painel de tarefas de Processos e da Entrada de clientes
 * (17/12/2026). Saíram de `juridico-client.tsx` para as outras telas não carregarem a Vistagem inteira.
 */

/** Parte do cartão da tarefa ("O que", "Prazo", "Quem"): título pequeno com ícone e os campos embaixo. */
export function BlocoTarefa({ titulo, icone: Icone, acao, children }: { titulo: string; icone: LucideIcon; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold uppercase text-[#285f7a]">
        <Icone className="size-3.5 shrink-0" aria-hidden />
        {titulo}
        {acao ? <span className="normal-case">{acao}</span> : null}
      </h3>
      {children}
    </section>
  );
}

/** Úteis ou corridos, no visual do Segmented e na altura dos atalhos de dias e da data fatal. */
export function ContagemDoPrazo({ rotulo, valor, onChange }: { rotulo: string; valor: ContagemPrazo; onChange: (contagem: ContagemPrazo) => void }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="inline-flex h-10 shrink-0 rounded-md border border-input bg-white p-0.5">
      {CONTAGENS_PRAZO.map((contagem) => {
        const marcado = valor === contagem;
        return (
          <button
            key={contagem}
            type="button"
            role="radio"
            aria-checked={marcado}
            onClick={() => onChange(contagem)}
            className={cn(
              "inline-flex items-center justify-center rounded-[5px] px-2.5 text-xs transition-colors duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50",
              marcado ? "bg-[#347796] font-medium text-white" : "text-muted-foreground hover:bg-[#47cdd0]/10 hover:text-foreground"
            )}
          >
            {contagem === "uteis" ? "Úteis" : "Corridos"}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Opções de Responsável e Revisor: as pessoas da área da publicação, com foto, e a lista inteira do VIOS para a
 * exceção (`ampliar`, null quando não há filtro). Quem já está escolhido vale mesmo fora da área.
 */
export interface PessoasDoCampo {
  opcoes: OpcaoBusca[];
  ampliar: { todas: OpcaoBusca[]; area: string } | null;
  foto: (nome: string) => string | null;
}

/** Um ou mais responsáveis; a fila do robô recebe os nomes separados por vírgula. */
export function CampoResponsaveis({
  pessoas,
  valor,
  onChange,
  rotulo,
  dica,
  vazio,
}: {
  pessoas: PessoasDoCampo;
  valor: string;
  onChange: (valor: string) => void;
  rotulo: string;
  dica?: string | null;
  /** Pode ficar sem ninguém: o que aparece no campo vazio (ex.: "O da pasta"). Sem isso, o vazio fica em vermelho. */
  vazio?: string;
}) {
  const nomes = separarNomes(valor);
  const escolhidos = new Set(nomes.map(chaveNome));
  const livres = (lista: OpcaoBusca[]) => lista.filter((opcao) => !escolhidos.has(chaveNome(opcao.nome)));
  return (
    <div className="space-y-1.5">
      {/* Os escolhidos ficam dentro do campo: com uma pessoa, ele tem a altura do Revisor ao lado. */}
      <ComboboxBusca
        antes={
          nomes.length ? (
            <ul className="contents" aria-label={rotulo}>
              {nomes.map((nome) => (
                <li key={nome} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-[#dce9eb] bg-[#f7fbfc] pl-1 pr-0.5 text-sm text-foreground">
                  <AvatarPessoa nome={nome} foto={pessoas.foto(nome)} className="size-5" />
                  <span className="truncate">{nome}</span>
                  <button
                    type="button"
                    className="rounded p-1 text-muted-foreground hover:bg-[#47cdd0]/15 hover:text-foreground"
                    aria-label={`Tirar ${nome}`}
                    onMouseDown={(evento) => evento.preventDefault()}
                    onClick={() => onChange(nomes.filter((item) => item !== nome).join(", "))}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null
        }
        opcoes={livres(pessoas.opcoes)}
        ampliar={pessoas.ampliar ? { ...pessoas.ampliar, todas: livres(pessoas.ampliar.todas) } : null}
        pessoas
        valor=""
        onChange={(nome) => nome && onChange([...nomes, nome].join(", "))}
        placeholder={nomes.length ? "Adicionar outro…" : (vazio ?? "Digite para buscar…")}
        rotulo={nomes.length ? `Adicionar responsável à ${rotulo.toLowerCase()}` : rotulo}
        invalido={!nomes.length && !vazio}
      />
      {dica ? <span className="block text-xs text-muted-foreground">{dica}</span> : null}
    </div>
  );
}
