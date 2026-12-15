import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dirTeste = fs.mkdtempSync(path.join(os.tmpdir(), "ad-analytics-"));
const base = "https://painel.example";
const caminhoApi = "/api/v1/analytics";
const segredo = "segredo-interno-de-teste";
const grupoA = "120363000000000001@g.us";
const grupoB = "120363000000000002@g.us";
const grupoForaDaLista = "120363000000000003@g.us";
const fuso = "America/Sao_Paulo";
process.env.PEGA_DADOS_DIR = dirTeste;
process.env.PEGA_SEGREDO_INTERNO = segredo;
process.env.PEGA_ANALYTICS_WHATSAPP_JIDS = `${grupoA}, ${grupoB}`;
process.env.PEGA_FUSO = fuso;
process.env.NEXT_PUBLIC_APP_URL = base;

await registrar();
const { getDb } = await import("../src/lib/db.ts");
const { getLandingDb } = await import("../src/lib/landing.ts");
const { getDbV3 } = await import("../src/lib/db-v3.ts");
const { criarTokenApi } = await import("../src/lib/api-tokens.ts");
const { GET: carregarLanding } = await import("../src/app/lp/route.ts");
const { GET: clicarCta } = await import("../src/app/lp/ir/[canal]/route.ts");
const { GET: entrar } = await import("../src/app/entrar/[slug]/route.ts");
const { GET: consultar, POST: ingerir } = await import("../src/app/api/v1/analytics/route.ts");

const db = getDb();
const autorizacao = { Authorization: `Bearer ${criarTokenApi("Analytics teste").token}` };
const interno = { "x-pega-segredo": segredo };
const dia = new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" });

function pedido(caminho, init) {
  return new Request(new URL(caminho, base), init);
}

async function analytics() {
  const resposta = await consultar(pedido(caminhoApi, { headers: autorizacao }));
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get("cache-control"), "no-store");
  return resposta.json();
}

function membership(evento, headers = interno) {
  const body = typeof evento === "string" ? evento : JSON.stringify(evento);
  return ingerir(pedido(caminhoApi, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  }));
}

function redirecionamento(resposta) {
  assert.equal(resposta.status, 302);
  return new URL(resposta.headers.get("location"));
}

function clique(canal, query, method = "GET") {
  return clicarCta(pedido(`/lp/ir/${canal}?${query}`, { method }), { params: Promise.resolve({ canal }) });
}

const htmlLanding = '<head></head><a href="{{whatsapp_link}}">WhatsApp</a><a href="{{telegram_link}}">Telegram</a>';

beforeEach(async () => {
  // Inicializa as tabelas lazy pela API e limpa os eventos entre cenários.
  await analytics();
  db.exec("DELETE FROM analytics_landing; DELETE FROM analytics_cascata; DELETE FROM analytics_membership");
  getLandingDb().exec("DELETE FROM landing_pages");
  getDbV3().exec("DELETE FROM grupos_cascata; DELETE FROM cliques_cascata");
  db.prepare(`
    INSERT INTO landing_pages
      (id, nome, html, ativa, whatsapp_ativo, whatsapp_link, telegram_ativo, telegram_link, criado_em, atualizado_em)
    VALUES ('lp-teste', 'Landing teste', ?, 1, 1, 'https://chat.whatsapp.com/convite', 1, 'https://t.me/convite', '', '')
  `).run(htmlLanding);
});

after(() => {
  db.close();
  fs.rmSync(dirTeste, { recursive: true, force: true });
});

