"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { CircleAlert, CircleCheck, ClipboardList, CloudUpload, Landmark, LoaderCircle, Mail, MessageCircle, Minus, Newspaper, Play, Plus, Save, Send, Timer, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/auth-context";
import { isAdminRole } from "@/lib/access-control";
import { hojeEmBrasilia } from "@/lib/audiencias/agenda";
import { DURACAO_PADRAO, ROTULO_TIPO, type PessoaPauta, type TipoAudiencia } from "@/lib/audiencias/tipos";
import { cn } from "@/lib/utils";
import { Aviso, Carregando, Painel, PainelTopo, Secao, Selo } from "../vistagem/ui";
import { AcessoPauta, Avatar, Chave, mensagemDeErro, pautaApi, quando, type DadosDaPauta } from "./comum";

interface Config {
  duracoes: Partial<Record<TipoAudiencia, number>>;
  whatsapp: { ligado: boolean; grupo: string | null; instancia: string | null };
  outlook: { ligado: boolean; organizador: string | null };
  tribunais: string[];
}

const TIPOS_DURACAO: TipoAudiencia[] = ["una", "inicial", "conciliacao", "instrucao", "pericia", "julgamento", "sessao"];

/** Ícone e nome de cada fonte de leitura. */
const FONTE: Record<string, { icone: LucideIcon; nome: (tribunal: string | null) => string; detalhe: string }> = {
  pje: { icone: Landmark, nome: (t) => `PJe ${t ?? ""}`.trim(), detalhe: "Minha Pauta" },
  djen: { icone: Newspaper, nome: () => "DJEN", detalhe: "Intimações" },
  vios: { icone: ClipboardList, nome: () => "VIOS", detalhe: "Relatório de tarefas" },
};

export function ConfiguracoesClient() {
  return (
    <AcessoPauta>
      <Configuracoes />
    </AcessoPauta>
  );
}

