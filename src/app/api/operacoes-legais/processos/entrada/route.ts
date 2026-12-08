import { listarEntradas, criarEntrada, previaDaEntrada } from "@/lib/processos/entrada-server";
import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso } from "@/lib/processos/http";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const LIMITE = 20 * 1024 * 1024;

export async function GET() {
  return comAcesso(async () => ({ entradas: await listarEntradas() }));
}

function palavras(valor: FormDataEntryValue | null): string[] {
  return typeof valor === "string" ? valor.split(/[;,]/).map((item) => item.trim().toLowerCase()).filter((item) => item.length >= 3).slice(0, 10) : [];
}

function texto(valor: FormDataEntryValue | null): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim().slice(0, 300) : null;
}

/**
 * Multipart com "arquivo" (a lista do cliente: xlsx, xls ou csv). Com "previa" = 1, só lê e mostra o que vai entrar;
 * sem ele, cria a entrada (nome, grupo, cliente, palavras do cliente, aba).
 */
export async function POST(request: Request) {
  return comAcesso(async (ator) => {
    const form = await request.formData();
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File)) throw new ProcessosError("Envie a planilha com a lista de processos do cliente.", 400);
    if (!/\.(xlsx|xlsm|xls|csv)$/i.test(arquivo.name)) throw new ProcessosError("A lista precisa ser uma planilha (xlsx, xls ou csv).", 400);
    if (arquivo.size > LIMITE) throw new ProcessosError("Arquivo grande demais (limite de 20 MB).", 413);
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const dados = {
      aba: texto(form.get("aba")),
      cliente: texto(form.get("cliente")),
      palavras: palavras(form.get("palavras")),
    };
    if (form.get("previa") === "1") return { previa: await previaDaEntrada(bytes, dados) };
    const criada = await criarEntrada(
      bytes,
      {
        nome: texto(form.get("nome")) ?? "",
        grupoCliente: texto(form.get("grupo")),
        cliente: dados.cliente,
        palavrasCliente: dados.palavras,
        arquivoNome: arquivo.name.slice(0, 200),
        aba: dados.aba,
      },
      ator
    );
    return { criada };
  });
}
