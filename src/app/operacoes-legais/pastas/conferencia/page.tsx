import { redirect } from "next/navigation";
import { PASTAS_CHECK_PATH } from "@/lib/access-control";

/** A antiga Conferência virou o Check da Central de Solicitações (02/12/2026): links antigos caem nele. */
export default function Page() {
  redirect(PASTAS_CHECK_PATH);
}
