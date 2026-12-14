import { describe, expect, it } from "vitest";
import {
  buildNav,
  findActiveHref,
  NAV_FRONTS,
  resolveHeaderContext,
  type NavProfile,
} from "@/lib/navigation";

function visibleHrefs(profile: NavProfile | null) {
  return buildNav(profile).flatMap((front) =>
    front.features.flatMap((feature) => feature.pages.map((page) => page.href))
  );
}

function frontIds(profile: NavProfile | null) {
  return buildNav(profile).map((front) => front.id);
}

describe("catálogo de navegação", () => {
  it("não repete páginas entre funcionalidades", () => {
    const hrefs = NAV_FRONTS.flatMap((front) =>
      front.features.flatMap((feature) => feature.pages.map((page) => page.href))
    );
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("organiza as funcionalidades nas frentes do escritório", () => {
    const admin = buildNav({ role: "admin" });
    expect(admin.map((front) => front.label)).toEqual([
      "Visão geral",
      "Estratégia",
      "Marketing",
      "Relacionamento / Comercial",
      "Pessoas e Cultura",
      "Operações Legais",
      "Facilities",
      "Administração",
    ]);
    const facilities = admin.find((front) => front.id === "facilities")!;
    expect(facilities.features.map((feature) => feature.label)).toEqual(["Gestão de eventos", "Gestão de Fornecedores e Prestadores de Serviços", "Limpeza"]);
    const marketing = admin.find((front) => front.id === "marketing")!;
    expect(marketing.features.map((feature) => feature.label)).toContain("Gerador de conteúdo");
    expect(marketing.features.map((feature) => feature.label)).toContain("Métricas de redes sociais");
  });

  it("PE27 aparece para admin e para quem tem a chave, nunca pelo modo legado", () => {
    expect(visibleHrefs({ role: "admin" })).toEqual(expect.arrayContaining(["/pe27", "/pe27/insumos"]));
    expect(visibleHrefs({ role: null, permissions: null })).not.toContain("/pe27");
    expect(visibleHrefs({ role: null, permissions: ["/planner"] })).not.toContain("/pe27");
    expect(buildNav({ role: null, permissions: ["/planner"] }).some((front) => front.id === "estrategia")).toBe(false);
    expect(visibleHrefs({ role: null, permissions: ["/planner", "/pe27"] })).toEqual(expect.arrayContaining(["/planner", "/pe27"]));
  });

  it("Minidocumentário aparece para admin e para quem tem a chave, nunca pelo modo legado", () => {
    expect(visibleHrefs({ role: "admin" })).toEqual(expect.arrayContaining(["/documentario", "/documentario/dia", "/documentario/acervo"]));
    expect(visibleHrefs({ role: null, permissions: null })).not.toContain("/documentario");
    expect(visibleHrefs({ role: null, permissions: ["/planner", "/eventos"] })).not.toContain("/documentario");
    expect(visibleHrefs({ role: null, permissions: ["/conteudo/roteiros", "/documentario"] })).toEqual(expect.arrayContaining(["/documentario", "/documentario/aprovacao"]));
  });

  it("consultor só com o PE27 vê no menu apenas o PE27", () => {
    expect(visibleHrefs({ role: null, permissions: ["/pe27"], department: "Consultoria Estratégica" })).toEqual([
      "/pe27",
      "/pe27/dinamica-1",
      "/pe27/insumos",
    ]);
  });
});

describe("visibilidade por perfil", () => {
  it("admin vê tudo menos a home do colaborador de conteúdo", () => {
    const hrefs = visibleHrefs({ role: "admin" });
    expect(hrefs).toContain("/");
    expect(hrefs).toContain("/painel-marketing");
    expect(hrefs).not.toContain("/conteudo/inicio");
    for (const href of ["/nfc", "/icp", "/operacoes-legais", "/operacoes-legais/planner", "/operacoes-legais/planner/gestao", "/operacoes-legais/vistagem", "/operacoes-legais/vistagem/controladoria", "/operacoes-legais/vistagem/duplicidades", "/operacoes-legais/vistagem/juridico", "/operacoes-legais/vistagem/conferencia", "/operacoes-legais/vistagem/check", "/rh/organograma", "/rh/boas-praticas", "/admin", "/fotos-colaboradores"]) {
      expect(hrefs).toContain(href);
    }
  });

  it("designer no modo legado não vê áreas restritas", () => {
    const hrefs = visibleHrefs({ role: "designer", permissions: null, department: "Marketing" });
    expect(hrefs).toContain("/planner");
    expect(hrefs).toContain("/usuarios");
    expect(hrefs).toContain("/meus-clientes/nps");
    for (const href of ["/nfc", "/icp", "/operacoes-legais", "/operacoes-legais/planner", "/operacoes-legais/vistagem", "/operacoes-legais/vistagem/controladoria", "/operacoes-legais/vistagem/duplicidades", "/operacoes-legais/vistagem/juridico", "/operacoes-legais/vistagem/conferencia", "/operacoes-legais/vistagem/check", "/cafe-cultura", "/rh/ferias", "/rh/boas-praticas", "/admin", "/conteudo/inicio"]) {
      expect(hrefs).not.toContain(href);
    }
  });

  it("jurídico da Vistagem vê as abas Visão geral e Vistagem, e entra pela Vistagem", () => {
    const juridico = { role: null, permissions: ["/operacoes-legais/vistagem"], vistagem_papel: "juridico" };
    const vistagem = buildNav(juridico)
      .flatMap((front) => front.features)
      .find((feature) => feature.id === "vistagem");
    expect(vistagem?.pages.map((page) => page.label)).toEqual(["Visão geral", "Vistagem"]);
    // O link da sidebar leva à aba Vistagem, não à Visão geral.
    expect(vistagem?.href).toBe("/operacoes-legais/vistagem/juridico");
    const hrefs = visibleHrefs(juridico);
    for (const href of ["/operacoes-legais/vistagem/base", "/operacoes-legais/vistagem/controladoria", "/operacoes-legais/vistagem/duplicidades", "/operacoes-legais/vistagem/conferencia", "/operacoes-legais/vistagem/check", "/operacoes-legais/vistagem/configuracoes"]) {
      expect(hrefs).not.toContain(href);
    }
    // No cabeçalho: as duas abas e nenhuma engrenagem de configurações (o Header só a mostra para admin).
    const naVisaoGeral = resolveHeaderContext("/operacoes-legais/vistagem", buildNav(juridico));
    expect(naVisaoGeral.tabs.map((tab) => tab.label)).toEqual(["Visão geral", "Vistagem"]);
    expect(naVisaoGeral.activeHref).toBe("/operacoes-legais/vistagem");

    const controladoria = buildNav({ role: null, permissions: ["/operacoes-legais/vistagem"] })
      .flatMap((front) => front.features)
      .find((feature) => feature.id === "vistagem");
    expect(controladoria?.pages.map((page) => page.href)).toContain("/operacoes-legais/vistagem/check");
    expect(controladoria?.href).toBe("/operacoes-legais/vistagem");
  });

  it("fornecedores e contratos só aparecem com a liberação de Facilities", () => {
    expect(visibleHrefs({ role: "designer", permissions: null, department: "Marketing" })).not.toContain(
      "/facilities/fornecedores"
    );
    expect(visibleHrefs({ role: null, permissions: ["/eventos"] })).not.toContain("/facilities/contratos");
    expect(visibleHrefs({ role: null, permissions: ["/facilities"] })).toEqual(
      expect.arrayContaining(["/facilities/fornecedores", "/facilities/contratos"])
    );
  });

  it("permissão de Vistagem mostra o painel de vistagem, o pedido de abertura de pasta e a Mala Direta em Operações Legais", () => {
    const nav = buildNav({ role: null, permissions: ["/operacoes-legais/vistagem"] });
    const operacoes = nav.find((front) => front.id === "operacoes-legais");
    expect(operacoes?.features.map((feature) => feature.id)).toEqual(["vistagem", "central-solicitacoes", "mala-direta"]);
    expect(visibleHrefs({ role: null, permissions: ["/operacoes-legais/vistagem"] })).toContain(
      "/operacoes-legais/vistagem/controladoria"
    );
  });

  it("Gestão de Prazos aparece no menu da Insolvência, com ou sem chaves marcadas, e não no das outras áreas", () => {
    const tela = "/operacoes-legais/gestao-prazos";
    expect(visibleHrefs({ role: null, permissions: null, department: "Insolvência" })).toContain(tela);
    expect(visibleHrefs({ role: null, permissions: ["/eventos"], department: "Insolvência" })).toContain(tela);
    expect(visibleHrefs({ role: null, permissions: null, department: "Insolvência" })).toContain(`${tela}/redistribuicoes`);
    expect(visibleHrefs({ role: null, permissions: null, department: "Trabalhista" })).not.toContain(tela);
    expect(visibleHrefs({ role: null, permissions: ["/operacoes-legais/vistagem"], department: "Trabalhista" })).not.toContain(tela);
  });

  it("Central de Solicitações: o advogado só solicita e acompanha; Pendências e Check são de quem tem a chave", () => {
    const advogado = { role: null, permissions: null, department: "Trabalhista" };
    const centralDoAdvogado = buildNav(advogado)
      .find((front) => front.id === "operacoes-legais")
      ?.features.find((feature) => feature.id === "central-solicitacoes");
    expect(centralDoAdvogado?.label).toBe("Central de Solicitações");
    expect(centralDoAdvogado?.pages.map((page) => page.label)).toEqual(["Solicitar cadastro", "Solicitações"]);
    expect(centralDoAdvogado?.href).toBe("/operacoes-legais/pastas/solicitacoes/novo");

    const controladoria = { role: null, permissions: ["/operacoes-legais/pastas"], department: "Operações Legais" };
    const centralDaControladoria = buildNav(controladoria)
      .find((front) => front.id === "operacoes-legais")
      ?.features.find((feature) => feature.id === "central-solicitacoes");
    expect(centralDaControladoria?.pages.map((page) => page.href)).toEqual([
      "/operacoes-legais/pastas/solicitacoes/novo",
      "/operacoes-legais/pastas/solicitacoes",
      "/operacoes-legais/pastas",
      "/operacoes-legais/pastas/check",
    ]);
    // A controladoria entra pelas Pendências.
    expect(centralDaControladoria?.href).toBe("/operacoes-legais/pastas");

    // Fora das áreas jurídicas (ex.: Facilities), não aparece.
    expect(visibleHrefs({ role: null, permissions: null, department: "Facilities" })).not.toContain("/operacoes-legais/pastas/solicitacoes");
  });

  it("membro de espaço do Planner Ops vê o Planner, mas não a Visão geral nem a Vistagem", () => {
    const profile = { role: null, permissions: null, department: "Facilities", ops_planner_member: true };
    const nav = buildNav(profile);
    const operacoes = nav.find((front) => front.id === "operacoes-legais");
    expect(operacoes?.features.map((feature) => feature.id)).toEqual(["planner-ops"]);
    expect(operacoes?.features[0].href).toBe("/operacoes-legais/planner");
    expect(visibleHrefs(profile)).toEqual(
      expect.arrayContaining(["/operacoes-legais/planner/espacos", "/operacoes-legais/planner/rotinas"])
    );
    // Colaborador de área jurídica que também está num espaço continua vendo o Planner Ops.
    const advogado = { role: null, permissions: null, department: "Trabalhista", ops_planner_member: true };
    expect(visibleHrefs(advogado)).toContain("/operacoes-legais/planner");
  });

  it("colaborador de área jurídica sem permissões vê só o fluxo de conteúdo", () => {
    const hrefs = visibleHrefs({ role: null, permissions: null, department: "Trabalhista" });
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/conteudo/inicio",
        "/conteudo/roteiros",
        "/conteudo/aprovacao-reels",
        "/conteudo/cronograma",
        "/minhas-fotos",
        "/meus-clientes",
      ])
    );
    expect(hrefs).toContain("/");
    expect(hrefs).not.toContain("/painel-marketing");
    expect(hrefs).not.toContain("/planner");
    expect(frontIds({ role: null, permissions: null, department: "Trabalhista" })).not.toContain("pessoas");
  });

  it("aprovação de Reels é um item próprio do menu, fora do Gerador de conteúdo", () => {
    const features = buildNav({ role: null, permissions: null, department: "Trabalhista" }).flatMap((front) => front.features);
    const reels = features.find((feature) => feature.id === "aprovacao-reels");
    expect(reels?.href).toBe("/conteudo/aprovacao-reels");
    const gerador = features.find((feature) => feature.id === "gerador-conteudo");
    expect(gerador?.pages.map((page) => page.href)).not.toContain("/conteudo/aprovacao-reels");
    expect(resolveHeaderContext("/conteudo/aprovacao-reels", buildNav({ role: "admin" })).tabs).toEqual([]);
  });

  it("colaborador com férias liberadas ganha só a gestão de férias em Pessoas e Cultura", () => {
    const nav = buildNav({ role: null, permissions: null, department: "Trabalhista", ferias_view_enabled: true });
    const pessoas = nav.find((front) => front.id === "pessoas");
    expect(pessoas?.features.map((feature) => feature.id)).toEqual(["ferias"]);
  });

  it("permissão de conteúdo libera toda a subárvore /conteudo, sem Dashboard", () => {
    const hrefs = visibleHrefs({ role: null, permissions: ["/conteudo/roteiros"] });
    expect(hrefs).toEqual(
      expect.arrayContaining(["/conteudo/inicio", "/conteudo/boletim", "/conteudo/reels", "/conteudo/roteiros"])
    );
    expect(hrefs).toContain("/");
    expect(hrefs).not.toContain("/painel-marketing");
    expect(hrefs).not.toContain("/conteudo/gustavo");
  });

  it("permissão /rh libera todas as telas de Pessoas e Cultura do RH", () => {
    const hrefs = visibleHrefs({ role: null, permissions: ["/planner", "/rh"] });
    expect(hrefs).toEqual(
      expect.arrayContaining(["/rh/ferias", "/rh/fichas-cadastrais", "/rh/organograma", "/rh/boas-praticas", "/rh/bp-awards", "/bp-awards"])
    );
    // Qualificações saiu do menu: repetia o que já está em Fichas cadastrais.
    expect(hrefs).not.toContain("/rh/qualificacoes");
    expect(hrefs).not.toContain("/solicitacoes");
  });

  it("ICP aparece com a liberação manual em Usuários", () => {
    expect(visibleHrefs({ role: null, permissions: ["/icp"] })).toContain("/icp");
    expect(visibleHrefs({ role: null, permissions: ["/planner"] })).not.toContain("/icp");
  });

  it("Postagens da equipe aparece para líderes e Marketing, não para colaborador", () => {
    const lider = { role: null, permissions: ["/conteudo/roteiros"], department: "Trabalhista", ferias_view_enabled: true };
    expect(visibleHrefs(lider)).toContain("/postagens-equipe");
    expect(visibleHrefs({ role: null, permissions: null, department: "Cível", ferias_view_enabled: true })).toContain(
      "/postagens-equipe"
    );
    expect(visibleHrefs({ role: "designer", permissions: null, department: "Marketing" })).toContain("/postagens-equipe");
    expect(visibleHrefs({ role: "admin" })).toContain("/postagens-equipe");
    expect(visibleHrefs({ role: null, permissions: ["/conteudo/roteiros"], department: "Trabalhista" })).not.toContain(
      "/postagens-equipe"
    );
    expect(visibleHrefs({ role: null, permissions: null, department: "Trabalhista" })).not.toContain("/postagens-equipe");
  });

  it("a funcionalidade aponta para a primeira página liberada", () => {
    const nav = buildNav({ role: null, permissions: ["/vios-tarefas"] });
    const planner = nav.flatMap((front) => front.features).find((feature) => feature.id === "planner");
    expect(planner?.href).toBe("/vios-tarefas");
  });
});

