"use client";

import { Fragment, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { LIMITE_TEXTO } from "@/lib/gestao-prazos/tipos";
import { cn } from "@/lib/utils";
import { chaveNome } from "@/lib/vistagem/agendamento";
import { AvatarPessoa } from "../vistagem/combobox-busca";

/* A tabela das abas da Gestão de Prazos: em linhas, como a planilha. */

/** Verde: a equipe preenche. Azul: vem do VIOS. São as cores do cabeçalho da planilha. */
type Grupo = "juridico" | "vios" | "registro";

const COR_DO_GRUPO: Record<Grupo, string> = {
  juridico: "bg-[#dff0d8] text-[#234d17]",
  vios: "bg-[#dcf0fa] text-[#154a63]",
  registro: "bg-[#f1f5f6] text-muted-foreground",
};

export interface Coluna {
  rotulo: string;
  grupo: Grupo;
  largura: string;
}

/** Linha da tabela; em tela estreita, o cartão. */
export const LINHA = "grid grid-cols-2 gap-x-3 gap-y-3 px-4 py-3 transition-colors duration-700 @xl:grid-cols-3 @3xl:table-row";

/** Com largura, é uma tabela como a planilha; em tela estreita, cada linha vira um cartão com os rótulos. */
export function Tabela({ colunas, rotuladaPor, className, children }: { colunas: Coluna[]; rotuladaPor: string; /** Largura mínima da tabela. */ className: string; children: ReactNode }) {
  return (
    <div className="@3xl:overflow-x-auto">
      <table aria-labelledby={rotuladaPor} className={cn("block w-full border-collapse text-left text-[0.8125rem] @3xl:table @3xl:table-fixed", className)}>
        <thead className="hidden @3xl:table-header-group">
          <tr>
            {colunas.map((c) => (
              <th
                key={c.rotulo}
                scope="col"
                className={cn("border-b border-r border-[#c9d8dc] px-1 py-1.5 text-center align-middle text-xs font-semibold leading-4 last:border-r-0", COR_DO_GRUPO[c.grupo], c.largura)}
              >
                {c.rotulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block divide-y divide-[#dce6e9] @3xl:table-row-group">{children}</tbody>
      </table>
    </div>
  );
}

/**
 * Campo com uma nota opcional, como o parêntese que a equipe escrevia na célula da planilha. Sem nota, só o lápis ao lado;
 * a linha cresce apenas quando há texto. Salva no Enter ou ao sair; Esc desfaz.
 */
export function ComNota({
  valor,
  rotulo,
  aoSalvar,
  somenteLeitura = false,
  children,
}: {
  valor: string | null;
  rotulo: string;
  aoSalvar: (valor: string | null) => void;
  somenteLeitura?: boolean;
  children: ReactNode;
}) {
  const [rascunho, setRascunho] = useState<string | null>(null);
  const concluir = () => {
    const texto = (rascunho ?? "").trim() || null;
    setRascunho(null);
    if (texto !== valor) aoSalvar(texto);
  };
  const foco = "cursor-pointer rounded-sm transition-colors duration-150 hover:text-[#285f7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]";
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        {children}
        {somenteLeitura || valor || rascunho !== null ? null : (
          <button type="button" onClick={() => setRascunho("")} title={`Escrever ${rotulo.toLowerCase()}`} aria-label={`Escrever ${rotulo.toLowerCase()}`} className={cn("shrink-0 p-1 text-muted-foreground", foco)}>
            <Pencil className="size-3" aria-hidden />
          </button>
        )}
      </div>
      {rascunho !== null ? (
        <input
          autoFocus
          value={rascunho}
          maxLength={LIMITE_TEXTO}
          aria-label={rotulo}
          placeholder={rotulo}
          onChange={(e) => setRascunho(e.target.value)}
          onBlur={concluir}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setRascunho(null);
          }}
          className="h-7 w-full min-w-0 rounded-md border border-[#47cdd0] bg-white px-2 text-xs outline-none ring-[3px] ring-[#47cdd0]/18"
        />
      ) : !valor ? null : somenteLeitura ? (
        <p className="text-foreground [overflow-wrap:anywhere]">{valor}</p>
      ) : (
        <button type="button" onClick={() => setRascunho(valor)} aria-label={`Editar ${rotulo.toLowerCase()}: ${valor}`} className={cn("block w-full text-left text-foreground [overflow-wrap:anywhere]", foco)}>
          {valor}
        </button>
      )}
    </div>
  );
}

/** Célula da tabela; no cartão, com o rótulo da coluna em cima. */
export function Celula({ rotulo, className, titulo, children }: { rotulo: string; className?: string; titulo?: string; children: ReactNode }) {
  return (
    <td title={titulo} className={cn("block min-w-0 space-y-1 @3xl:table-cell @3xl:space-y-0 @3xl:border-r @3xl:border-[#dce6e9] @3xl:px-1.5 @3xl:py-1.5 @3xl:align-middle @3xl:last:border-r-0", className)}>
      <span className="block text-xs font-medium text-muted-foreground @3xl:hidden">{rotulo}</span>
      {children}
    </td>
  );
}

/** "EMENDA/ADITAMENTO À INICIAL": a linha pode quebrar depois da barra, e não no meio da palavra. */
export function quebravel(texto: string): ReactNode {
  return texto.split("/").map((parte, i) => (
    <Fragment key={i}>
      {i ? (
        <>
          /<wbr />
        </>
      ) : null}
      {parte}
    </Fragment>
  ));
}

/** Foto e nome de cada pessoa, um embaixo do outro. */
export function Pessoas({ nomes, fotos }: { nomes: string[]; fotos: Record<string, string> }) {
  if (!nomes.length) return "—";
  return (
    <ul className="space-y-1">
      {nomes.map((nome) => (
        <li key={nome} className="flex min-w-0 items-center gap-1.5">
          <AvatarPessoa nome={nome} foto={fotos[chaveNome(nome)]} />
          <span className="min-w-0 leading-4 text-foreground">{nome}</span>
        </li>
      ))}
    </ul>
  );
}
