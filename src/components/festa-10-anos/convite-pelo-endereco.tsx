"use client";

import { useSyncExternalStore } from "react";
import { ConviteCarregando, ConviteClient } from "./convite-client";
import { ConviteAbertoCarregando, ConviteAbertoClient } from "./convite-aberto-client";

const noSubscribe = () => () => {};
const readAddress = () => `${window.location.pathname}${window.location.search}`;

/**
 * Endereço da barra do navegador (no servidor, null). As páginas prontas dos convites são iguais para
 * todos os links (rewrite no next.config.ts), então o código do convite vem daqui, e não da rota.
 */
function useAddress(): URL | null {
  const address = useSyncExternalStore(noSubscribe, readAddress, () => null);
  return address === null ? null : new URL(address, "https://convite.local");
}

function tokenOf(url: URL): string {
  const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** /convite/<código>: convite pessoal do cliente. ?previa=1: alguém do escritório vê sem gravar. */
export function ConvitePeloEndereco() {
  const url = useAddress();
  if (!url) return <ConviteCarregando />;
  return <ConviteClient token={tokenOf(url)} preview={url.searchParams.get("previa") === "1"} />;
}

/** /convite/aberto/<código>: link aberto, repassado por alguém do escritório. */
export function ConviteAbertoPeloEndereco() {
  const url = useAddress();
  if (!url) return <ConviteAbertoCarregando />;
  return <ConviteAbertoClient token={tokenOf(url)} />;
}
