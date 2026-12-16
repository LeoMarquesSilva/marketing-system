"use client";

import { DressCode, SaveToCalendar, Shell } from "./convite-client";

/** O convite só com as informações da festa, igual para todo mundo: sem nome, sem confirmação e sem gravar nada. */
export function ConviteInformacoes({ link }: { link: string }) {
  return (
    <Shell>
      <div className="space-y-5">
        <DressCode />
        <SaveToCalendar link={link} />
        <p className="text-center text-[12px] text-[#7b7f85]">Dúvidas? Fale com o seu contato no Bismarchi | Pires.</p>
      </div>
    </Shell>
  );
}
