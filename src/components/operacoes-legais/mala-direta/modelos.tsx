"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileText, FileUp, Loader2, Paperclip, Plus, Power, PowerOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CAMPOS_DO_MODELO, TIPOS_DE_MODELO, rotuloDoTipo, type Modelo } from "@/lib/mala-direta/tipos";
import { Seletor } from "../vistagem/seletor";
import { Aviso, Campo, Carregando, Painel, PainelTopo, Secao, Selo, Vazio } from "../vistagem/ui";
import { AcessoMalaDireta, AvisosDoModelo, enviarArquivo, malaApi, mensagemDeErro, quando } from "./comum";

/** Os modelos .docx da Mala Direta: a controladoria cadastra, troca o arquivo e desativa. */
export function ModelosMalaDireta() {
  return (
    <AcessoMalaDireta>
      <Modelos />
    </AcessoMalaDireta>
  );
}

function Modelos() {
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [exigeAnexo, setExigeAnexo] = useState(true);
  const entrada = useRef<HTMLInputElement>(null);
  const trocar = useRef<HTMLInputElement>(null);
  const [trocando, setTrocando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setModelos((await malaApi.get<{ modelos: Modelo[] }>("/modelos")).modelos);
      setErro(null);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criar() {
    if (!nome.trim() || !tipo || !arquivo) return;
    setOcupado("novo");
    setErro(null);
    setAviso(null);
    try {
      const path = await enviarArquivo("modelo", arquivo);
      const criado = await malaApi.post<Modelo>("/modelos", { nome: nome.trim(), tipo, path, arquivoNome: arquivo.name, anexoObrigatorio: exigeAnexo });
      setAviso(
        `Modelo "${criado.nome}" cadastrado com os campos ${criado.campos.join(", ")}${criado.anexoObrigatorio ? "" : " (anexo opcional)"}.${
          criado.avisos.length ? " Confira os avisos no modelo antes de usar." : ""
        }`
      );
      setNome("");
      setTipo("");
      setArquivo(null);
      setExigeAnexo(true);
      if (entrada.current) entrada.current.value = "";
      await carregar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(null);
    }
  }

  async function alterar(modelo: Modelo, corpo: Record<string, unknown>, sucesso: string) {
    setOcupado(modelo.id);
    setErro(null);
    setAviso(null);
    try {
      const alterado = await malaApi.patch<Modelo>(`/modelos/${modelo.id}`, corpo);
      setAviso(`${sucesso}${alterado.avisos.length ? " Confira os avisos no modelo antes de usar." : ""}`);
      await carregar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(null);
    }
  }

  async function trocarArquivo(arquivoNovo: File | null) {
    const modelo = modelos?.find((m) => m.id === trocando);
    if (!arquivoNovo || !modelo) return;
    try {
      const path = await enviarArquivo("modelo", arquivoNovo);
      await alterar(modelo, { path, arquivoNome: arquivoNovo.name }, `Arquivo do modelo "${modelo.nome}" trocado.`);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setTrocando(null);
      if (trocar.current) trocar.current.value = "";
    }
  }

  async function baixarModelo(modelo: Modelo) {
    try {
      const { url } = await malaApi.get<{ url: string }>(`/modelos/${modelo.id}`);
      window.open(url, "_blank", "noopener");
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-[1300px] gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        {aviso ? <Aviso tom="sucesso">{aviso}</Aviso> : null}
        <Painel>
          <PainelTopo titulo="Modelos" descricao="O jurídico escolhe um destes ao pedir a mala direta. Desativar tira o modelo da lista, sem mexer nas malas diretas que já o usam.">
            <Button variant="ghost" size="sm" onClick={() => void carregar()}>
              <RefreshCw />
              Atualizar
            </Button>
          </PainelTopo>
          <input ref={trocar} type="file" accept=".docx" hidden onChange={(e) => void trocarArquivo(e.target.files?.[0] ?? null)} />
          {!modelos ? (
            <Carregando rotulo="Carregando os modelos" />
          ) : modelos.length === 0 ? (
            <Vazio icone={FileText} titulo="Nenhum modelo">
              Cadastre o primeiro ao lado.
            </Vazio>
          ) : (
            <ul className="divide-y divide-[#e6eef0]">
              {modelos.map((m) => (
                <li key={m.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                  <FileText className="mt-0.5 size-5 shrink-0 text-[#3e84a8]" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {m.nome}
                      <Selo tom="marca">{rotuloDoTipo(m.tipo)}</Selo>
                      {!m.anexoObrigatorio ? <Selo tom="neutro">Anexo opcional</Selo> : null}
                      {!m.ativo ? <Selo>Desativado</Selo> : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {m.arquivoNome} · {m.criadoPor ?? "—"} · alterado {quando(m.atualizadoEm)}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {m.campos.map((c) => (
                        <Selo key={c} tom="neutro" className="font-mono">
                          {c}
                        </Selo>
                      ))}
                    </div>
                    <AvisosDoModelo avisos={m.avisos} className="mt-2" />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {ocupado === m.id || trocando === m.id ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : null}
                    <Button variant="ghost" size="xs" onClick={() => void baixarModelo(m)}>
                      <Download />
                      .docx
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={Boolean(ocupado)}
                      onClick={() => {
                        setTrocando(m.id);
                        trocar.current?.click();
                      }}
                    >
                      <FileUp />
                      Trocar arquivo
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={Boolean(ocupado)}
                      title={m.anexoObrigatorio ? "Hoje a mala com este modelo só sai com anexo" : "Hoje a mala com este modelo pode sair sem anexo"}
                      onClick={() =>
                        void alterar(m, { anexoObrigatorio: !m.anexoObrigatorio }, m.anexoObrigatorio ? "Anexo opcional neste modelo." : "Este modelo passa a exigir anexo.")
                      }
                    >
                      <Paperclip />
                      {m.anexoObrigatorio ? "Deixar anexo opcional" : "Exigir anexo"}
                    </Button>
                    <Button variant="ghost" size="xs" disabled={Boolean(ocupado)} onClick={() => void alterar(m, { ativo: !m.ativo }, m.ativo ? "Modelo desativado." : "Modelo ativado.")}>
                      {m.ativo ? <PowerOff /> : <Power />}
                      {m.ativo ? "Desativar" : "Ativar"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Painel>
      </div>

      <div className="min-w-0 space-y-4">
        <Painel>
          <PainelTopo titulo="Novo modelo" descricao="Um .docx com os campos da mala direta (como na macro do Word) ou o texto {{CAMPO}}." />
          <Secao>
            <Campo rotulo="Nome">
              <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Substabelecimento sem reservas" maxLength={120} />
            </Campo>
            <Campo rotulo="Tipo">
              <Seletor rotulo="Tipo do modelo" valor={tipo} onChange={setTipo} placeholder="Escolha o tipo" opcoes={TIPOS_DE_MODELO.map((t) => ({ valor: t.valor, rotulo: t.rotulo }))} />
            </Campo>
            <Campo rotulo="Arquivo (.docx)">
              <Input ref={entrada} type="file" accept=".docx" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
            </Campo>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={exigeAnexo} onChange={(e) => setExigeAnexo(e.target.checked)} className="mt-0.5 size-4 accent-[#347796]" />
              <span>
                Exige anexo
                <span className="block text-xs text-muted-foreground">Desmarque se a peça pode ir sozinha (ex.: Reiteração de Renúncia).</span>
              </span>
            </label>
            <Button onClick={() => void criar()} disabled={!nome.trim() || !tipo || !arquivo || ocupado === "novo"}>
              {ocupado === "novo" ? <Loader2 className="animate-spin" /> : <Plus />}
              Cadastrar modelo
            </Button>
          </Secao>
        </Painel>
        <Painel>
          <PainelTopo titulo="Campos que o Orquestra preenche" descricao="Use o campo da mala direta do Word («N_CNJ») ou escreva {{N_CNJ}} no texto. O campo de data do Word vira a data da peça." />
          <ul className="divide-y divide-[#e6eef0]">
            {CAMPOS_DO_MODELO.map((c) => (
              <li key={c.nome} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 px-4 py-2 text-sm">
                <span className="font-mono text-xs text-[#285f7a]">{`{{${c.nome}}}`}</span>
                <span className="text-muted-foreground">{c.descricao}</span>
              </li>
            ))}
          </ul>
        </Painel>
      </div>
    </div>
  );
}

