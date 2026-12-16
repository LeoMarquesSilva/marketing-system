import type { Metadata } from "next";
import { ConviteInformacoes } from "@/components/festa-10-anos/convite-informacoes";
import { CONVITE_PUBLIC_ORIGIN } from "@/lib/festa-convite";

// Link único para repassar a quem só precisa das informações: não identifica ninguém nem pede confirmação.
export const dynamic = "force-static";

const TITLE = "Convite · 10 anos | Bismarchi | Pires";
const DESCRIPTION = "Celebre conosco os 10 anos do Bismarchi | Pires: 17/12, às 18h, na Fazenda Santa Margarida. Veja o local e o dress code.";
const IMAGE = { url: `${CONVITE_PUBLIC_ORIGIN}/festa-10-anos/convite-previa.jpg`, width: 1200, height: 630, type: "image/jpeg" };

// A descrição do convite pessoal fala em confirmar presença; aqui não há o que confirmar.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "Bismarchi | Pires", locale: "pt_BR", type: "website", images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

export default function ConviteInformacoesPage() {
  return <ConviteInformacoes link={`${CONVITE_PUBLIC_ORIGIN}/convite/10-anos`} />;
}