describe("rota ativa e cabeçalho", () => {
  it("escolhe a página mais específica", () => {
    const hrefs = ["/", "/meus-clientes", "/meus-clientes/nps", "/eventos"];
    expect(findActiveHref("/meus-clientes/nps", hrefs)).toBe("/meus-clientes/nps");
    expect(findActiveHref("/meus-clientes", hrefs)).toBe("/meus-clientes");
    expect(findActiveHref("/eventos/abc", hrefs)).toBe("/eventos");
    expect(findActiveHref("/eventos-antigos", hrefs)).toBeNull();
    expect(findActiveHref("/", hrefs)).toBe("/");
  });

  it("mostra frente, funcionalidade e abas das páginas irmãs", () => {
    const nav = buildNav({ role: "admin" });
    const header = resolveHeaderContext("/linkedin-insights", nav);
    expect(header.eyebrow).toBe("Marketing");
    expect(header.title).toBe("Métricas de redes sociais");
    expect(header.tabs.map((tab) => tab.label)).toEqual(["Resumo", "Instagram", "LinkedIn", "Site (GA4)"]);
    expect(header.activeHref).toBe("/linkedin-insights");
  });

  it("sem abas quando só uma página da funcionalidade está liberada", () => {
    const nav = buildNav({ role: null, permissions: ["/linkedin-insights"] });
    expect(resolveHeaderContext("/linkedin-insights", nav).tabs).toEqual([]);
  });

  it("usa o nome completo da funcionalidade no cabeçalho", () => {
    const nav = buildNav({ role: "admin" });
    expect(resolveHeaderContext("/icp", nav).title).toBe("ICP (perfil de cliente ideal)");
    expect(resolveHeaderContext("/meus-clientes/nps", nav).title).toBe("Gestão de NPS");
    expect(resolveHeaderContext("/perfil", nav).title).toBe("Meu perfil");
    expect(resolveHeaderContext("/nfc/leituras", nav).title).toBe("Leituras que formam trajetórias");
    expect(resolveHeaderContext("/nfc/tags", nav).title).toBe("NFC Hub");
  });

  it("configurações da Vistagem: engrenagem no cabeçalho, abas do módulo e nenhuma aba ativa", () => {
    const nav = buildNav({ role: "admin" });
    const naAba = resolveHeaderContext("/operacoes-legais/vistagem/juridico", nav);
    expect(naAba.configuracoes).toMatchObject({ href: "/operacoes-legais/vistagem/configuracoes", ativa: false });
    const naConfiguracao = resolveHeaderContext("/operacoes-legais/vistagem/configuracoes", nav);
    expect(naConfiguracao.title).toBe("Vistagem de Publicações BP");
    expect(naConfiguracao.activeHref).toBeNull();
    expect(naConfiguracao.tabs.length).toBeGreaterThan(1);
    expect(naConfiguracao.configuracoes?.ativa).toBe(true);
    // A página de configurações não vira aba nem aparece na sidebar.
    expect(visibleHrefs({ role: "admin" })).not.toContain("/operacoes-legais/vistagem/configuracoes");
  });

  it("Minhas entregas aparece para todo mundo da equipe, menos para o perfil só do PE27", () => {
    expect(visibleHrefs({ role: "admin" })).toContain("/minhas-entregas");
    expect(visibleHrefs({ role: null, permissions: null, department: "Trabalhista" })).toContain("/minhas-entregas");
    expect(visibleHrefs({ role: null, permissions: ["/planner"] })).toContain("/minhas-entregas");
  });

  it("Escolhas da equipe aparece para Marketing, admin e líderes, não para o colaborador comum", () => {
    expect(visibleHrefs({ role: "admin" })).toContain("/conteudo/escolhas");
    expect(visibleHrefs({ role: null, permissions: ["/conteudo/roteiros"], department: "Marketing" })).toContain("/conteudo/escolhas");
    expect(visibleHrefs({ role: null, permissions: null, department: "Trabalhista", ferias_view_enabled: true })).toContain("/conteudo/escolhas");
    expect(visibleHrefs({ role: null, permissions: null, department: "Trabalhista" })).not.toContain("/conteudo/escolhas");
    expect(visibleHrefs({ role: null, permissions: ["/conteudo/roteiros"], department: "Cível" })).not.toContain("/conteudo/escolhas");
  });
});
