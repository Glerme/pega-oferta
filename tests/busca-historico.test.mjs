import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "busca-historico-"));
Object.assign(process.env, {
  PEGA_DADOS_DIR: dados,
  WHATSAPP_URL: "http://wa.invalid",
  ALIEXPRESS_APP_KEY: "chave-falsa",
  ALIEXPRESS_APP_SECRET: "segredo-falso",
});
for (const k of ["AMAZON_CREATORS_CLIENT_ID", "AMAZON_CREATORS_CLIENT_SECRET", "AMAZON_CREATORS_PARTNER_TAG",
  "MERCADOLIVRE_CLIENT_ID", "MERCADOLIVRE_CLIENT_SECRET", "MERCADOLIVRE_REFRESH_TOKEN"]) delete process.env[k];
after(() => fs.rmSync(dados, { recursive: true, force: true }));

// Instalacao anterior: historico sem origem/termo e busca sem preco-alvo, ja com dados.
const antigo = new DatabaseSync(path.join(dados, "pega-oferta.db"));
antigo.exec(`
  CREATE TABLE historico_precos (id TEXT PRIMARY KEY, hash_dedup TEXT NOT NULL, preco REAL NOT NULL, criado_em TEXT NOT NULL);
  INSERT INTO historico_precos VALUES ('h0', 'aliexpress:900', 70, '2025-12-01T00:00:00.000Z');
  CREATE TABLE buscas_termos (
    jid TEXT PRIMARY KEY, fonte_id TEXT NOT NULL, termos TEXT NOT NULL DEFAULT '',
    lojas TEXT NOT NULL DEFAULT 'aliexpress,shopee', desconto_min INTEGER NOT NULL DEFAULT 0,
    preco_min REAL NOT NULL DEFAULT 0, preco_max REAL NOT NULL DEFAULT 0, vendas_min INTEGER NOT NULL DEFAULT 0,
    avaliacao_min REAL NOT NULL DEFAULT 0, intervalo_horas REAL NOT NULL DEFAULT 2, paginas INTEGER NOT NULL DEFAULT 1,
    por_pagina INTEGER NOT NULL DEFAULT 20, ativa INTEGER NOT NULL DEFAULT 1, atualizado_em TEXT NOT NULL);
  INSERT INTO buscas_termos (jid, fonte_id, termos, desconto_min, preco_max, atualizado_em)
    VALUES ('legado@g.us', 'fnt_x', 'pikachu', 25, 200, '2025-12-01T00:00:00.000Z');
`);
antigo.close();
await registrar();

const { getDb } = await import("../src/lib/db.ts");
const { getDbV3 } = await import("../src/lib/db-v3.ts");
const { adicionarGrupo } = await import("../src/lib/grupos.ts");
const { salvarItensBuscados } = await import("../src/lib/coletor.ts");
const rank = await import("../src/lib/preco-busca.ts");
const busca = await import("../src/lib/busca-termos.ts");
const { filtrosTermosParaSalvar } = await import("../src/lib/termos-busca.ts");
const db = getDb();
const fetchOriginal = globalThis.fetch;
after(() => { globalThis.fetch = fetchOriginal; });

const item = (id, preco, extra = {}) => ({
  loja: "aliexpress", id: String(id), titulo: `Pelúcia Pikachu modelo ${id}`, preco, precoAntigo: preco * 2, desconto: 50,
  imagem: `https://img/${id}.jpg`, urlProduto: `https://www.aliexpress.com/item/${id}.html`,
  urlAfiliado: `https://s.click.aliexpress.com/e/_${id}`, vendas: 100, avaliacao: 4.8, ...extra,
});
const sem = { desconto_min: 0, preco_min: 0, preco_max: 0, vendas_min: 0, avaliacao_min: 0 };
const T = (h) => new Date(`2026-01-01T${String(h).padStart(2, "0")}:00:00.000Z`);