function Configuracoes() {
  const { profile } = useAuth();
  const admin = isAdminRole(profile);
  const [pessoas, setPessoas] = useState<PessoaPauta[] | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [modos, setModos] = useState<{ outlook: string; whatsapp: string } | null>(null);
  const [leituras, setLeituras] = useState<DadosDaPauta["leituras"]>([]);
  const [aviso, setAviso] = useState<{ tom: "sucesso" | "erro" | "info"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    try {
      // "Hoje" no horário de Brasília (em UTC, depois das 21h já seria amanhã).
      const hoje = hojeEmBrasilia();
      const [p, c, d] = await Promise.all([
        pautaApi.get<{ pessoas: PessoaPauta[] }>("/pessoas"),
        pautaApi.get<{ config: Config; modos: { outlook: string; whatsapp: string } }>("/config"),
        pautaApi.get<DadosDaPauta>(`?de=${hoje}&ate=${hoje}`),
      ]);
      setPessoas(p.pessoas);
      setConfig(c.config);
      setModos(c.modos);
      setLeituras(d.leituras);
    } catch (e) {
      setAviso({ tom: "erro", texto: mensagemDeErro(e) });
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function acao(nome: string, fazer: () => Promise<string>) {
    setOcupado(nome);
    setAviso(null);
    try {
      setAviso({ tom: "sucesso", texto: await fazer() });
    } catch (e) {
      setAviso({ tom: "erro", texto: mensagemDeErro(e) });
    } finally {
      setOcupado(null);
    }
  }

  async function salvarPessoa(id: string, campos: Partial<PessoaPauta>) {
    try {
      const { pessoa } = await pautaApi.patch<{ pessoa: PessoaPauta }>("/pessoas", { id, ...campos });
      setPessoas((lista) => (lista ?? []).map((p) => (p.id === id ? pessoa : p)));
    } catch (e) {
      setAviso({ tom: "erro", texto: mensagemDeErro(e) });
    }
  }

  if (!pessoas || !config) return <Carregando rotulo="Carregando as configurações" />;

  const ativas = pessoas.filter((p) => p.ativo).length;

  return (
    <div className="space-y-4">
      {!admin ? <Aviso tom="info">Só administradores mudam estas configurações. Você pode consultar.</Aviso> : null}
      {aviso ? <Aviso tom={aviso.tom}>{aviso.texto}</Aviso> : null}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Painel data-tour="pt-config-equipe">
          <PainelTopo
            titulo={
              <span className="flex items-center gap-2">
                <Users className="size-4 text-[#3e84a8]" aria-hidden />
                Equipe da pauta · {ativas} {ativas === 1 ? "ativa" : "ativas"}
              </span>
            }
            descricao="Nome como o VIOS escreve, e-mail para o convite do Outlook e WhatsApp para a marcação no grupo."
          >
            {admin ? (
              <Button
                size="sm"
                variant="outline"
                disabled={ocupado === "semear"}
                onClick={() =>
                  void acao("semear", async () => {
                    const r = await pautaApi.post<{ novas: number; total: number }>("/pessoas");
                    await carregar();
                    return r.novas ? `${r.novas} pessoa(s) trazida(s) do cadastro do VIOS.` : "A equipe trabalhista já está toda na pauta.";
                  })
                }
              >
                {ocupado === "semear" ? <LoaderCircle className="animate-spin" /> : <UserPlus />}
                Trazer a equipe do VIOS
              </Button>
            ) : null}
          </PainelTopo>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-[#e6eef0] bg-[#f7fbfc] text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Pessoa</th>
                  <th className="px-2 py-2 font-medium">E-mail</th>
                  <th className="px-2 py-2 font-medium">WhatsApp</th>
                  <th className="px-2 py-2 text-center font-medium">Faz audiência</th>
                  <th className="px-2 py-2 text-center font-medium">Coordenação</th>
                  <th className="px-2 py-2 pr-4 text-center font-medium">Ativa</th>
                </tr>
              </thead>
              <tbody>
                {pessoas.map((p) => (
                  <LinhaPessoa key={p.id} pessoa={p} admin={admin} aoSalvar={(campos) => void salvarPessoa(p.id, campos)} />
                ))}
              </tbody>
            </table>
          </div>
        </Painel>

        <div className="space-y-4">
          <Painel data-tour="pt-config-leituras">
            <PainelTopo titulo="Leituras" descricao="O robô lê a Minha Pauta do PJe; depois de cada leitura a pauta é conferida com o VIOS. A rotina confere o DJEN e manda os avisos." />
            <Secao>
              {leituras.length ? (
                <ul className="divide-y divide-[#eef3f5]">
                  {leituras.map((l) => {
                    const fonte = FONTE[l.fonte] ?? { icone: ClipboardList, nome: () => l.fonte, detalhe: "" };
                    return (
                      <li key={l.fonte + (l.tribunal ?? "")} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-[#e8f8f8] text-[#347796]" aria-hidden>
                          <fonte.icone className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{fonte.nome(l.tribunal)}</span>
                          <span className="block text-xs text-muted-foreground">
                            {fonte.detalhe}
                            {fonte.detalhe ? " · " : ""}
                            {l.total} {l.total === 1 ? "registro" : "registros"}
                          </span>
                        </span>
                        <Selo tom={l.erro ? "perigo" : "sucesso"} icone={l.erro ? CircleAlert : CircleCheck} titulo={l.erro ?? undefined}>
                          {l.erro ? "Falhou" : quando(l.iniciadaEm)}
                        </Selo>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhuma leitura ainda. O robô da pauta grava aqui a cada rodada.</p>
              )}
              {admin ? (
                <div className="flex flex-wrap gap-2 border-t border-[#eef3f5] pt-3">
                  <input
                    ref={arquivo}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      void acao("vios", async () => {
                        const r = await pautaApi.enviarArquivo<{ vios: { lidas: number; conferidas: number; divergentes: number; soNoVios: number } }>(f);
                        await carregar();
                        return `${r.vios.lidas} audiência(s) no relatório; ${r.vios.conferidas} conferida(s) com o PJe, ${r.vios.divergentes} com data diferente, ${r.vios.soNoVios} só no VIOS.`;
                      });
                    }}
                  />
                  <Button size="sm" variant="outline" onClick={() => arquivo.current?.click()} disabled={ocupado === "vios"}>
                    {ocupado === "vios" ? <LoaderCircle className="animate-spin" /> : <CloudUpload />}
                    Subir relatório do VIOS (CSV)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ocupado === "rotina"}
                    onClick={() =>
                      void acao("rotina", async () => {
                        await pautaApi.post("/rotina");
                        await carregar();
                        return "Rotina rodada: conferência com o VIOS, DJEN, convites e avisos do horário.";
                      })
                    }
                  >
                    {ocupado === "rotina" ? <LoaderCircle className="animate-spin" /> : <Play />}
                    Rodar a rotina agora
                  </Button>
                </div>
              ) : null}
            </Secao>
          </Painel>
          <ConfigAvisos
            key={JSON.stringify(config)}
            config={config}
            modos={modos}
            admin={admin}
            salvando={ocupado === "config"}
            aoSalvar={(c) =>
              void acao("config", async () => {
                setConfig((await pautaApi.put<{ config: Config }>("/config", c)).config);
                return "Configuração salva.";
              })
            }
          />
        </div>
      </div>
    </div>
  );
}

function LinhaPessoa({ pessoa, admin, aoSalvar }: { pessoa: PessoaPauta; admin: boolean; aoSalvar: (campos: Partial<PessoaPauta>) => void }) {
  const [email, setEmail] = useState(pessoa.email ?? "");
  const [whatsapp, setWhatsapp] = useState(pessoa.whatsapp ?? "");
  const alterado = email !== (pessoa.email ?? "") || whatsapp !== (pessoa.whatsapp ?? "");
  const chave = (campo: "fazAudiencia" | "coordenacao" | "ativo", rotulo: string) => (
    <span className="flex justify-center">
      <Chave rotulo={`${rotulo}: ${pessoa.nomeCurto}`} ligado={pessoa[campo]} desabilitado={!admin} aoMudar={(v) => aoSalvar({ [campo]: v })} />
    </span>
  );
  return (
    <tr className={cn("border-b border-[#e6eef0] last:border-b-0", !pessoa.ativo && "bg-[#fafcfc]")}>
      <td className="px-4 py-2.5">
        <span className={cn("flex items-center gap-2.5", !pessoa.ativo && "opacity-60")}>
          <Avatar pessoa={pessoa} className="size-8" />
          <span className="min-w-0">
            <span className="block truncate font-medium">{pessoa.nomeVios}</span>
            <span className="block truncate text-xs text-muted-foreground">{pessoa.cargo ?? "Sem cargo no VIOS"}</span>
          </span>
        </span>
      </td>
      <td className="px-2 py-2.5">
        <Input className="h-9 w-52" type="email" value={email} disabled={!admin} onChange={(e) => setEmail(e.target.value)} placeholder="nome@…" aria-label={`E-mail de ${pessoa.nomeCurto}`} />
      </td>
      <td className="px-2 py-2.5">
        <span className="flex items-center gap-1.5">
          <Input className="h-9 w-40" inputMode="tel" value={whatsapp} disabled={!admin} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(19) 9…" aria-label={`WhatsApp de ${pessoa.nomeCurto}`} />
          {alterado && admin ? (
            <Button size="icon-sm" aria-label={`Salvar e-mail e WhatsApp de ${pessoa.nomeCurto}`} title="Salvar" onClick={() => aoSalvar({ email: email || null, whatsapp: whatsapp || null })}>
              <Save />
            </Button>
          ) : null}
        </span>
      </td>
      <td className="px-2 py-2.5">{chave("fazAudiencia", "Faz audiência")}</td>
      <td className="px-2 py-2.5">{chave("coordenacao", "Coordenação")}</td>
      <td className="px-2 py-2.5 pr-4">{chave("ativo", "Ativa")}</td>
    </tr>
  );
}

/**
 * Antes de ligar os convites para a equipe: manda o convite de uma audiência real só para um e-mail (o de quem testa),
 * com "[TESTE]" no título, para ver no Outlook como fica. Sai mesmo em modo teste; precisa da caixa organizadora salva.
 */
function ConviteDeTeste({ organizadorSalvo }: { organizadorSalvo: boolean }) {
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [retorno, setRetorno] = useState<{ tom: "sucesso" | "erro"; texto: string } | null>(null);

  async function mandar() {
    setEnviando(true);
    setRetorno(null);
    try {
      const r = await pautaApi.post<{ para: string; assunto: string; processo: string; organizador: string }>("/convite-teste", { email });
      setRetorno({ tom: "sucesso", texto: `Convite "${r.assunto}" (processo ${r.processo}) mandado de ${r.organizador} para ${r.para}. Confira no Outlook e depois recuse ou apague.` });
    } catch (e) {
      setRetorno({ tom: "erro", texto: mensagemDeErro(e) });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2 rounded-md bg-[#f7fbfc] p-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#285f7a]">
        <Send className="size-3.5" aria-hidden />
        Convite de teste
      </p>
      <p className="text-xs text-muted-foreground">
        Manda o convite da próxima audiência só para o e-mail abaixo, com [TESTE] no título, para ver no Outlook antes de ligar para a equipe.
        {organizadorSalvo ? null : " Salve antes a caixa organizadora: é ela quem manda o convite."}
      </p>
      <div className="flex gap-2">
        <Input className="h-9 min-w-0 flex-1 bg-white" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu e-mail do escritório" aria-label="E-mail para o convite de teste" />
        <Button size="sm" variant="outline" onClick={() => void mandar()} disabled={enviando || !email.trim() || !organizadorSalvo}>
          {enviando ? <LoaderCircle className="animate-spin" /> : <Send />}
          Mandar
        </Button>
      </div>
      {retorno ? <Aviso tom={retorno.tom}>{retorno.texto}</Aviso> : null}
    </div>
  );
}

/** Uma chave com o que ela faz ao lado (no lugar da caixa de marcar do navegador). */
function LinhaDaChave({ icone: Icone, titulo, descricao, children }: { icone: LucideIcon; titulo: string; descricao: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-[#e8f8f8] text-[#347796]" aria-hidden>
        <Icone className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{titulo}</span>
        <span className="block text-xs text-muted-foreground">{descricao}</span>
      </span>
      {children}
    </div>
  );
}

/** Minutos com − e + (no lugar do campo numérico do navegador), de 10 em 10. */
function Minutos({ valor, aoMudar, desabilitado, rotulo }: { valor: number; aoMudar: (v: number) => void; desabilitado: boolean; rotulo: string }) {
  const mudar = (delta: number) => aoMudar(Math.min(600, Math.max(10, valor + delta)));
  return (
    <span className="inline-flex items-center rounded-md border border-input bg-white" role="group" aria-label={rotulo}>
      <Button type="button" size="icon-sm" variant="ghost" className="rounded-r-none" disabled={desabilitado || valor <= 10} onClick={() => mudar(-10)} aria-label={`${rotulo}: menos 10 minutos`}>
        <Minus />
      </Button>
      <span className="min-w-16 text-center text-sm font-medium tabular-nums" aria-live="polite">
        {valor} min
      </span>
      <Button type="button" size="icon-sm" variant="ghost" className="rounded-l-none" disabled={desabilitado || valor >= 600} onClick={() => mudar(10)} aria-label={`${rotulo}: mais 10 minutos`}>
        <Plus />
      </Button>
    </span>
  );
}

function ConfigAvisos({
  config,
  modos,
  admin,
  salvando,
  aoSalvar,
}: {
  config: Config;
  modos: { outlook: string; whatsapp: string } | null;
  admin: boolean;
  salvando: boolean;
  aoSalvar: (c: Partial<Config>) => void;
}) {
  const [rascunho, setRascunho] = useState(config);
  const mudou = JSON.stringify(rascunho) !== JSON.stringify(config);
  const ambiente = (modo: string | undefined) => (modo === "real" ? "envio real" : modo === "off" ? "desligado" : "modo teste (registra sem enviar)");
  return (
    <Painel data-tour="pt-config-avisos">
      <PainelTopo titulo="Avisos e convites" descricao="O envio de verdade precisa desta chave ligada e do modo real no ambiente.">
        {admin ? (
          <Button size="sm" onClick={() => aoSalvar(rascunho)} disabled={!mudou || salvando}>
            {salvando ? <LoaderCircle className="animate-spin" /> : <Save />}
            Salvar
          </Button>
        ) : null}
      </PainelTopo>
      <Secao titulo="WhatsApp no grupo da área">
        <LinhaDaChave icone={MessageCircle} titulo="Mandar avisos no grupo" descricao={`Ambiente: ${ambiente(modos?.whatsapp)}`}>
          <Chave
            rotulo="Mandar avisos no grupo do WhatsApp"
            ligado={rascunho.whatsapp.ligado}
            desabilitado={!admin}
            aoMudar={(v) => setRascunho({ ...rascunho, whatsapp: { ...rascunho.whatsapp, ligado: v } })}
          />
        </LinhaDaChave>
        <Input
          className="h-9"
          disabled={!admin}
          placeholder="Identificador do grupo (…@g.us)"
          aria-label="Identificador do grupo do WhatsApp"
          value={rascunho.whatsapp.grupo ?? ""}
          onChange={(e) => setRascunho({ ...rascunho, whatsapp: { ...rascunho.whatsapp, grupo: e.target.value || null } })}
        />
      </Secao>
      <Secao titulo="Convites no Outlook">
        <LinhaDaChave icone={Mail} titulo="Mandar convites para titular e backup" descricao={`Ambiente: ${ambiente(modos?.outlook === "off" ? "teste" : modos?.outlook)}`}>
          <Chave
            rotulo="Mandar convites do Outlook para titular e backup"
            ligado={rascunho.outlook.ligado}
            desabilitado={!admin}
            aoMudar={(v) => setRascunho({ ...rascunho, outlook: { ...rascunho.outlook, ligado: v } })}
          />
        </LinhaDaChave>
        <Input
          className="h-9"
          disabled={!admin}
          placeholder="Caixa organizadora (padrão: a da controladoria)"
          aria-label="Caixa organizadora dos convites"
          value={rascunho.outlook.organizador ?? ""}
          onChange={(e) => setRascunho({ ...rascunho, outlook: { ...rascunho.outlook, organizador: e.target.value || null } })}
        />
        {admin ? <ConviteDeTeste organizadorSalvo={Boolean(config.outlook.organizador)} /> : null}
      </Secao>
      <Secao
        titulo={
          <span className="inline-flex items-center gap-1.5">
            <Timer className="size-3.5" aria-hidden />
            Duração padrão (para os conflitos de horário)
          </span>
        }
      >
        <ul className="divide-y divide-[#eef3f5]">
          {TIPOS_DURACAO.map((t) => (
            <li key={t} className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
              <span className="text-sm">{ROTULO_TIPO[t]}</span>
              <Minutos
                rotulo={`Duração de ${ROTULO_TIPO[t]}`}
                valor={rascunho.duracoes[t] ?? DURACAO_PADRAO[t]}
                desabilitado={!admin}
                aoMudar={(v) => setRascunho({ ...rascunho, duracoes: { ...rascunho.duracoes, [t]: v } })}
              />
            </li>
          ))}
        </ul>
      </Secao>
    </Painel>
  );
}
