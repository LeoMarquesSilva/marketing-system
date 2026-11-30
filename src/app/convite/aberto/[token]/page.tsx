import { ConviteAbertoClient } from "@/components/festa-10-anos/convite-aberto-client";

export const dynamic = "force-dynamic";

/** Link aberto de convite (sem login e sem acompanhante), repassado por alguém do escritório. */
export default async function ConviteAbertoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ConviteAbertoClient token={token} />;
}
