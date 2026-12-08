"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CircleCheck, MapPin, SearchX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROTULO_DA_FONTE, type FonteDoEndereco, type LinhaDoConfronto } from "@/lib/processos/enderecos-confronto";
import type { DevedorNoMatch } from "@/lib/processos/match-devedores";
import { ROTULO_SITUACAO_CITACAO, formatarData, type SituacaoCitacao } from "@/lib/processos/rec-credito";
import { LogoGrupo } from "../vistagem/marcas";
import { Seletor, SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Carregando, Indicador, Indicadores, Painel, PainelTopo, Selo, Vazio, type TomSelo } from "../vistagem/ui";
import { AcessoProcessos } from "./acesso-processos";
import { mensagemDeErro, processosApi } from "./processos-api";

/**
 * Match de endereços da Rec. Crédito: o mesmo devedor em vários processos. Onde ele já foi citado (endereço, data e
 * processo) é a pista para os processos dele que ainda não tiveram citação.
 */
export function MatchEnderecosClient() {
  return (
    <AcessoProcessos>
      <MatchEnderecos />
    </AcessoProcessos>
  );
}

const TOM_CITACAO: Record<SituacaoCitacao, TomSelo> = { positiva: "sucesso", negativa: "perigo", pendente: "alerta", sem_tentativa: "neutro" };
const TOM_FONTE: Record<FonteDoEndereco, TomSelo> = {
  vios: "escuro",
  manual: "neutro",
  ia: "ia",
  citacao_positiva: "sucesso",
  citacao_negativa: "perigo",
  citacao_pendente: "alerta",
  sugestao: "ia",
};
const FILTROS: OpcaoSeletor[] = [
  { valor: "oportunidades", rotulo: "Citado num processo, outro a citar", descricao: "A pista para evoluir os processos sem citação" },
  { valor: "a_citar", rotulo: "Com processo a citar" },
  { valor: "divergencia", rotulo: "Com endereços que divergem" },
  { valor: "todos", rotulo: "Todos com mais de um processo" },
];
const POR_PAGINA = 40;

