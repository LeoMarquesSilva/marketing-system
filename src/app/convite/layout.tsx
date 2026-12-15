import type { ReactNode } from "react";
import type { Metadata } from "next";
import localFont from "next/font/local";
import { CONVITE_PUBLIC_ORIGIN } from "@/lib/festa-convite";

/** Mesma dupla do comunicado da festa: Montserrat no corpo (substituta da Gotham) e Bebas Neue no título. */
const sans = localFont({
  src: "../../fonts/montserrat-latin-variable.woff2",
  weight: "400 700",
  variable: "--font-festa-sans",
  display: "swap",
});

const display = localFont({
  src: "../../fonts/bebas-neue-latin.woff2",
  weight: "400",
  variable: "--font-festa-display",
  display: "swap",
});

const PAGE_TITLE = "Convite · 10 anos | Bismarchi | Pires";
const PAGE_DESCRIPTION =
  "Celebre conosco os 10 anos do Bismarchi | Pires: 17/12, às 18h, na Fazenda Santa Margarida. Veja o dress code e confirme sua presença.";

// O mesmo título e a mesma imagem para todos os links: a prévia do WhatsApp não mostra dado do convidado.
// Imagem da prévia com endereço completo no domínio com www: o sem www redireciona, e o WhatsApp às vezes não segue.
const PREVIEW_IMAGE = {
  url: `${CONVITE_PUBLIC_ORIGIN}/festa-10-anos/convite-previa.jpg`,
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "Convite para a festa de 10 anos do Bismarchi | Pires, em 17 de dezembro de 2026, às 18h, na Fazenda Santa Margarida, em Campinas/SP",
};

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    siteName: "Bismarchi | Pires",
    locale: "pt_BR",
    type: "website",
    images: [PREVIEW_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: [PREVIEW_IMAGE],
  },
};

export default function ConviteLayout({ children }: { children: ReactNode }) {
  return <div className={`${sans.variable} ${display.variable}`}>{children}</div>;
}