test("landing agrega visitas e cliques por dia, canal e cada uma das três UTMs", async () => {
  const hoje = dia.format(new Date());
  const ontem = dia.format(new Date(Date.now() - 86_400_000));
  const dimensoes = { utm_source: "meta", utm_campaign: "dezembro", utm_content: "video" };
  const query = new URLSearchParams(dimensoes);
  const visitar = (utms, method = "GET") => carregarLanding(pedido(`/lp?${utms}`, { method }));

  assert.equal((await visitar(query)).status, 200);
  redirecionamento(await clique("whatsapp", query));
  db.prepare("UPDATE analytics_landing SET dia = ?").run(ontem);

  for (let i = 0; i < 2; i++) {
    assert.equal((await visitar(query)).status, 200);
    redirecionamento(await clique("whatsapp", query));
  }
  redirecionamento(await clique("telegram", query));

  const variacoes = [
    { ...dimensoes, utm_source: "instagram" },
    { ...dimensoes, utm_campaign: "janeiro" },
    { ...dimensoes, utm_content: "banner" },
  ];
  for (const variacao of variacoes) {
    const params = new URLSearchParams(variacao);
    assert.equal((await visitar(params)).status, 200);
    redirecionamento(await clique("whatsapp", params));
  }
  await visitar(query, "HEAD");
  await clique("whatsapp", query, "HEAD");
  await clique("canal-invalido", query);

  const atual = { dia: hoje, ...dimensoes, total: 2 };
  const anterior = { dia: ontem, ...dimensoes, total: 1 };
  const outras = variacoes.map((variacao) => ({ dia: hoje, ...variacao, total: 1 }));
  const { landing } = await analytics();
  assert.deepEqual(landing.visitas, [outras[0], outras[2], atual, outras[1], anterior]);
  assert.deepEqual(landing.cliques, [
    { ...atual, canal: "telegram", total: 1 },
    ...[outras[0], outras[2], atual, outras[1], anterior].map((linha) => ({ ...linha, canal: "whatsapp" })),
  ]);
  assert.equal(db.prepare("SELECT cliques_whatsapp FROM landing_pages WHERE id = 'lp-teste'").get().cliques_whatsapp, 6);
});

test("CTA e cascata preservam todas as UTMs, inclusive repetidas, vazias e personalizadas", async () => {
  db.exec("UPDATE landing_pages SET whatsapp_modo = 'cascata', cascata_slug = 'dezembro'");
  const convite = "https://chat.whatsapp.com/aberto?utm_source=antigo&mode=invite#grupo";
  const inserir = db.prepare(`
    INSERT INTO grupos_cascata
      (id, campanha_slug, campanha_nome, ordem, nome_grupo, link_convite, membros_atuais, limite_membros, criado_em)
    VALUES (?, 'dezembro', 'Dezembro', ?, ?, ?, ?, 1, '')
  `);
  inserir.run("cheio", 1, "Cheio", "https://chat.whatsapp.com/cheio", 1);
  inserir.run("aberto", 2, "Aberto", convite, 0);

  const pares = [
    ["utm_source", "meta"],
    ["utm_medium", "pago"],
    ["utm_campaign", "Promoção & Natal"],
    ["utm_content", "vídeo #1"],
    ["utm_term", "a+b"],
    ["utm_personalizada", 'ação <"teste">'],
    ["utm_personalizada", ""],
  ];
  const query = new URLSearchParams([...pares, ["fbclid", "fora"], ["outro", "fora"]]);
  const html = await (await carregarLanding(pedido(`/lp?${query}`))).text();
  for (const canal of ["whatsapp", "telegram"]) {
    const href = html.match(new RegExp(`<a href="(/lp/ir/${canal}[^"]*)"`))?.[1];
    assert.ok(href, canal);
    assert.match(href, /&amp;utm_/);
    const cta = new URL(href.replaceAll("&amp;", "&"), base);
    assert.deepEqual([...cta.searchParams], pares);

    const destino = redirecionamento(await clique(canal, cta.searchParams));
    assert.deepEqual([...destino.searchParams], pares);
    if (canal === "telegram") {
      assert.equal(destino.origin + destino.pathname, "https://t.me/convite");
    } else {
      assert.equal(destino.pathname, "/entrar/dezembro");
      for (let i = 0; i < 2; i++) {
        const final = redirecionamento(await entrar(pedido(destino), { params: Promise.resolve({ slug: "dezembro" }) }));
        assert.equal(final.origin + final.pathname, "https://chat.whatsapp.com/aberto");
        assert.equal(final.hash, "#grupo");
        assert.deepEqual([...final.searchParams], [["mode", "invite"], ...pares]);
      }
    }
  }
  assert.deepEqual((await analytics()).cascata, [{
    dia: dia.format(new Date()),
    campanha_slug: "dezembro",
    grupo_id: "aberto",
    utm_source: "meta",
    utm_campaign: "Promoção & Natal",
    utm_content: "vídeo #1",
    total: 2,
  }]);
});

