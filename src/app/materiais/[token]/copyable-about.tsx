"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Texto padrão (estande virtual do TMA Brasil 2026); cada link pode ter o seu em event_public_shares.about_text. */
const DEFAULT_PARAGRAPHS = [
  "O Bismarchi | Pires Sociedade de Advogados é um escritório empresarial com sede em Campinas/SP e atuação nacional, especializado na condução de demandas jurídicas de alta complexidade.",
  "Com uma equipe de mais de 60 profissionais, atua de forma multidisciplinar em áreas como Reestruturação de Empresas, Direito Empresarial, Societário, Contratos Empresariais, M&A, Tributário e Trabalhista Empresarial.",
  "Atualmente, o escritório acompanha mais de 8 mil processos de aproximadamente 200 clientes ativos, representando mais de R$ 6 bilhões sob gestão jurídica.",
  "A atuação jurídica é apoiada por uma estrutura própria de tecnologia, dados e Operações Legais, desenvolvida para ampliar o controle das operações, a eficiência dos processos e a qualidade das informações utilizadas na tomada de decisão.",
  "Desde 2018, o Bismarchi | Pires figura entre os escritórios reconhecidos pelos principais rankings jurídicos do país, consolidando uma atuação marcada por excelência técnica, visão empresarial e inovação.",
] as const;

const DEFAULT_NOTE = "Conteúdo preparado para a seção “Sobre” do estande virtual.";

export function CopyableAbout({
  text,
  note,
}: {
  /** Parágrafos separados por linha em branco; vazio = texto padrão. */
  text?: string | null;
  note?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const custom = !!text?.trim();
  const paragraphs = custom
    ? text!.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    : [...DEFAULT_PARAGRAPHS];
  const aboutText = paragraphs.join("\n\n");
  const characters = [...aboutText].length;

  async function copyAbout() {
    await navigator.clipboard.writeText(aboutText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className="mb-12 overflow-hidden rounded-3xl bg-[#10263b] text-white shadow-[0_20px_70px_rgba(16,38,59,0.15)]">
      <div className="grid lg:grid-cols-[0.7fr_1.3fr]">
        <div className="border-b border-white/10 p-7 sm:p-9 lg:border-b-0 lg:border-r">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#e3bd74]">
            Texto institucional
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-[-0.035em]">
            Sobre o escritório
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-6 text-white/60">
            {note?.trim() || DEFAULT_NOTE}
          </p>
          {custom ? (
            <p className="mt-2 text-xs font-medium tracking-[0.08em] text-[#e3bd74]/80">
              {characters.toLocaleString("pt-BR")} caracteres
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void copyAbout()}
            className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#e3bd74] px-4 py-2.5 text-sm font-semibold text-[#10263b] transition hover:bg-[#efca84] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd74]"
          >
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            {copied ? "Texto copiado" : "Copiar texto"}
          </button>
        </div>

        <div className="space-y-5 p-7 text-sm leading-7 text-white/75 sm:p-9">
          {paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </div>
    </section>
  );
}