test("preco-alvo e inclusivo; menor preco e estrito e exige historico anterior", () => {
  const c = rank.classificarPreco;
  assert.equal(c(40, null, 40).prioridade, 3, "igual ao alvo conta");
  assert.equal(c(40.01, null, 40).prioridade, 0);
  assert.equal(c(30, null, 40).prioridade, 3);
  for (const alvo of [null, 0, -5, NaN]) assert.equal(c(10, null, alvo).prioridade, 0, `alvo ${alvo}`);
  assert.equal(c(50, null, null).prioridade, 0, "sem historico nunca e menor preco");
  assert.equal(c(50, 50, null).prioridade, 0, "igual ao menor anterior nao e novo minimo");
  assert.equal(c(49.99, 50, null).prioridade, 2);
  assert.equal(c(0, 50, null).prioridade, 0, "preco invalido");
  const dupla = c(45, 90, 50);
  assert.equal(dupla.prioridade, 3);
  assert.equal(dupla.queda, 50);
  assert.match(dupla.motivo, /Preço-alvo de R\$ 50,00 atingido \(R\$ 45,00\) e menor preço já visto \(antes R\$ 90,00\)/);
});

test("historico: so conta o que veio estritamente antes e a instalacao antiga ganha as colunas", () => {
  getDbV3();
  const colunas = db.prepare("PRAGMA table_info(historico_precos)").all().map((c) => c.name);
  assert.ok(colunas.includes("origem") && colunas.includes("termo"));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM historico_precos WHERE id = 'h0' AND origem = ''").get().n, 1);
  assert.equal(rank.menorPrecoAnterior("aliexpress:900", "2026-01-01T00:00:00.000Z"), 70, "dado legado entra");
  rank.registrarObservacaoBusca("x:1", 20, "t", "2026-02-01T10:00:00.000Z");
  rank.registrarObservacaoBusca("x:1", 30, "t", "2026-02-01T12:00:00.000Z");
  assert.equal(rank.menorPrecoAnterior("x:1", "2026-02-01T10:00:00.000Z"), null, "no mesmo instante nao e anterior");
  assert.equal(rank.menorPrecoAnterior("x:1", "2026-02-01T11:00:00.000Z"), 20);
  assert.equal(rank.menorPrecoAnterior("x:1", "2026-02-01T13:00:00.000Z"), 20);
  rank.registrarObservacaoBusca("x:2", 0, "t", "2026-02-01T10:00:00.000Z");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM historico_precos WHERE hash_dedup = 'x:2'").get().n, 0, "preco invalido nao grava");
});

test("busca antiga continua valida: sem alvo, sem ajuste por termo, mesmas lojas", () => {
  const b = busca.lerBuscaDoGrupo("legado@g.us");
  assert.equal(b.preco_alvo, null);
  assert.deepEqual(b.filtros_termos, {});
  assert.deepEqual(b.lojas, ["aliexpress", "shopee"]);
  assert.equal(b.desconto_min, 25);
  assert.deepEqual(busca.filtrosEfetivos(b, "pikachu"), {
    lojas: ["aliexpress", "shopee"], desconto_min: 25, preco_min: 0, preco_max: 200, vendas_min: 0, avaliacao_min: 0, preco_alvo: null,
  });
});