test("dimensões descartam valores inválidos e aceitam 120 caracteres após trim", async () => {
  const limite = "x".repeat(120);
  const query = new URLSearchParams({
    utm_source: "x".repeat(121),
    utm_campaign: ` ${limite} `,
    utm_content: "controle\u0000interno",
  });
  await carregarLanding(pedido(`/lp?${query}`));
  query.set("utm_content", "invisível\u200Bno meio");
  await carregarLanding(pedido(`/lp?${query}`));
  query.set("utm_content", "decodificação\uFFFDinválida");
  await carregarLanding(pedido(`/lp?${query}`));
  redirecionamento(await clique("whatsapp", query));

  const linha = { dia: dia.format(new Date()), utm_source: "", utm_campaign: limite, utm_content: "", total: 3 };
  const { landing } = await analytics();
  assert.deepEqual(landing.visitas, [linha]);
  assert.deepEqual(landing.cliques, [{ ...linha, canal: "whatsapp", total: 1 }]);
});

test("API exige autenticação padrão no GET e segredo interno na ingestão", async () => {
  for (const headers of [{}, { Authorization: "Bearer po_live_invalido" }]) {
    assert.equal((await consultar(pedido(caminhoApi, { headers }))).status, 401);
  }
  await analytics();

  const evento = { group_jid: grupoA, acao: "add", quantidade: 1 };
  for (const headers of [{}, autorizacao, { "x-pega-segredo": "errado" }]) {
    assert.equal((await membership(evento, headers)).status, 403);
  }
  assert.deepEqual((await analytics()).grupos, []);
  assert.equal((await membership(evento)).status, 204);
  assert.equal((await analytics()).grupos[0].total, 1);
});

test("ingestão rejeita JID individual, ação inválida, quantidades fora do limite e dados pessoais", async () => {
  const participante = "5511999990000";
  const evento = { group_jid: grupoA, acao: "add", quantidade: 1 };
  for (const invalido of [
    "{",
    { ...evento, group_jid: `${participante}@s.whatsapp.net` },
    { ...evento, acao: "promote" },
    { ...evento, quantidade: 0 },
    { ...evento, quantidade: -1 },
    { ...evento, quantidade: 1.5 },
    { ...evento, quantidade: "1" },
    { ...evento, quantidade: 2001 },
    { ...evento, participants: [`${participante}@s.whatsapp.net`] },
    { ...evento, telefone: participante },
  ]) {
    assert.equal((await membership(invalido)).status, 400, JSON.stringify(invalido));
  }
  assert.deepEqual(db.prepare("SELECT * FROM analytics_membership").all(), []);
  assert.equal((await membership({ ...evento, quantidade: 2000 })).status, 204);
  assert.equal((await analytics()).grupos[0].total, 2000);
});

test("membership armazena apenas totais diários de entradas e saídas por grupo configurado", async () => {
  for (const [group_jid, acao, quantidade] of [
    [grupoA, "add", 2],
    [grupoA, "add", 3],
    [grupoA, "remove", 1],
    [grupoA, "remove", 2],
    [grupoB, "add", 4],
    [grupoForaDaLista, "add", 5],
  ]) {
    assert.equal((await membership({ group_jid, acao, quantidade })).status, 204);
  }

  const hoje = dia.format(new Date());
  const totais = [
    { dia: hoje, group_jid: grupoA, acao: "add", total: 5 },
    { dia: hoje, group_jid: grupoA, acao: "remove", total: 3 },
    { dia: hoje, group_jid: grupoB, acao: "add", total: 4 },
  ];
  const registros = db.prepare("SELECT * FROM analytics_membership ORDER BY group_jid, acao").all();
  assert.deepEqual(registros.map((linha) => ({ ...linha })), totais);
  const resultado = await analytics();
  assert.deepEqual(resultado.grupos, totais.map((linha) => ({ ...linha, sem_atribuicao: true })));
  assert.deepEqual(resultado.landing, { visitas: [], cliques: [] });
  assert.deepEqual(resultado.cascata, []);
});
