// Rode com: npm test
import assert from "node:assert/strict";
import dnsp from "node:dns/promises";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-foto-d2-"));
process.env.PEGA_DADOS_DIR = pasta;
process.env.NEXT_PUBLIC_APP_URL = "https://ofertas.pega.test";
process.env.PEGA_OFERTA_API_KEY = "chave-teste-d2";
after(() => {
  getDb().close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

await registrar();
dnsp.lookup = async () => [{ address: "93.184.216.34", family: 4 }];
syncBuiltinESMExports();

const paginas = new Map();
globalThis.fetch = async (url) => {
  const u = String(url);
  const entrada = paginas.get(u);
  if (!entrada) return new Response("<html></html>", { status: 404, headers: { "content-type": "text/html" } });
  const resp = new Response(entrada.html, { status: entrada.status ?? 200, headers: { "content-type": "text/html" } });
  Object.defineProperty(resp, "url", { value: entrada.urlFinal || u });
  return resp;
};

const { getDb } = await import("../src/lib/db.ts");
const { ehPaginaComFotoDeProduto, extrairMetadadosUrl, fotoDaPagina } = await import("../src/lib/scraper-og.ts");
const { POST: criarOfertaV1 } = await import("../src/app/api/v1/ofertas/route.ts");

const jpegFake = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 2)]).toString("base64");

beforeEach(() => {
  paginas.clear();
  const db = getDb();
  db.prepare("DELETE FROM ofertas").run();
  db.prepare("DELETE FROM marcas").run();
  db.prepare(
    "INSERT INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em) VALUES ('m1', 'Teste', 'teste', 'minhatag-20', '{{titulo}}', ?)"
  ).run(new Date().toISOString());
});

test("fotoDaPagina: Amazon prefere landingImage mesmo alem de 180KB e ignora og:image de logo", () => {
  const logo = "https://www.amazon.com.br/logo.png";
  const fotoProduto = "https://m.media-amazon.com/images/I/71produto._AC_SL1500_.jpg";
  const html = `<html><head><meta property="og:image" content="${logo}"></head><body>${"x".repeat(200_000)}<img id="landingImage" data-old-hires="${fotoProduto}" src="https://m.media-amazon.com/images/I/pequena.jpg"></body></html>`;
  assert.equal(fotoDaPagina(html, "https://www.amazon.com.br/dp/B0ABCDEF12"), fotoProduto);
});

test("ehPaginaComFotoDeProduto: aceita pagina de produto e recusa home ou busca", () => {
  assert.equal(ehPaginaComFotoDeProduto("https://www.amazon.com.br/dp/B0ABCDEF12"), true);
  assert.equal(ehPaginaComFotoDeProduto("https://www.mercadolivre.com.br/produto/up/MLBU12345678"), true);
  assert.equal(ehPaginaComFotoDeProduto("https://www.magazineluiza.com.br/tv/p/123456/"), true);
  assert.equal(ehPaginaComFotoDeProduto("https://www.amazon.com.br/"), false);
  assert.equal(ehPaginaComFotoDeProduto("https://www.amazon.com.br/s?k=fone"), false);
});

test("extrairMetadadosUrl: com exigirProduto=true ignora foto de pagina que nao e de produto e resolve AliExpress productIds", async () => {
  const urlBusca = "https://www.amazon.com.br/s?k=fone";
  paginas.set(urlBusca, {
    html: `<html><head><title>Busca Fone</title><meta property="og:image" content="https://m.media-amazon.com/images/I/banner.jpg"></head></html>`,
    urlFinal: urlBusca,
  });
  assert.equal((await extrairMetadadosUrl(urlBusca, true)).imagemUrl, "");
  assert.equal((await extrairMetadadosUrl(urlBusca, false)).imagemUrl, "https://m.media-amazon.com/images/I/banner.jpg");

  const urlMoedas = "https://m.aliexpress.com/p/coin-index/index.html?productIds=1005009999999";
  const urlItem = "https://pt.aliexpress.com/item/1005009999999.html";
  const fotoAli = "https://ae01.alicdn.com/kf/produto.jpg";
  paginas.set(urlItem, {
    html: `<html><head><title>Fone Ali</title><meta property="og:image" content="${fotoAli}"></head></html>`,
    urlFinal: urlItem,
  });
  assert.equal((await extrairMetadadosUrl(urlMoedas, true)).imagemUrl, fotoAli);
});

test("D2 em /api/v1/ofertas espelhada: prefere foto da loja e usa foto do grupo como reserva se faltar", async () => {
  const urlProd1 = "https://www.amazon.com.br/dp/B0PRODUTO1";
  const fotoLoja = "https://m.media-amazon.com/images/I/81fotoLoja._AC_SL1500_.jpg";
  paginas.set(urlProd1, {
    html: `<html><head><title>Fone Bluetooth X</title></head><body><img id="landingImage" data-old-hires="${fotoLoja}"></body></html>`,
    urlFinal: urlProd1,
  });

  const chamar = (body) =>
    criarOfertaV1(
      new Request("https://ofertas.pega.test/api/v1/ofertas", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer chave-teste-d2" },
        body: JSON.stringify(body),
      })
    );

  // 1) Loja tem foto do produto -> ganha da foto do grupo (imagem_url e imagem_base64)
  const r1 = await chamar({
    texto: `Fone Bluetooth X\nPor R$ 149,90\n${urlProd1}`,
    origem_label: "WhatsApp · Grupo Promo",
    espelho_ao_vivo: true,
    imagem_url: "https://cdn.grupo.test/arte-do-grupo.jpg",
    imagem_base64: jpegFake,
  });
  assert.equal(r1.status, 201);
  const d1 = await r1.json();
  assert.equal(d1.oferta.imagem_url, fotoLoja);

  // 2) Loja nao entrega foto -> mantem a foto do grupo (imagem_base64) como reserva (D2)
  const urlProd2 = "https://www.amazon.com.br/dp/B0SEMIMG02";
  paginas.set(urlProd2, {
    html: `<html><head><title>Produto Sem Foto</title></head><body>sem imagem</body></html>`,
    urlFinal: urlProd2,
  });
  const r2 = await chamar({
    texto: `Produto Sem Foto\nPor R$ 89,90\n${urlProd2}`,
    origem_label: "WhatsApp · Grupo Promo",
    espelho_ao_vivo: true,
    imagem_base64: jpegFake,
  });
  assert.equal(r2.status, 201);
  const d2 = await r2.json();
  assert.match(d2.oferta.imagem_url, /^https:\/\/ofertas\.pega\.test\/fotos\/[a-f0-9]{40}\.jpg$/);

  // 3) Loja redirecionou para pagina generica (home/busca) -> exigirProduto rejeita banner e cai na foto do grupo (D2)
  const urlProd3 = "https://www.amazon.com.br/dp/B0REDIR003";
  paginas.set(urlProd3, {
    html: `<html><head><title>Home Ofertas</title><meta property="og:image" content="https://m.media-amazon.com/images/I/banner-home.jpg"></head></html>`,
    urlFinal: "https://www.amazon.com.br/",
  });
  const r3 = await chamar({
    texto: `Produto Redirecionado\nPor R$ 129,90\n${urlProd3}`,
    origem_label: "WhatsApp · Grupo Promo",
    imagem_url: "https://cdn.grupo.test/reserva.jpg",
  });
  assert.equal(r3.status, 201);
  const d3 = await r3.json();
  assert.equal(d3.oferta.imagem_url, "https://cdn.grupo.test/reserva.jpg");
});
