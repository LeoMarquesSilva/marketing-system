import { describe, expect, it } from "vitest";
import { classificarAcessos, engajamentoPorDestinatario, type AcessoRastreado } from "./email-marketing-bots";

const ENTREGA = new Date("2026-11-30T12:10:00Z");
const em = (seg: number) => new Date(ENTREGA.getTime() + seg * 1000);
const CHROME = (v: number) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36`;
const ANDROID = (a: number, v: number) => `Mozilla/5.0 (Linux; Android ${a}; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Mobile Safari/537.36`;
const OUTLOOK = "Mozilla/4.0 (compatible; ms-office; MSOffice 16)";
const GMAIL = "Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)";

let n = 0;
function acesso(destinatarioId: string, tipo: "abertura" | "clique", seg: number, navegador: string | null): AcessoRastreado {
  n++;
  return { id: `e${n}`, destinatarioId, tipo, em: em(seg), navegador };
}

function classificar(lista: AcessoRastreado[]) {
  const entregas = new Map(lista.map((a) => [a.destinatarioId, ENTREGA]));
  return classificarAcessos(lista, entregas);
}

describe("classificarAcessos", () => {
  it("varredura do antivírus (Chrome antigo, clique duplo no mesmo segundo) é automática", () => {
    const lista = [
      acesso("a", "abertura", 13, CHROME(109)),
      acesso("a", "clique", 42, CHROME(153)),
      acesso("a", "clique", 42, CHROME(153)),
      acesso("ref", "abertura", 4000, CHROME(155)),
    ];
    const r = classificar(lista);
    expect(lista.slice(0, 3).every((a) => r.get(a.id)!.automatico)).toBe(true);
  });

  it("python-requests e cliques de vários celulares em rajada são automáticos", () => {
    const lista = [
      acesso("b", "clique", 115, "python-requests/2.32.3"),
      acesso("c", "clique", 241, CHROME(152)),
      acesso("c", "clique", 242, ANDROID(16, 154)),
      acesso("c", "clique", 246, ANDROID(15, 153)),
    ];
    const r = classificar(lista);
    expect(lista.every((a) => r.get(a.id)!.automatico)).toBe(true);
  });

  it("clique logo depois de uma abertura automática continua a varredura", () => {
    const lista = [acesso("d", "abertura", 130, CHROME(109)), acesso("d", "clique", 140, ANDROID(16, 154)), acesso("ref", "clique", 9000, CHROME(155))];
    const r = classificar(lista);
    expect(r.get(lista[1].id)!.automatico).toBe(true);
  });

  it("pessoa que abre no Outlook e clica horas depois conta como pessoa", () => {
    const lista = [acesso("e", "abertura", 3600, OUTLOOK), acesso("e", "clique", 3700, CHROME(155))];
    const r = classificar(lista);
    expect(lista.every((a) => !r.get(a.id)!.automatico)).toBe(true);
    const eng = engajamentoPorDestinatario(lista, r).get("e")!;
    expect(eng).toMatchObject({ abriu: true, clicou: true, aberturas: 1, cliques: 1 });
  });

  it("abertura pelo Gmail segundos depois da entrega é automática; minutos depois, é pessoa", () => {
    const lista = [acesso("f", "abertura", 10, GMAIL), acesso("g", "abertura", 428, GMAIL)];
    const r = classificar(lista);
    expect(r.get(lista[0].id)!.automatico).toBe(true);
    expect(r.get(lista[1].id)!.automatico).toBe(false);
  });

  it("depois da varredura, a pessoa que clica mais tarde é contada", () => {
    const lista = [
      acesso("h", "abertura", 15, CHROME(109)),
      acesso("h", "clique", 26, CHROME(151)),
      acesso("h", "clique", 26, CHROME(151)),
      acesso("h", "clique", 5400, CHROME(155)),
    ];
    const r = classificar(lista);
    const eng = engajamentoPorDestinatario(lista, r).get("h")!;
    expect(eng.clicou).toBe(true);
    expect(eng.cliques).toBe(1);
    expect(eng.cliquesAutomaticos).toBe(2);
  });
});
