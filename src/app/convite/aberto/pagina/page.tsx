import { ConviteAbertoPeloEndereco } from "@/components/festa-10-anos/convite-pelo-endereco";

// Página pronta, servida do cache para todo link /convite/aberto/<código> (rewrite no next.config.ts):
// responde na hora, sem depender de servidor "frio", e o WhatsApp sempre consegue montar a prévia.
export const dynamic = "force-static";

export default function ConviteAbertoPaginaPronta() {
  return <ConviteAbertoPeloEndereco />;
}
