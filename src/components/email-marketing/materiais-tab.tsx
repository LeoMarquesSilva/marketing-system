"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Bot,
  CalendarDays,
  Instagram,
  MessageCircle,
  Check,
  ClipboardCheck,
  Copy,
  Eye,
  ExternalLink,
  FileDown,
  Link2,
  Mail,
  MailOpen,
  MousePointerClick,
  PhoneCall,
  Send,
  Share2,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ORIGEM_ROTULO, type Origem } from "@/lib/leads/materiais";
import { ASSETS_PRODUTOS, MATERIAIS, materialPorSlug, type MaterialProduto } from "@/lib/leads/produtos";
import { PersonPhoto, teamMemberFor, useTeam } from "./email-marketing-visuals";
import { MicrosoftMark } from "./send-mode";
import { Funil } from "./materiais-funil";
import { PessoasDoMaterial } from "./materiais-pessoas";
import { useMaterialData, type Periodo } from "./materiais-dados";

const SITE = "https://www.orqestrai.com.br";
/** O último material aberto na aba fica guardado neste navegador. */
const CHAVE_MATERIAL = "orqestrai-materiais-escolhido";
const MATERIAL_PADRAO = "fim-da-escala-6x1";

function lerMaterialSalvo(): string | null {
  try {
    return window.localStorage.getItem(CHAVE_MATERIAL);
  } catch {
    return null;
  }
}

function ouvirArmazenamento(avisar: () => void) {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}

const LINKS: { origem: Origem; rotulo: string; dica: string }[] = [
  { origem: "instagram", rotulo: "Linktree / Instagram", dica: "o link da bio (Reels e stories)" },
  { origem: "whatsapp", rotulo: "WhatsApp", dica: "para mandar em conversas e grupos" },
  { origem: "linkedin", rotulo: "LinkedIn", dica: "posts e perfil dos sócios" },
];

const pct = (n: number, base: number) => (base > 0 ? Math.round((n / base) * 100) : 0);

function CopyLink({ url }: { url: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className="gap-1.5"
      onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 1500);
      }}
    >
      {copiado ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
      {copiado ? "Copiado" : "Copiar"}
    </Button>
  );
}

function LinksDialog({ open, onOpenChange, pagina }: { open: boolean; onOpenChange: (open: boolean) => void; pagina: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="shrink-0 border-b border-[#eaf2f5] px-6 py-5 pr-12 text-left">
          <DialogTitle className="text-[#0d2a38]">Links para divulgar o e-book</DialogTitle>
          <DialogDescription>Cada canal tem o seu link: assim a aba mostra de onde veio cada pessoa.</DialogDescription>
        </DialogHeader>
        <ul className="min-h-0 flex-1 divide-y divide-[#eaf2f5] overflow-y-auto">
          {LINKS.map((link) => {
            const url = `${SITE}${pagina}/${link.origem}`;
            return (
              <li key={link.origem} className="space-y-2 px-6 py-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#0d2a38]">{link.rotulo}</p>
                    <p className="text-xs text-[#5a717b]">{link.dica}</p>
                  </div>
                  <CopyLink url={url} />
                </div>
                <code className="block truncate rounded bg-[#f4f6f8] px-2 py-1 text-xs text-[#285f7a]" title={url}>
                  {url}
                </code>
              </li>
            );
          })}
        </ul>
        <p className="shrink-0 border-t border-[#eaf2f5] px-6 py-3 text-xs text-[#5a717b]">
          O e-mail da campanha leva o link de cada destinatário (continua com as 5 perguntas, como combinado com a Trabalhista).
        </p>
      </DialogContent>
    </Dialog>
  );
}