test("observacoes repetidas ficam no historico sem reenfileirar; prioridade so para alvo ou menor preco", async () => {
  const jid = "rank@g.us";
  adicionarGrupo(jid, "Rank", "principal");
  const g = busca.salvarBuscaDoGrupo(jid, { termos: ["pelucia"], lojas: ["aliexpress"], preco_alvo: 40 });
  const fonte = db.prepare("SELECT * FROM fontes WHERE id = ?").get(g.fonte_id);
  const marca = db.prepare("SELECT * FROM marcas WHERE id = ?").get(fonte.marca_id);
  const f = { ...sem, preco_alvo: 40 };
  const salvar = (itens, filtros, quando) => salvarItensBuscados(fonte, marca, "pelucia", itens, { ...filtros, jid }, quando);
  const ofertaDe = (id) => db.prepare("SELECT id, criado_em FROM ofertas WHERE hash_dedup = ?").get(`aliexpress:${id}`);
  const rk = (id) => db.prepare("SELECT * FROM oferta_busca_rank WHERE oferta_id = ?").get(ofertaDe(id)?.id);
  const obs = (id) => db.prepare("SELECT preco FROM historico_precos WHERE hash_dedup = ? ORDER BY criado_em").all(`aliexpress:${id}`).map((r) => r.preco);

  // A: 60, preco acima do alvo, sem historico
  let r = await salvar([item(1, 60)], f, T(10));
  assert.equal(r.novas, 1);
  assert.equal(rk(1), undefined);
  // A de novo, mesmo preco e depois mais barato: repetida, nada novo na fila, observacoes gravadas
  r = await salvar([item(1, 60), item(1, 60)], f, T(11));
  assert.deepEqual([r.novas, r.duplicadas], [0, 2]);
  r = await salvar([item(1, 55)], f, T(12));
  assert.deepEqual([r.novas, r.duplicadas], [0, 1]);
  assert.deepEqual(obs(1), [60, 60, 55], "repetida no mesmo lote grava uma vez");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ofertas WHERE hash_dedup = 'aliexpress:1'").get().n, 1);

  // C: visto caro e filtrado (preco_max), depois barato: entra como menor preco ja visto
  await salvar([item(3, 90)], { ...sem, preco_max: 50 }, T(10));
  assert.equal(ofertaDe(3), undefined);
  assert.deepEqual(obs(3), [90], "filtrada tambem entra no historico");
  await salvar([item(3, 45)], { ...sem, preco_max: 50 }, T(13));
  assert.equal(rk(3).prioridade, 2);
  assert.equal(rk(3).queda, 50);
  assert.equal(rk(3).motivo, "Menor preço já visto (R$ 45,00, antes R$ 90,00)");

  // D: no preco-alvo exato, primeira vez que aparece
  await salvar([item(4, 40), item(5, 40.01)], f, T(13));
  assert.equal(rk(4).prioridade, 3);
  assert.equal(rk(4).motivo, "Preço-alvo de R$ 40,00 atingido (R$ 40,00)");
  assert.equal(rk(5), undefined);

  // legado: o produto 900 ja tinha 70 no historico antigo; 69 vira menor preco
  await salvar([item(900, 69)], sem, T(14));
  assert.equal(rk(900).prioridade, 2);

  // Fila: alvo > menor preco > ordem de sempre (mais recente primeiro) entre os sem prioridade
  const nasFila = new Date().toISOString();
  for (const o of db.prepare("SELECT id FROM ofertas").all()) {
    db.prepare("INSERT OR IGNORE INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em) VALUES (?, ?, 'fila', '', 0, ?, ?)").run(jid, o.id, nasFila, nasFila);
  }
  const ordem = db.prepare(
    `SELECT o.hash_dedup AS h FROM grupo_esteira x JOIN ofertas o ON o.id = x.oferta_id ${rank.JOIN_PRIORIDADE_BUSCA} WHERE x.jid = ? ORDER BY ${rank.ORDEM_PRIORIDADE_BUSCA}`
  ).all(jid).map((x) => x.h.replace("aliexpress:", ""));
  assert.deepEqual(ordem.slice(0, 3), ["4", "3", "900"]);
  const resto = db.prepare("SELECT hash_dedup AS h FROM ofertas ORDER BY criado_em DESC, hash_dedup ASC").all()
    .map((x) => x.h.replace("aliexpress:", "")).filter((h) => !["4", "3", "900"].includes(h));
  assert.deepEqual(ordem.slice(3), resto, "sem prioridade a ordem nao muda");

  // A prioridade e do grupo que buscou: outro grupo com a mesma oferta na fila nao herda faixa nem selo
  const agora = new Date().toISOString();
  for (const j of ["rank@g.us", "outro@g.us"]) {
    for (const id of [4, 3]) db.prepare("INSERT OR IGNORE INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em) VALUES (?, ?, 'fila', '', 0, ?, ?)").run(j, ofertaDe(id).id, agora, agora);
  }
  const doGrupo = (j) => db.prepare(
    `SELECT o.hash_dedup AS h, rb.prioridade AS p, rb.motivo AS m FROM grupo_esteira x JOIN ofertas o ON o.id = x.oferta_id ${rank.JOIN_PRIORIDADE_BUSCA}
     WHERE x.jid = ? ORDER BY ${rank.ORDEM_PRIORIDADE_BUSCA}`
  ).all(j).map((r) => [r.h.replace("aliexpress:", ""), r.p, r.m]);
  assert.deepEqual(doGrupo("rank@g.us").slice(0, 2).map((r) => [r[0], r[1]]), [["4", 3], ["3", 2]]);
  assert.ok(doGrupo("outro@g.us").every(([, p, m]) => p === null && m === null), "outro grupo nao herda a prioridade");
});

