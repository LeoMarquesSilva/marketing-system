"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Link2, Link2Off, LoaderCircle, PencilLine, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ProcessoDetalhe } from "@/lib/processos/types";
import {
  TIPOS_VINCULO,
  partesEnvolvidas,
  rotuloDoVinculo,
  type ParteDoPrincipal,
  type ProcessoDoVinculo,
  type TipoVinculo,
  type Vinculo,
  type VinculosDoProcesso,
} from "@/lib/processos/vinculos";
import { DialogoAcao } from "../vistagem/dialogo-acao";
import { Seletor } from "../vistagem/seletor";
import { Aviso, Campo, Painel, PainelTopo, Selo } from "../vistagem/ui";
import { mensagemDeErro, processosApi } from "./processos-api";

const OPCOES_TIPO = TIPOS_VINCULO.map((item) => ({ valor: item.valor, rotulo: item.rotulo }));
const OPCOES_PAPEL = [
  { valor: "vinculado", rotulo: "Recurso, incidente ou dependente deste processo" },
  { valor: "principal", rotulo: "O processo principal (este é o recurso ou incidente)" },
];

type Formulario = {
  vinculoId: string | null;
  numero: string;
  processoId: string | null;
  papel: "principal" | "vinculado";
  tipo: TipoVinculo;
  objeto: string;
  /** Pessoas do principal envolvidas; vazio = todas. */
  pessoas: string[];
  /** As partes do principal para escolher o recorte (vazio quando o principal ainda não é conhecido). */
  partes: ParteDoPrincipal[];
};

const rotuloDoProcesso = (processo: ProcessoDoVinculo) => processo.cnj ?? (processo.ci ? `CI ${processo.ci}` : "Sem número");

