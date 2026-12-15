import type { Metadata } from "next";
import { ListaConfirmadosClient } from "@/components/festa-10-anos/lista-confirmados-client";

// A página é a mesma moldura para qualquer código (fica pronta no cache); os dados vêm da API, que confere o link.
export const dynamic = "force-static";
export const generateStaticParams = () => [];

const PAGE_TITLE = "Lista de confirmados · 10 anos | Bismarchi | Pires";
const PAGE_DESCRIPTION = "Confirmados da festa de 10 anos do Bismarchi | Pires, para a organização do evento.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  referrer: "no-referrer",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  openGraph: { title: PAGE_TITLE, description: PAGE_DESCRIPTION, siteName: "Bismarchi | Pires", locale: "pt_BR", type: "website" },
  // O layout de /convite traz o título e a imagem do convite: aqui a prévia fala da lista.
  twitter: { card: "summary", title: PAGE_TITLE, description: PAGE_DESCRIPTION },
};

/** Lista de confirmados da festa para a organizadora (sem login, só leitura). */
export default async function ListaConfirmadosPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ListaConfirmadosClient token={token} />;
}