test("filtros por termo herdam do grupo; 0 desliga e null herda; termo removido perde o ajuste", () => {
  const jid = "heranca@g.us";
  adicionarGrupo(jid, "Heranca", "principal");
  busca.salvarBuscaDoGrupo(jid, {
    termos: ["a", "b", "c"], lojas: ["aliexpress"], desconto_min: 30, preco_max: 100, vendas_min: 10, avaliacao_min: 4, preco_alvo: 50,
    filtros_termos: {
      A: { desconto_min: 0, lojas: ["shopee", "amazon"], preco_alvo: 20 },
      b: { preco_alvo: 0, preco_max: 80 },
      zzz: { desconto_min: 5 },
    },
  });
  let s = busca.lerBuscaDoGrupo(jid);
  assert.deepEqual(Object.keys(s.filtros_termos).sort(), ["a", "b"], "chave normalizada; termo fora da lista ignorado");
  assert.deepEqual(busca.filtrosEfetivos(s, "a"), {
    lojas: ["shopee", "amazon"], desconto_min: 0, preco_min: 0, preco_max: 100, vendas_min: 10, avaliacao_min: 4, preco_alvo: 20,
  });
  const b = busca.filtrosEfetivos(s, "b");
  assert.deepEqual([b.preco_alvo, b.preco_max, b.desconto_min, b.lojas], [null, 80, 30, ["aliexpress"]]);
  assert.deepEqual(busca.filtrosEfetivos(s, "c"), {
    lojas: ["aliexpress"], desconto_min: 30, preco_min: 0, preco_max: 100, vendas_min: 10, avaliacao_min: 4, preco_alvo: 50,
  });
  // Mexer so no grupo nao apaga o ajuste dos termos; termo ausente do corpo fica como estava
  busca.salvarBuscaDoGrupo(jid, { desconto_min: 40, filtros_termos: { b: null } });
  s = busca.lerBuscaDoGrupo(jid);
  assert.deepEqual(Object.keys(s.filtros_termos), ["a"]);
  assert.equal(busca.filtrosEfetivos(s, "c").desconto_min, 40);
  // Limites: valores fora da faixa sao ajustados e faixa impossivel e recusada
  busca.salvarBuscaDoGrupo(jid, { filtros_termos: { c: { desconto_min: 500, avaliacao_min: 9, preco_alvo: 5_000_000, lojas: ["nada"] } } });
  const c = busca.lerBuscaDoGrupo(jid).filtros_termos.c;
  assert.deepEqual([c.desconto_min, c.avaliacao_min, c.preco_alvo, c.lojas], [99, 5, 1_000_000, null]);
  assert.throws(() => busca.salvarBuscaDoGrupo(jid, { filtros_termos: { c: { preco_min: 150 } } }), busca.ErroBusca);
  assert.throws(() => busca.salvarBuscaDoGrupo(jid, { preco_min: 500 }), busca.ErroBusca);
  // Ida e volta do "Herdar do grupo": a UI tira a chave do rascunho e o corpo do PUT manda null para ela
  const salvos = busca.lerBuscaDoGrupo(jid).filtros_termos;
  assert.ok(salvos.a);
  const { a: _removido, ...rascunho } = salvos;
  assert.equal(filtrosTermosParaSalvar(salvos, rascunho).a, null);
  assert.deepEqual(Object.keys(filtrosTermosParaSalvar(salvos, salvos)), Object.keys(salvos), "sem mudanca nada vai como null");
  busca.salvarBuscaDoGrupo(jid, { filtros_termos: filtrosTermosParaSalvar(salvos, rascunho) });
  assert.equal(busca.lerBuscaDoGrupo(jid).filtros_termos.a, undefined, "voltou a herdar e persistiu");
  // Sem termos, o grupo sozinho nao pode ter faixa impossivel
  const vazio = "vazio@g.us";
  adicionarGrupo(vazio, "Vazio", "principal");
  assert.throws(() => busca.salvarBuscaDoGrupo(vazio, { preco_min: 500, preco_max: 100 }), busca.ErroBusca);
  assert.equal(busca.lerBuscaDoGrupo(vazio), null, "nada foi gravado");
  assert.equal(busca.lerBuscaDoGrupo(jid).preco_min, 0, "recusado nao grava nada");
  busca.salvarBuscaDoGrupo(jid, { termos: ["c"] });
  assert.deepEqual(Object.keys(busca.lerBuscaDoGrupo(jid).filtros_termos), ["c"]);
  assert.equal(busca.salvarBuscaDoGrupo(jid, { preco_alvo: null }).preco_alvo, null);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM buscas_termos_filtros WHERE jid = ? AND termo != 'c'").get(jid).n, 0);
});