/** Aba Materiais: o caminho do e-book, do e-mail (ou do link nas redes) até o formulário e o download. */
/** Escolha do e-book: um botão por material, com a capa. */
function EscolhaMaterial({ material, onChange }: { material: MaterialProduto; onChange: (slug: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="E-book">
      {MATERIAIS.map((m) => {
        const ativo = m.id === material.id;
        return (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={ativo}
            onClick={() => onChange(m.slug)}
            className={cn(
              "flex items-center gap-2 rounded-lg border py-1.5 pl-1.5 pr-3 text-sm transition-colors",
              ativo ? "border-[#347796] bg-[#eaf2f5] font-medium text-[#0d2a38]" : "border-[#dce9eb] bg-white text-[#5a717b] hover:bg-[#f4f8fa]"
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${ASSETS_PRODUTOS}${m.capa}`} alt="" className="h-8 w-[23px] rounded-sm object-cover shadow-sm" />
            {m.nome}
          </button>
        );
      })}
    </div>
  );
}

export function MateriaisTab() {
  const [periodo, setPeriodo] = useState<Periodo>("30");
  const [linksAbertos, setLinksAbertos] = useState(false);
  const salvo = useSyncExternalStore(ouvirArmazenamento, lerMaterialSalvo, () => null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const escolher = (novo: string) => {
    setEscolhido(novo);
    try {
      window.localStorage.setItem(CHAVE_MATERIAL, novo);
    } catch {
      /* sem localStorage */
    }
  };
  const material = materialPorSlug(escolhido ?? salvo ?? MATERIAL_PADRAO) ?? MATERIAIS[0];
  const PAGINA = `/materiais/${material.slug}`;
  const { dados, erro } = useMaterialData(periodo, material);
  const team = useTeam();
  const socio = teamMemberFor(team, [material.socio.email], material.socio.nome);
  const maxDia = Math.max(1, ...(dados?.serie.map((s) => s.visitas + s.cadastros) ?? [1]));
  const campanha = dados?.campanhas[0] ?? null;
  const remetente = campanha ? teamMemberFor(team, [campanha.fromEmail], campanha.fromName) : null;
  const fe = dados?.funilEmail;
  const fc = dados?.funilCanais;

  return (
    <div className="space-y-5">
      <EscolhaMaterial material={material} onChange={escolher} />

      {/* O material */}
      <section className="flex flex-col gap-4 rounded-lg border border-[#dce9eb] bg-white p-4 shadow-sm md:flex-row md:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${ASSETS_PRODUTOS}${material.capa}`} alt="" className="w-14 shrink-0 rounded shadow-sm" />
          <div className="min-w-0">
            <p className="font-semibold text-[#0d2a38]">E-book &quot;{material.nome}&quot;</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#5a717b]">
              <span className="inline-flex items-center gap-1.5">
                <PersonPhoto name={socio?.name ?? material.socio.nome} photo={socio?.photo} size="xs" />
                {material.area} · {material.socio.tratamento}
              </span>
              {campanha && (
                <span className="inline-flex items-center gap-1.5">
                  <Send className="size-3.5" />
                  e-mail enviado {new Date(campanha.sentAt ?? "").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-lg border border-[#dce9eb] bg-white p-1" role="tablist" aria-label="Período">
            {(
              [
                ["7", "7 dias"],
                ["30", "30 dias"],
                ["tudo", "Tudo"],
              ] as [Periodo, string][]
            ).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={periodo === id}
                onClick={() => setPeriodo(id)}
                className={cn(
                  "h-8 rounded-md px-3 text-sm transition-colors",
                  periodo === id ? "bg-[#347796] font-medium text-white" : "text-[#5a717b] hover:bg-[#eaf2f5]"
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <Button variant="secondary" className="gap-1.5" onClick={() => setLinksAbertos(true)}>
            <Share2 className="size-4" />
            Links para divulgar
          </Button>
          <Button variant="outline" size="icon" asChild aria-label="Ver a página do e-book">
            <a href={`${SITE}${PAGINA}/instagram`} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" />
            </a>
          </Button>
        </div>
      </section>

      {erro ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {erro}
        </div>
      ) : !dados || !fc ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid gap-4 xl:grid-cols-2">
            <div className="h-72 animate-pulse rounded-lg border border-[#dce9eb] bg-white" />
            <div className="h-72 animate-pulse rounded-lg border border-[#dce9eb] bg-white" />
          </div>
          <div className="h-64 animate-pulse rounded-lg border border-[#dce9eb] bg-white" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3 xl:items-start">
            <Funil
              titulo="E-mail para os clientes"
              icone={
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#eaf2f5] text-[#285f7a]">
                  <Mail className="size-5" />
                </span>
              }
              subtitulo={
                campanha ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <MicrosoftMark />
                    pela caixa de
                    <PersonPhoto name={remetente?.name ?? campanha.fromName} photo={remetente?.photo} size="xs" />
                    {remetente?.name.split(" ")[0] ?? campanha.fromName}
                    {dados.campanhas.length > 1 && <> · {dados.campanhas.length} campanhas</>}
                  </span>
                ) : (
                  "Nenhuma campanha com o link do e-book no período"
                )
              }
              vazio="Quando a campanha sair, o caminho de cada cliente aparece aqui."
              etapas={[
                { id: "enviados", rotulo: "Receberam", valor: fe?.enviados ?? 0, icone: Send },
                { id: "abriram", rotulo: "Abriram", valor: fe?.abriram ?? 0, icone: MailOpen, dica: "Pessoas que abriram (sem os robôs de segurança)" },
                { id: "clicaram", rotulo: "Clicaram no link", valor: fe?.clicaram ?? 0, icone: MousePointerClick },
                { id: "responderam", rotulo: "Responderam o formulário", valor: fe?.responderam ?? 0, icone: ClipboardCheck },
                { id: "baixaram", rotulo: "Baixaram o e-book", valor: fe?.baixaram ?? 0, icone: FileDown },
                { id: "contato", rotulo: `Pediram contato do ${material.socio.tratamento}`, valor: fe?.pediramContato ?? 0, icone: PhoneCall },
              ]}
              nota={
                fe && fe.aberturasRobo + fe.cliquesRobo > 0 ? (
                  <>
                    Fora da conta: {fe.aberturasRobo} aberturas e {fe.cliquesRobo} cliques de robôs de segurança dos servidores dos clientes
                    {fe.soRobo > 0 && <> ({fe.soRobo} e-mails só o robô abriu até agora)</>}.
                  </>
                ) : undefined
              }
            />
            {(
              [
                {
                  id: "whatsapp" as const,
                  titulo: `WhatsApp do ${material.socio.tratamento}`,
                  subtitulo: (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <PersonPhoto name={socio?.name ?? material.socio.nome} photo={socio?.photo} size="xs" />
                      link {PAGINA}/whatsapp, que ele manda aos clientes
                    </span>
                  ),
                  icone: MessageCircle,
                  vazio: "Ninguém abriu a página pelo link do WhatsApp ainda.",
                },
                {
                  id: "instagram" as const,
                  titulo: "Instagram (link da bio)",
                  subtitulo: <>link {PAGINA}/instagram, no Linktree e nos stories</>,
                  icone: Instagram,
                  vazio: "Ninguém abriu a página pelo link do Instagram ainda.",
                },
              ]
            ).map((canal) => {
              const f = dados.funisPorCanal[canal.id];
              const Icone = canal.icone;
              return (
                <Funil
                  key={canal.id}
                  titulo={canal.titulo}
                  icone={
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#eaf2f5] text-[#285f7a]">
                      <Icone className="size-5" />
                    </span>
                  }
                  subtitulo={canal.subtitulo}
                  vazio={canal.vazio}
                  etapas={[
                    { id: "pessoas", rotulo: "Abriram a página", valor: f.pessoas, icone: Eye, dica: `${f.visitas} visitas` },
                    { id: "comecaram", rotulo: "Começaram a preencher", valor: f.comecaram, icone: MousePointerClick },
                    { id: "cadastros", rotulo: "Cadastraram", valor: f.cadastros, icone: UserPlus },
                    { id: "baixaram", rotulo: "Baixaram o e-book", valor: f.baixaram, icone: FileDown },
                    { id: "responderam", rotulo: `Responderam as ${material.perguntas.length} perguntas`, valor: f.responderam, icone: ClipboardCheck },
                    { id: "contato", rotulo: "Pediram contato", valor: f.pediramContato, icone: PhoneCall },
                  ]}
                />
              );
            })}
          </div>

          {dados.funisPorCanal.outros.pessoas + dados.funisPorCanal.outros.cadastros > 0 && (
            <p className="flex items-center gap-2 px-1 text-xs text-[#5a717b]">
              <Link2 className="size-3.5" />
              Outros caminhos (LinkedIn, site e link sem canal): {dados.funisPorCanal.outros.pessoas}{" "}
              {dados.funisPorCanal.outros.pessoas === 1 ? "pessoa abriu" : "pessoas abriram"} a página e{" "}
              {dados.funisPorCanal.outros.cadastros} {dados.funisPorCanal.outros.cadastros === 1 ? "cadastrou" : "cadastraram"}. O
              detalhe está em Por origem, abaixo.
            </p>
          )}
          {fc.visitasRobo > 0 && (
            <p className="flex items-center gap-2 px-1 text-xs text-[#5a717b]">
              <Bot className="size-3.5" />
              {fc.visitasRobo} visitas de robô (o link do e-mail aberto pelo filtro de segurança logo depois do envio) ficaram fora da conta.
            </p>
          )}
          {dados.equipe.visitas + dados.equipe.cadastros > 0 && (
            <p className="flex items-center gap-2 px-1 text-xs text-[#5a717b]">
              <UsersRound className="size-3.5" />
              Testes da equipe (quem estava logado no ORQESTRAI) ficaram fora da conta: {dados.equipe.visitas}{" "}
              {dados.equipe.visitas === 1 ? "visita" : "visitas"}
              {dados.equipe.cadastros > 0 &&
                ` e ${dados.equipe.cadastros} ${dados.equipe.cadastros === 1 ? "cadastro" : "cadastros"}`}
              .
            </p>
          )}

          <PessoasDoMaterial pessoas={dados.pessoas} material={material} />

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:items-start">
            <section className="rounded-lg border border-[#dce9eb] bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0d2a38]">
                  <CalendarDays className="size-4 text-[#3e84a8]" />
                  Por dia
                </h3>
                <span className="flex items-center gap-3 text-xs text-[#5a717b]">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-[#9cc3d6]" aria-hidden />
                    visitas
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-[#347796]" aria-hidden />
                    cadastros
                  </span>
                </span>
              </div>
              <div className="flex h-36 items-end gap-[3px]" role="img" aria-label="Visitas e cadastros por dia">
                {dados.serie.map((s) => (
                  <div
                    key={s.dia.toISOString()}
                    className="flex h-full min-w-0 flex-1 flex-col justify-end gap-[2px]"
                    title={`${s.dia.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}: ${s.visitas} visitas, ${s.cadastros} cadastros`}
                  >
                    {s.visitas > 0 && (
                      <span className="w-full rounded-t-sm bg-[#9cc3d6]" style={{ height: `${(s.visitas / maxDia) * 100}%`, minHeight: 3 }} />
                    )}
                    {s.cadastros > 0 && (
                      <span
                        className={cn("w-full bg-[#347796]", s.visitas > 0 ? "" : "rounded-t-sm")}
                        style={{ height: `${(s.cadastros / maxDia) * 100}%`, minHeight: 3 }}
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex justify-between text-xs text-[#5a717b]">
                <span>{dados.serie[0]?.dia.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}</span>
                <span>hoje</span>
              </div>
            </section>

            <section className="overflow-hidden rounded-lg border border-[#dce9eb] bg-white shadow-sm">
              <h3 className="border-b border-[#eaf2f5] px-4 py-3 text-sm font-semibold text-[#0d2a38]">Por origem</h3>
              {dados.porOrigem.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">Ninguém abriu a página neste período.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#5a717b]">
                      <th className="px-4 py-2 font-medium">Origem</th>
                      <th className="px-2 py-2 text-right font-medium">Pessoas</th>
                      <th className="px-2 py-2 text-right font-medium">Cadastros</th>
                      <th className="px-4 py-2 text-right font-medium">Conversão</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eaf2f5]">
                    {dados.porOrigem.map((o) => (
                      <tr key={o.origem}>
                        <td className="px-4 py-2.5 text-[#0d2a38]">{ORIGEM_ROTULO[o.origem as Origem] ?? o.origem}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{o.pessoas}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{o.cadastros}</td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#285f7a]">{o.pessoas ? `${pct(o.cadastros, o.pessoas)}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        </>
      )}

      <LinksDialog open={linksAbertos} onOpenChange={setLinksAbertos} pagina={PAGINA} />
    </div>
  );
}
