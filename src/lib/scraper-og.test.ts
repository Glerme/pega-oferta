import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { getDb } from "./db";
import { extrairMetadadosUrl } from "./scraper-og";
import { salvarCredenciaisShopee } from "./shopee-api";

test("recupera a foto da Shopee pela API quando a página responde 403", async (t) => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "pega-shopee-"));
  process.chdir(dir);
  t.after(() => {
    getDb().close();
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  salvarCredenciaisShopee("app-teste", "segredo-teste");

  const produto = "https://shopee.com.br/opaanlp/123/58208580036";
  const foto = "https://down-br.img.susercontent.com/file/foto";
  let itemId = 58208580036;
  const consultas: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    if (url === produto) return new Response(null, { status: 403 });
    consultas.push(url);
    assert.equal(init?.method, "POST");
    assert.match(String(init?.body), /productOfferV2\(itemId:58208580036,/);
    return Response.json({ data: { productOfferV2: { nodes: [{ itemId, imageUrl: foto }] } } });
  });

  assert.equal((await extrairMetadadosUrl(produto)).imagemUrl, foto);
  itemId = 42;
  assert.equal((await extrairMetadadosUrl(produto)).imagemUrl, "");
  assert.deepEqual(consultas, Array(2).fill("https://open-api.affiliate.shopee.com.br/graphql"));
});