// ---- Mercado Livre e Amazon: isolados e explicitamente indisponiveis ----
let chamadas = [];
let rotas = {};
function mockFetch() {
  chamadas = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    chamadas.push({ url: u, init });
    const chave = Object.keys(rotas).find((k) => u.startsWith(k));
    if (!chave) throw new Error(`fetch inesperado: ${u}`);
    return rotas[chave](u, init);
  };
}
const ali = (produtos) => Response.json({
  aliexpress_affiliate_product_query_response: { resp_result: { resp_code: 200, result: { products: { product: produtos } } } },
});
const produtoAli = (id) => ({
  product_id: id, product_title: `Pelúcia Pikachu ${id}`, product_main_image_url: `https://ae/${id}.jpg`,
  product_detail_url: `https://www.aliexpress.com/item/${id}.html`, promotion_link: `https://s.click.aliexpress.com/e/_${id}`,
  target_sale_price: "49.90", target_original_price: "99.80", discount: "50%", lastest_volume: 320, evaluate_rate: "96.0%",
});

test("sem credencial, Mercado Livre e Amazon ficam indisponiveis, sem rede e sem derrubar AliExpress", async (t) => {
  t.mock.method(console, "warn", () => {});
  mockFetch();
  rotas = { "https://api-sg.aliexpress.com/sync": () => ali([produtoAli(7001)]) };
  const jid = "isolado@g.us";
  adicionarGrupo(jid, "Isolado", "principal");
  busca.salvarBuscaDoGrupo(jid, { termos: ["pikachu"], lojas: ["aliexpress", "mercadolivre", "amazon"] });
  assert.deepEqual(busca.credenciaisBusca(), { aliexpress: true, shopee: false, mercadolivre: false, amazon: false });
  assert.deepEqual(Object.keys(busca.motivosLojasBusca()).sort(), ["amazon", "mercadolivre", "shopee"]);
  const r = await busca.buscarTermo(jid, "pikachu");
  assert.equal(r.novas, 1);
  assert.deepEqual(chamadas.map((c) => new URL(c.url).host), ["api-sg.aliexpress.com"], "nenhuma chamada a ML nem Amazon");
  assert.match(r.erro, /Mercado Livre: Sem credenciais da API do Mercado Livre\./);
  assert.match(r.erro, /Amazon: Sem credenciais da Creators API da Amazon\./);
  const estado = busca.lerBuscaDoGrupo(jid).estado[0];
  assert.deepEqual(estado.lojas_ok, ["aliexpress"]);
  assert.deepEqual(Object.keys(estado.erros_lojas).sort(), ["amazon", "mercadolivre"]);

  // So lojas sem credencial: nada de busca, nenhuma oferta, motivo claro
  const so = "so-novas@g.us";
  adicionarGrupo(so, "So novas", "principal");
  busca.salvarBuscaDoGrupo(so, { termos: ["pikachu"], lojas: ["amazon", "mercadolivre"] });
  chamadas = [];
  assert.equal(await busca.buscarTermo(so, "pikachu"), null);
  assert.equal(chamadas.length, 0);
  assert.deepEqual(busca.disponibilidadeBusca(so), { estado: "bloqueada", motivo: "Selecione uma loja com chave da API." });
  assert.equal(busca.proximoTermoVencido(Date.now(), so), null);
});