const semAcento = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function MatchEnderecos() {
  const [devedores, setDevedores] = useState<DevedorNoMatch[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("oportunidades");
  const [grupo, setGrupo] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);
  // Mudar a busca ou um filtro volta à primeira página.
  const comPaginaInicial =
    <T,>(alterar: (valor: T) => void) =>
    (valor: T) => {
      alterar(valor);
      setLimite(POR_PAGINA);
    };

  useEffect(() => {
    let ativo = true;
    processosApi
      .get<{ devedores: DevedorNoMatch[] }>("/carteira/match")
      .then((resposta) => ativo && setDevedores(resposta.devedores))
      .catch((falha) => ativo && setErro(mensagemDeErro(falha)));
    return () => {
      ativo = false;
    };
  }, []);

  const todos = useMemo(() => devedores ?? [], [devedores]);
  const opcoesGrupo: OpcaoSeletor[] = useMemo(
    () =>
      [...new Set(todos.flatMap((devedor) => devedor.processos.map((processo) => processo.grupoCliente)).filter((valor): valor is string => Boolean(valor)))]
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .map((valor) => ({ valor, rotulo: valor, icone: <LogoGrupo grupo={valor} /> })),
    [todos]
  );
  const filtrados = useMemo(() => {
    const termo = semAcento(busca.trim());
    const digitos = busca.replace(/\D/g, "");
    return todos.filter((devedor) => {
      if (filtro === "oportunidades" && !devedor.oportunidade) return false;
      if (filtro === "a_citar" && !devedor.aCitar.length) return false;
      if (filtro === "divergencia" && !devedor.enderecos.some((linha) => linha.divergencias.length)) return false;
      if (grupo && !devedor.processos.some((processo) => processo.grupoCliente === grupo)) return false;
      if (!termo) return true;
      if (semAcento(devedor.nome).includes(termo)) return true;
      if (digitos.length >= 4 && ((devedor.documento ?? "").replace(/\D/g, "").includes(digitos) || devedor.processos.some((processo) => (processo.cnj ?? "").replace(/\D/g, "").includes(digitos) || (processo.ci ?? "") === digitos))) return true;
      return false;
    });
  }, [todos, filtro, grupo, busca]);

  if (erro) return <Aviso tom="erro">{erro}</Aviso>;
  if (!devedores) return <Carregando rotulo="Cruzando os devedores da carteira" />;

  const oportunidades = todos.filter((devedor) => devedor.oportunidade);
  const processosComPista = new Set(oportunidades.flatMap((devedor) => devedor.aCitar.map((processo) => processo.id))).size;

  return (
    <div className="space-y-4">
      <Indicadores>
        <Indicador icone={Users} rotulo="Devedores em mais de um processo" valor={String(todos.length)}>
          na Carteira Rec. Crédito
        </Indicador>
        <Indicador icone={CircleCheck} rotulo="Já citados, com outro processo a citar" valor={String(oportunidades.length)} tom={oportunidades.length ? "sucesso" : "neutro"}>
          devedores com pista de endereço
        </Indicador>
        <Indicador icone={MapPin} rotulo="Processos a citar com pista" valor={String(processosComPista)}>
          ativos, sem citação positiva
        </Indicador>
      </Indicadores>

      <BarraAba resumo={`${filtrados.length} devedor${filtrados.length === 1 ? "" : "es"}`}>
        <Busca value={busca} onChange={(evento) => comPaginaInicial(setBusca)(evento.target.value)} placeholder="Devedor, CPF/CNPJ, CNJ ou CI" aria-label="Buscar devedor ou processo" />
        <Seletor valor={filtro} onChange={comPaginaInicial(setFiltro)} opcoes={FILTROS} rotulo="Quais devedores" className="sm:w-72" />
        <SeletorBusca valor={grupo} onChange={comPaginaInicial(setGrupo)} opcoes={opcoesGrupo} todos={{ rotulo: "Todos os grupos" }} rotulo="Grupo do cliente" className="sm:w-52" />
      </BarraAba>

      {filtrados.length ? (
        <>
          {filtrados.slice(0, limite).map((devedor) => (
            <CartaoDoDevedor key={devedor.chave} devedor={devedor} />
          ))}
          {filtrados.length > limite ? (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setLimite((atual) => atual + POR_PAGINA)}>
                Mostrar mais ({filtrados.length - limite})
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <Vazio icone={SearchX} titulo="Nenhum devedor com esses filtros">
          {filtro === "oportunidades" ? "Nenhum devedor citado num processo tem outro processo ainda sem citação." : null}
        </Vazio>
      )}
    </div>
  );
}

const linkDaFicha = (id: string) => `/operacoes-legais/processos/${id}?de=carteira`;

function CartaoDoDevedor({ devedor }: { devedor: DevedorNoMatch }) {
  return (
    <Painel>
      <PainelTopo
        titulo={devedor.nome}
        descricao={`${devedor.documento ? `${devedor.documento} · ` : ""}${devedor.processos.length} processos na carteira`}
      >
        {devedor.positivas.length ? <Selo tom="sucesso">Citado em {new Set(devedor.positivas.map((item) => item.processoId)).size} processo(s)</Selo> : <Selo tom="neutro">Nunca citado</Selo>}
        {devedor.aCitar.length ? <Selo tom="alerta">{devedor.aCitar.length} a citar</Selo> : null}
      </PainelTopo>
      <div className="grid gap-px bg-[#e6eef0] lg:grid-cols-2">
        <section className="space-y-3 bg-white px-4 py-3">
          {devedor.positivas.length ? (
            <div>
              <h3 className="text-xs font-semibold uppercase text-[#285f7a]">Onde já foi citado</h3>
              <ul className="mt-1.5 space-y-1.5">
                {devedor.positivas.map((positiva, i) => (
                  <li key={`${positiva.processoId}-${i}`} className="rounded-md border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm">
                    <p className="font-medium text-[#10293a]">{positiva.endereco ?? "Endereço não informado na tentativa"}</p>
                    <p className="text-xs text-muted-foreground">
                      {positiva.data ? `${formatarData(positiva.data)} · ` : ""}
                      {positiva.meio} ·{" "}
                      <Link href={linkDaFicha(positiva.processoId)} className="underline-offset-2 hover:underline">
                        {positiva.cnj ?? `CI ${positiva.ci ?? "—"}`}
                      </Link>
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <h3 className="text-xs font-semibold uppercase text-[#285f7a]">Processos do devedor</h3>
            <ul className="mt-1.5 divide-y divide-[#e6eef0] rounded-md border border-[#e6eef0]">
              {devedor.processos.map((processo) => (
                <li key={processo.id} className="flex items-start gap-2.5 px-3 py-2">
                  <LogoGrupo grupo={processo.grupoCliente} />
                  <div className="min-w-0 flex-1">
                    <Link href={linkDaFicha(processo.id)} className="block truncate text-sm font-medium tabular-nums text-[#10293a] hover:underline">
                      {processo.cnj ?? "Sem número CNJ"}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">
                      CI {processo.ci ?? "—"} · {processo.cliente ?? processo.grupoCliente ?? "cliente não informado"}
                      {processo.outrosDevedores > 0 ? ` · +${processo.outrosDevedores} devedor(es) no processo` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Selo tom={TOM_CITACAO[processo.citacao]}>{ROTULO_SITUACAO_CITACAO[processo.citacao]}</Selo>
                    {processo.encerrado ? <span className="text-xs text-muted-foreground">Encerrado</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className="bg-white px-4 py-3">
          <h3 className="text-xs font-semibold uppercase text-[#285f7a]">Endereços (cadastro e citações de todos os processos)</h3>
          {devedor.enderecos.length ? (
            <ul className="mt-1.5 space-y-1.5">
              {devedor.enderecos.map((linha) => (
                <LinhaDeEndereco key={`${linha.chave}-${linha.fontes.length}`} linha={linha} />
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-sm text-muted-foreground">Nenhum endereço no cadastro nem nas tentativas de citação.</p>
          )}
        </section>
      </div>
    </Painel>
  );
}

function LinhaDeEndereco({ linha }: { linha: LinhaDoConfronto }) {
  // Uma fonte por selo: a citação mostra o processo e a data; o cadastro, a origem.
  const selos = new Map<string, { tom: TomSelo; texto: string }>();
  for (const fonte of linha.fontes) {
    const texto = fonte.processo
      ? `${ROTULO_DA_FONTE[fonte.fonte]} · ${fonte.processo.cnj ?? `CI ${fonte.processo.ci ?? "—"}`}${fonte.data ? ` · ${formatarData(fonte.data)}` : ""}`
      : ROTULO_DA_FONTE[fonte.fonte];
    selos.set(texto, { tom: TOM_FONTE[fonte.fonte], texto });
  }
  const local = [linha.cidade, linha.uf, linha.cep].filter(Boolean).join(" · ");
  return (
    <li className={`rounded-md border px-3 py-2 ${linha.divergencias.length ? "border-amber-200 bg-amber-50/50" : "border-[#e6eef0]"}`}>
      <p className="text-sm text-[#10293a]">{linha.endereco}</p>
      {local ? <p className="text-xs text-muted-foreground">{local}</p> : null}
      <div className="mt-1.5 flex flex-wrap gap-1">
        {[...selos.values()].map((selo) => (
          <Selo key={selo.texto} tom={selo.tom}>
            {selo.texto}
          </Selo>
        ))}
      </div>
      {[...linha.divergencias, ...linha.alertas].map((texto) => (
        <p key={texto} className={`mt-1 text-xs ${linha.divergencias.includes(texto) ? "text-amber-800" : "text-muted-foreground"}`}>
          {texto}
        </p>
      ))}
    </li>
  );
}
