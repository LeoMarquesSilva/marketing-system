/**
 * Separa as aberturas e os cliques de pessoas dos acessos automáticos: os antivírus e filtros de
 * segurança dos servidores dos clientes (Microsoft Defender, Proofpoint, Mimecast…) abrem a imagem e
 * seguem os links de cada e-mail assim que ele chega, para ver se é seguro.
 *
 * Sinais usados (os mesmos que Omeda, Marketo e os guias de entregabilidade descrevem):
 * - navegador que não é de gente (python-requests, curl, "bot"…) ou Chrome muito desatualizado;
 * - acesso antes ou poucos segundos depois da entrega;
 * - rajada: dois cliques no mesmo segundo, ou vários em poucos segundos;
 * - troca de navegador no mesmo minuto (os robôs se disfarçam de vários navegadores);
 * - clique logo depois de um acesso automático do mesmo destinatário (a "varredura" continua).
 */

export type TipoAcesso = "abertura" | "clique";

export interface AcessoRastreado {
  id: string;
  destinatarioId: string;
  tipo: TipoAcesso;
  em: Date;
  navegador: string | null;
}

export interface Classificacao {
  automatico: boolean;
  motivo: string | null;
}

/** Abertura até 30 s depois da entrega: ninguém lê tão rápido (é o filtro carregando a imagem). */
export const ABERTURA_RAPIDA_SEG = 30;
/** Clique até 60 s depois da entrega. */
export const CLIQUE_RAPIDO_SEG = 60;
/** Clique até 60 s depois de um acesso automático do mesmo destinatário continua a varredura. */
export const CADEIA_SEG = 60;
/** Chrome com 20 versões ou mais de atraso em relação ao mais novo visto: navegador de robô. */
export const CHROME_DEFASADO = 20;

const NAO_NAVEGADOR =
  /python-requests|curl\/|wget|java\/|go-http-client|okhttp|axios|node-fetch|libwww|httpclient|headless|phantomjs|bot\b|crawler|spider|scanner|barracuda|proofpoint|mimecast|symantec|fireeye|trendmicro|safelinks/i;

function versaoChrome(navegador: string | null): number | null {
  const m = navegador?.match(/Chrome\/(\d+)/);
  return m ? Number(m[1]) : null;
}

function familia(navegador: string | null): string {
  if (!navegador) return "?";
  if (/GoogleImageProxy/i.test(navegador)) return "gmail";
  if (/ms-office|MSOffice|Outlook/i.test(navegador)) return "outlook";
  const android = navegador.match(/Android (\d+)/);
  if (android) return `android${android[1]}-${versaoChrome(navegador) ?? ""}`;
  const chrome = versaoChrome(navegador);
  return chrome ? `chrome${chrome}` : navegador.slice(0, 40);
}

/**
 * Classifica cada acesso. `entregaPorDestinatario` é a hora em que o e-mail saiu para cada pessoa
 * (sent_at); sem ela, só valem os sinais de navegador e de rajada.
 */
export function classificarAcessos(
  acessos: AcessoRastreado[],
  entregaPorDestinatario: Map<string, Date | null>
): Map<string, Classificacao> {
  const chromeMaisNovo = Math.max(0, ...acessos.map((a) => versaoChrome(a.navegador) ?? 0));
  const resultado = new Map<string, Classificacao>();
  const porDestinatario = new Map<string, AcessoRastreado[]>();
  for (const acesso of acessos) {
    const lista = porDestinatario.get(acesso.destinatarioId) ?? [];
    lista.push(acesso);
    porDestinatario.set(acesso.destinatarioId, lista);
  }

  for (const [destinatarioId, lista] of porDestinatario) {
    lista.sort((a, b) => a.em.getTime() - b.em.getTime());
    const entrega = entregaPorDestinatario.get(destinatarioId) ?? null;
    let ultimoAutomatico: Date | null = null;

    lista.forEach((acesso) => {
      const seg = (outro: Date) => Math.abs(acesso.em.getTime() - outro.getTime()) / 1000;
      const desdeEntrega = entrega ? (acesso.em.getTime() - entrega.getTime()) / 1000 : null;
      const chrome = versaoChrome(acesso.navegador);
      const mesmos = lista.filter((o) => o.tipo === acesso.tipo && o !== acesso);
      let motivo: string | null = null;

      if (acesso.navegador && NAO_NAVEGADOR.test(acesso.navegador)) motivo = "programa automático, não navegador";
      else if (chrome && chromeMaisNovo && chromeMaisNovo - chrome >= CHROME_DEFASADO) motivo = `navegador desatualizado (Chrome ${chrome})`;
      else if (desdeEntrega !== null && desdeEntrega < 0) motivo = "antes de o e-mail chegar";
      else if (acesso.tipo === "abertura" && desdeEntrega !== null && desdeEntrega <= ABERTURA_RAPIDA_SEG)
        motivo = `${Math.round(desdeEntrega)} s depois da entrega`;
      else if (acesso.tipo === "clique" && desdeEntrega !== null && desdeEntrega <= CLIQUE_RAPIDO_SEG)
        motivo = `${Math.round(desdeEntrega)} s depois da entrega`;
      else if (mesmos.some((o) => seg(o.em) <= 2)) motivo = "dois acessos no mesmo segundo";
      else if (acesso.tipo === "clique" && mesmos.filter((o) => seg(o.em) <= 15).length >= 2) motivo = "rajada de cliques";
      else if (
        acesso.tipo === "clique" &&
        mesmos.some((o) => seg(o.em) <= 60 && familia(o.navegador) !== familia(acesso.navegador))
      )
        motivo = "trocou de navegador no mesmo minuto";
      else if (acesso.tipo === "clique" && ultimoAutomatico && seg(ultimoAutomatico) <= CADEIA_SEG)
        motivo = "logo depois de um acesso automático";

      if (motivo) ultimoAutomatico = acesso.em;
      resultado.set(acesso.id, { automatico: Boolean(motivo), motivo });
    });
  }
  return resultado;
}

export interface EngajamentoDestinatario {
  abriu: boolean;
  clicou: boolean;
  aberturas: number;
  cliques: number;
  aberturasAutomaticas: number;
  cliquesAutomaticos: number;
}

/** Por destinatário: o que foi de pessoa e o que foi automático. */
export function engajamentoPorDestinatario(
  acessos: AcessoRastreado[],
  classificacao: Map<string, Classificacao>
): Map<string, EngajamentoDestinatario> {
  const mapa = new Map<string, EngajamentoDestinatario>();
  for (const acesso of acessos) {
    const e = mapa.get(acesso.destinatarioId) ?? {
      abriu: false,
      clicou: false,
      aberturas: 0,
      cliques: 0,
      aberturasAutomaticas: 0,
      cliquesAutomaticos: 0,
    };
    const automatico = classificacao.get(acesso.id)?.automatico ?? false;
    if (acesso.tipo === "abertura") {
      if (automatico) e.aberturasAutomaticas++;
      else {
        e.aberturas++;
        e.abriu = true;
      }
    } else if (automatico) e.cliquesAutomaticos++;
    else {
      e.cliques++;
      e.clicou = true;
      // Quem clicou abriu, mesmo com a imagem bloqueada.
      e.abriu = true;
    }
    mapa.set(acesso.destinatarioId, e);
  }
  return mapa;
}