test("Amazon (Creators API) e Mercado Livre com credenciais: OAuth oficial, mapeamento e falhas parciais", async (t) => {
  t.mock.method(console, "warn", () => {});
  Object.assign(process.env, {
    AMAZON_CREATORS_CLIENT_ID: "amz-id-falso", AMAZON_CREATORS_CLIENT_SECRET: "amz-segredo-falso", AMAZON_CREATORS_PARTNER_TAG: "minhaloja-20",
    MERCADOLIVRE_CLIENT_ID: "ml-id", MERCADOLIVRE_CLIENT_SECRET: "ml-segredo-falso", MERCADOLIVRE_REFRESH_TOKEN: "ml-refresh-falso",
  });
  db.prepare("UPDATE marcas SET mercadolivre_tag = 'usuario:12345678'").run();
  after(() => {
    for (const k of ["AMAZON_CREATORS_CLIENT_ID", "AMAZON_CREATORS_CLIENT_SECRET", "AMAZON_CREATORS_PARTNER_TAG",
      "MERCADOLIVRE_CLIENT_ID", "MERCADOLIVRE_CLIENT_SECRET", "MERCADOLIVRE_REFRESH_TOKEN"]) delete process.env[k];
  });
  mockFetch();
  const amazonOk = () => Response.json({
    searchResult: { items: [{
      asin: "B0ABCDEFGH", detailPageURL: "https://www.amazon.com.br/dp/B0ABCDEFGH?tag=minhaloja-20&linkCode=osi",
      images: { primary: { large: { url: "https://m.media-amazon.com/a.jpg" } } },
      itemInfo: { title: { displayValue: "Pelúcia Pikachu Pokémon 30cm" } },
      offersV2: { listings: [{ price: { money: { amount: 79.9 }, savingBasis: { money: { amount: 99.9 } }, savings: { percentage: 20 } } }] },
    }, { asin: "invalido" }] },
  });
  rotas = {
    "https://api-sg.aliexpress.com/sync": () => ali([produtoAli(7101)]),
    "https://api.amazon.com/auth/o2/token": () => Response.json({ access_token: "tok-amz", expires_in: 3600, token_type: "bearer" }),
    "https://creatorsapi.amazon/catalog/v1/searchItems": amazonOk,
    "https://api.mercadolibre.com/oauth/token": () => Response.json({ access_token: "tok-ml", refresh_token: "ml-refresh-2", expires_in: 21600 }),
    "https://api.mercadolibre.com/sites/MLB/search": () => Response.json({ results: [{
      id: "MLB1234567890", title: "Pelúcia Pikachu Pokémon 25cm", price: 59.9, original_price: 89.9,
      thumbnail: "http://http2.mlstatic.com/D_1.jpg", permalink: "https://produto.mercadolivre.com.br/MLB-1234567890-pelucia-pikachu-_JM", sold_quantity: 40,
    }] }),
  };
  const jid = "novas@g.us";
  adicionarGrupo(jid, "Novas lojas", "principal");
  busca.salvarBuscaDoGrupo(jid, { termos: ["pikachu pelucia"], lojas: ["aliexpress", "mercadolivre", "amazon"] });
  assert.deepEqual(busca.credenciaisBusca(), { aliexpress: true, shopee: false, mercadolivre: true, amazon: true });
  const r = await busca.buscarTermo(jid, "pikachu pelucia");
  assert.equal(r.novas, 3);
  assert.equal(r.erro, undefined);

  const token = chamadas.find((c) => c.url.startsWith("https://api.amazon.com/"));
  assert.deepEqual(JSON.parse(token.init.body), {
    grant_type: "client_credentials", client_id: "amz-id-falso", client_secret: "amz-segredo-falso", scope: "creatorsapi::default",
  });
  const api = chamadas.find((c) => c.url.startsWith("https://creatorsapi.amazon/"));
  assert.equal(api.init.headers.Authorization, "Bearer tok-amz");
  assert.equal(api.init.headers["x-marketplace"], "www.amazon.com.br");
  const corpo = JSON.parse(api.init.body);
  assert.deepEqual([corpo.keywords, corpo.partnerTag, corpo.marketplace, corpo.itemCount, corpo.itemPage],
    ["pikachu pelucia", "minhaloja-20", "www.amazon.com.br", 10, 1]);
  assert.ok(!api.init.body.includes("amz-segredo-falso"));
  const ml = chamadas.find((c) => c.url.startsWith("https://api.mercadolibre.com/sites/"));
  assert.equal(ml.init.headers.Authorization, "Bearer tok-ml");
  assert.equal(new URL(ml.url).searchParams.get("q"), "pikachu pelucia");

  const amz = db.prepare("SELECT * FROM ofertas WHERE hash_dedup = 'amazon:B0ABCDEFGH'").get();
  assert.equal(amz.preco, 79.9);
  assert.equal(amz.preco_antigo, 99.9);
  assert.equal(amz.desconto_pct, 20);
  assert.equal(amz.url_afiliado, "https://www.amazon.com.br/dp/B0ABCDEFGH?tag=minhaloja-20&linkCode=osi", "link direto da API");
  const mlo = db.prepare("SELECT * FROM ofertas WHERE hash_dedup = 'mercadolivre:MLB1234567890'").get();
  assert.equal(mlo.preco, 59.9);
  assert.equal(mlo.desconto_pct, 33);
  assert.equal(mlo.imagem_url, "https://http2.mlstatic.com/D_1.jpg");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM historico_precos WHERE origem = 'busca' AND hash_dedup IN ('amazon:B0ABCDEFGH','mercadolivre:MLB1234567890')").get().n, 2);

  // Falha parcial: Amazon limitada (429) e ML recusado; AliExpress segue
  mockFetch();
  rotas = {
    "https://api-sg.aliexpress.com/sync": () => ali([produtoAli(7102)]),
    "https://api.amazon.com/auth/o2/token": () => Response.json({ access_token: "tok-amz", expires_in: 3600 }),
    "https://creatorsapi.amazon/catalog/v1/searchItems": () => new Response("{}", { status: 429, headers: { "Retry-After": "120" } }),
    "https://api.mercadolibre.com/sites/MLB/search": () => new Response("{}", { status: 403 }),
  };
  db.prepare("UPDATE buscas_termos_estado SET proxima_busca = '' WHERE jid = ?").run(jid);
  const falha = await busca.buscarTermo(jid, "pikachu pelucia");
  assert.equal(falha.novas, 1);
  assert.match(falha.erro, /Mercado Livre: O Mercado Livre recusou o acesso à busca\./);
  assert.match(falha.erro, /Amazon: A Amazon atingiu o limite de consultas\./);
  assert.deepEqual(busca.lerBuscaDoGrupo(jid).estado[0].lojas_ok, ["aliexpress"]);
  const cota = db.prepare("SELECT ate FROM buscas_termos_cota WHERE loja = 'amazon'").get();
  assert.ok(cota.ate > Date.now() + 100_000, "espera so da Amazon");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM buscas_termos_cota WHERE loja IN ('aliexpress','mercadolivre')").get().n, 0);
});

test("ML sem tag de afiliado fica indisponivel mesmo com credenciais", () => {
  Object.assign(process.env, { MERCADOLIVRE_CLIENT_ID: "i", MERCADOLIVRE_CLIENT_SECRET: "s", MERCADOLIVRE_REFRESH_TOKEN: "r" });
  db.prepare("UPDATE marcas SET mercadolivre_tag = ''").run();
  try {
    assert.equal(busca.motivoLojaIndisponivel("mercadolivre"), "Configure a tag de afiliado do Mercado Livre em Afiliados.");
  } finally {
    for (const k of ["MERCADOLIVRE_CLIENT_ID", "MERCADOLIVRE_CLIENT_SECRET", "MERCADOLIVRE_REFRESH_TOKEN"]) delete process.env[k];
  }
});