function dataCurta(iso: string | null): string {
  if (!iso) return "";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

/**
 * Recursos e incidentes ligados ao processo. Na ficha do principal, a lista dos vinculados; na do vinculado, o
 * principal para referência, só com as partes envolvidas e o objeto (o recurso pode ser só em face de uma parte ou
 * sobre um assunto). Nada é copiado de um cadastro para o outro.
 */
export function PainelVinculos({ processo, onFeito }: { processo: ProcessoDetalhe; onFeito: (mensagem: string) => void }) {
  const [dados, setDados] = useState<VinculosDoProcesso | null>(null);
  const [falha, setFalha] = useState("");
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [desfazer, setDesfazer] = useState<Vinculo | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroDialogo, setErroDialogo] = useState("");

  const carregar = useCallback(async () => {
    try {
      setDados((await processosApi.get<{ vinculos: VinculosDoProcesso }>(`/${processo.id}/vinculos`)).vinculos);
      setFalha("");
    } catch (erro) {
      setFalha(mensagemDeErro(erro));
    }
  }, [processo.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Partes deste processo, uma vez cada pessoa: o recorte quando este é o principal.
  const partesDeste: ParteDoPrincipal[] = [];
  for (const parte of processo.partes) {
    if (!partesDeste.some((item) => item.pessoaId === parte.pessoaId)) partesDeste.push({ pessoaId: parte.pessoaId, nome: parte.nome, polo: parte.polo, papel: parte.papel });
  }

  if (falha && !dados) return <Aviso tom="erro">Vínculos: {falha}</Aviso>;
  if (!dados) return null;
  if (!dados.disponivel) {
    return <p className="text-xs text-muted-foreground">Recursos e incidentes vinculados: disponíveis depois da atualização do banco.</p>;
  }

  const novo = (extra: Partial<Formulario> = {}): Formulario => ({ vinculoId: null, numero: "", processoId: null, papel: "vinculado", tipo: "recurso", objeto: "", pessoas: [], partes: partesDeste, ...extra });
  const editar = (vinculo: Vinculo): Formulario => ({
    vinculoId: vinculo.id,
    numero: "",
    processoId: null,
    papel: vinculo.principal.id === processo.id ? "vinculado" : "principal",
    tipo: vinculo.tipo,
    objeto: vinculo.objeto ?? "",
    pessoas: vinculo.pessoas ?? [],
    partes: vinculo.partesDoPrincipal,
  });
  const abrir = (dadosDoFormulario: Formulario) => {
    setErroDialogo("");
    setFormulario(dadosDoFormulario);
  };

  async function salvar() {
    if (!formulario) return;
    setSalvando(true);
    setErroDialogo("");
    const corpo = { tipo: formulario.tipo, objeto: formulario.objeto.trim() || null, pessoas: formulario.pessoas.length ? formulario.pessoas : null, deProcesso: processo.id };
    try {
      const resposta = formulario.vinculoId
        ? await processosApi.put<{ vinculos: VinculosDoProcesso }>(`/vinculos/${formulario.vinculoId}`, corpo)
        : await processosApi.post<{ vinculos: VinculosDoProcesso }>(`/${processo.id}/vinculos`, { ...corpo, papel: formulario.papel, numero: formulario.numero, processoId: formulario.processoId });
      setDados(resposta.vinculos);
      setFormulario(null);
      onFeito(formulario.vinculoId ? "Vínculo salvo." : "Processos vinculados.");
    } catch (erro) {
      setErroDialogo(mensagemDeErro(erro));
    } finally {
      setSalvando(false);
    }
  }

  async function desvincular() {
    if (!desfazer) return;
    setSalvando(true);
    setErroDialogo("");
    try {
      setDados((await processosApi.del<{ vinculos: VinculosDoProcesso }>(`/vinculos/${desfazer.id}?de=${processo.id}`)).vinculos);
      setDesfazer(null);
      onFeito("Vínculo desfeito. Os dois cadastros ficaram como estavam.");
    } catch (erro) {
      setErroDialogo(mensagemDeErro(erro));
    } finally {
      setSalvando(false);
    }
  }

  const acoes = (vinculo: Vinculo) => (
    <div className="flex shrink-0 gap-1">
      <Button size="icon" variant="ghost" className="size-8" aria-label="Editar o vínculo" onClick={() => abrir(editar(vinculo))}>
        <PencilLine />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        className="size-8 text-red-700 hover:text-red-800"
        aria-label="Desfazer o vínculo"
        onClick={() => {
          setErroDialogo("");
          setDesfazer(vinculo);
        }}
      >
        <Link2Off />
      </Button>
    </div>
  );

  const { principal, vinculados, possiveis } = dados;
  const vazio = !principal && !vinculados.length && !possiveis.length;

  return (
    <Painel>
      <PainelTopo
        titulo="Recursos e incidentes"
        descricao={vazio ? "Nenhum processo ligado a este." : "Processos ligados a este. Os dados de um não passam para o cadastro do outro."}
      >
        {!principal ? (
          <Button size="sm" variant="outline" onClick={() => abrir(novo())}>
            <Plus /> Vincular processo
          </Button>
        ) : null}
      </PainelTopo>

      {principal ? (
        <section className="space-y-2 border-t border-[#e6eef0] px-4 py-3" aria-label="Processo principal">
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <Selo tom="marca">{rotuloDoVinculo(principal.tipo)}</Selo> de{" "}
                <Link href={`/operacoes-legais/processos/${principal.principal.id}`} className="font-semibold tabular-nums text-[#10293a] underline underline-offset-4 hover:text-[#285f7a]">
                  {rotuloDoProcesso(principal.principal)}
                </Link>
              </p>
              {principal.objeto ? <p className="mt-1 text-sm text-foreground">Objeto: {principal.objeto}</p> : null}
            </div>
            {acoes(principal)}
          </div>
          <div className="rounded-md border border-[#e6eef0] bg-[#f7fbfc] px-3 py-2 text-xs text-muted-foreground">
            <p className="font-semibold uppercase text-[#285f7a]">Do principal, para referência</p>
            <p className="mt-1">
              {[principal.principal.cliente, principal.principal.acao, principal.principal.fase].filter(Boolean).join(" · ") || "—"}
            </p>
            <p className="mt-1">
              {principal.pessoas?.length ? "Partes envolvidas neste processo: " : "Partes (todas as do principal): "}
              {partesEnvolvidas(principal.partesDoPrincipal, principal.pessoas)
                .map((parte) => `${parte.nome} (${parte.polo})`)
                .join("; ") || "—"}
            </p>
            {principal.principal.ultimoAndamento ? (
              <p className="mt-1">
                Último andamento do principal{principal.principal.ultimoAndamento.data ? ` (${dataCurta(principal.principal.ultimoAndamento.data)})` : ""}: {principal.principal.ultimoAndamento.texto}
              </p>
            ) : null}
            <p className="mt-1">Os valores e o cadastro do principal não são deste processo: abra a ficha do principal para vê-los.</p>
          </div>
        </section>
      ) : null}

      {vinculados.length ? (
        <ul className="divide-y divide-[#e6eef0] border-t border-[#e6eef0]" aria-label="Processos vinculados">
          {vinculados.map((vinculo) => {
            const envolvidas = vinculo.pessoas?.length ? partesEnvolvidas(vinculo.partesDoPrincipal, vinculo.pessoas) : [];
            return (
              <li key={vinculo.id} className="flex items-start gap-3 px-4 py-2.5">
                <Link2 className="mt-0.5 size-4 shrink-0 text-[#3e84a8]" aria-hidden />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <Link href={`/operacoes-legais/processos/${vinculo.vinculado.id}`} className="font-semibold tabular-nums text-[#10293a] underline underline-offset-4 hover:text-[#285f7a]">
                      {rotuloDoProcesso(vinculo.vinculado)}
                    </Link>
                    <Selo tom="marca">{rotuloDoVinculo(vinculo.tipo)}</Selo>
                    {vinculo.vinculado.fase ? <span className="text-xs text-muted-foreground">{vinculo.vinculado.fase}</span> : null}
                  </p>
                  {vinculo.objeto ? <p className="text-xs text-foreground">Objeto: {vinculo.objeto}</p> : null}
                  <p className="text-xs text-muted-foreground">{envolvidas.length ? `Envolve ${envolvidas.map((parte) => parte.nome).join("; ")}` : "Envolve todas as partes"}</p>
                  {vinculo.vinculado.ultimoAndamento ? (
                    <p className="text-xs text-muted-foreground">
                      Último andamento{vinculo.vinculado.ultimoAndamento.data ? ` (${dataCurta(vinculo.vinculado.ultimoAndamento.data)})` : ""}: {vinculo.vinculado.ultimoAndamento.texto}
                    </p>
                  ) : null}
                </div>
                {acoes(vinculo)}
              </li>
            );
          })}
        </ul>
      ) : null}

      {possiveis.length ? (
        <section className="space-y-1.5 border-t border-[#e6eef0] px-4 py-3" aria-label="Possíveis vínculos">
          <p className="text-xs font-semibold uppercase text-[#285f7a]">Em “Outros números” e no cadastro</p>
          {possiveis.map((possivel) => (
            <div key={possivel.processo.id} className="flex flex-wrap items-center gap-2 text-sm">
              <Link href={`/operacoes-legais/processos/${possivel.processo.id}`} className="font-medium tabular-nums text-[#285f7a] underline underline-offset-4">
                {possivel.numero}
              </Link>
              <span className="text-xs text-muted-foreground">{[possivel.processo.acao, possivel.processo.fase].filter(Boolean).join(" · ")}</span>
              <Button size="sm" variant="outline" className="h-7" onClick={() => abrir(novo({ processoId: possivel.processo.id, numero: possivel.numero }))}>
                <Link2 /> Vincular
              </Button>
            </div>
          ))}
        </section>
      ) : null}

      {formulario ? (
        <DialogoAcao
          aberto
          onFechar={() => setFormulario(null)}
          ocupado={salvando}
          icone={Link2}
          titulo={formulario.vinculoId ? "Editar o vínculo" : "Vincular processo"}
          descricao="O recurso ou incidente pode ser só em face de algumas partes ou só sobre alguns assuntos: diga o objeto e marque as partes envolvidas."
          rodape={
            <>
              <Button variant="outline" onClick={() => setFormulario(null)} disabled={salvando}>
                Cancelar
              </Button>
              <Button onClick={() => void salvar()} disabled={salvando || (!formulario.vinculoId && !formulario.processoId && !formulario.numero.trim())}>
                {salvando ? <LoaderCircle className="animate-spin" /> : null} {formulario.vinculoId ? "Salvar" : "Vincular"}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {erroDialogo ? <Aviso tom="erro">{erroDialogo}</Aviso> : null}
            {!formulario.vinculoId ? (
              <>
                <Campo rotulo="Número do outro processo" dica="CNJ com ou sem máscara, ou a CI do VIOS. Precisa estar no cadastro.">
                  <Input
                    value={formulario.numero}
                    disabled={Boolean(formulario.processoId)}
                    onChange={(evento) => setFormulario({ ...formulario, numero: evento.target.value })}
                    placeholder="0000000-00.0000.0.00.0000"
                  />
                </Campo>
                <Campo rotulo="O outro processo é">
                  <Seletor
                    valor={formulario.papel}
                    onChange={(valor) => setFormulario({ ...formulario, papel: valor as Formulario["papel"], pessoas: [], partes: valor === "vinculado" ? partesDeste : [] })}
                    opcoes={OPCOES_PAPEL}
                    rotulo="O outro processo é"
                  />
                </Campo>
              </>
            ) : null}
            <Campo rotulo="Tipo">
              <Seletor valor={formulario.tipo} onChange={(valor) => setFormulario({ ...formulario, tipo: valor as TipoVinculo })} opcoes={OPCOES_TIPO} rotulo="Tipo do vínculo" />
            </Campo>
            <Campo rotulo="Objeto (opcional)" dica="Quando não é o processo todo: “só a penhora do imóvel”, “só os honorários”.">
              <Input value={formulario.objeto} maxLength={500} onChange={(evento) => setFormulario({ ...formulario, objeto: evento.target.value })} />
            </Campo>
            {formulario.partes.length ? (
              <fieldset className="space-y-1.5">
                <legend className="text-xs font-medium text-muted-foreground">Partes do principal envolvidas (nenhuma marcada = todas)</legend>
                {formulario.partes.map((parte) => (
                  <label key={parte.pessoaId} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[#285f7a]"
                      checked={formulario.pessoas.includes(parte.pessoaId)}
                      onChange={(evento) =>
                        setFormulario({
                          ...formulario,
                          pessoas: evento.target.checked ? [...formulario.pessoas, parte.pessoaId] : formulario.pessoas.filter((id) => id !== parte.pessoaId),
                        })
                      }
                    />
                    {parte.nome} <span className="text-xs text-muted-foreground">({parte.polo}{parte.papel !== "parte" ? `, ${parte.papel}` : ""})</span>
                  </label>
                ))}
              </fieldset>
            ) : !formulario.vinculoId && formulario.papel === "principal" ? (
              <p className="text-xs text-muted-foreground">As partes envolvidas se escolhem depois de vincular, em Editar (são as partes do principal).</p>
            ) : null}
          </div>
        </DialogoAcao>
      ) : null}

      {desfazer ? (
        <DialogoAcao
          aberto
          onFechar={() => setDesfazer(null)}
          ocupado={salvando}
          icone={Link2Off}
          tom="perigo"
          titulo="Desfazer o vínculo?"
          descricao={`${rotuloDoProcesso(desfazer.vinculado)} deixa de ser ${rotuloDoVinculo(desfazer.tipo).toLowerCase()} de ${rotuloDoProcesso(desfazer.principal)}. Os dois cadastros ficam como estão; a mudança fica no histórico.`}
          rodape={
            <>
              <Button variant="outline" onClick={() => setDesfazer(null)} disabled={salvando}>
                Cancelar
              </Button>
              <Button variant="destructive" onClick={() => void desvincular()} disabled={salvando}>
                {salvando ? <LoaderCircle className="animate-spin" /> : null} Desfazer
              </Button>
            </>
          }
        >
          {erroDialogo ? <Aviso tom="erro">{erroDialogo}</Aviso> : <span />}
        </DialogoAcao>
      ) : null}
    </Painel>
  );
}
