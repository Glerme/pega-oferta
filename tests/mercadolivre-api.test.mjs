import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "ml-api-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

const { idDoLinkML, buscarProdutoML } = await import("../src/lib/mercadolivre-api.ts");
const { getDb } = await import("../src/lib/db.ts");

test("ID MLB sai dos formatos de link do Mercado Livre", () => {
  assert.deepEqual(idDoLinkML("https://produto.mercadolivre.com.br/MLB-1234567890-fone-bluetooth-_JM"), { tipo: "item", id: "MLB1234567890" });
  assert.deepEqual(idDoLinkML("https://www.mercadolivre.com.br/fone-bluetooth/p/MLB19703298"), { tipo: "produto", id: "MLB19703298" });
  assert.deepEqual(idDoLinkML("https://www.mercadolivre.com.br/fone/p/MLB19703298?pdp_filters=item_id:MLB111&wid=MLB4000000001"), { tipo: "item", id: "MLB4000000001" });
  assert.deepEqual(idDoLinkML("https://www.mercadolivre.com.br/social/x?item_id=MLB-4000000002&matt_tool=1"), { tipo: "item", id: "MLB4000000002" });
  // Link escondido no ?go= da pagina do anti-robo
  assert.deepEqual(
    idDoLinkML("https://www.mercadolivre.com.br/gz/account-verification?go=https%3A%2F%2Fproduto.mercadolivre.com.br%2FMLB-3333333333-tenis-_JM"),
    { tipo: "item", id: "MLB3333333333" }
  );
  assert.equal(idDoLinkML("https://www.mercadolivre.com.br/ofertas"), null);
});

test("link do ML bloqueado pega foto e título pela API oficial com o token renovado", async (t) => {
  const chamadas = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    chamadas.push([url, init?.headers?.Authorization || String(init?.body || "")]);
    if (url.endsWith("/oauth/token")) return Response.json({ access_token: "APP_USR-novo", refresh_token: "TG-girado", expires_in: 21600 });
    if (url.endsWith("/items/MLB1234567890")) {
      return Response.json({ title: "Fone Bluetooth XYZ Preto", thumbnail: "http://http2.mlstatic.com/D_thumb.jpg", pictures: [{ secure_url: "https://http2.mlstatic.com/D_foto-O.jpg" }] });
    }
    if (url.endsWith("/products/MLB19703298")) return Response.json({ name: "Fone de Catálogo", pictures: [{ url: "https://http2.mlstatic.com/D_cat.jpg" }] });
    return new Response(null, { status: 404 });
  });

  delete process.env.MERCADOLIVRE_CLIENT_ID;
  assert.deepEqual(await buscarProdutoML("https://produto.mercadolivre.com.br/MLB-1234567890-fone-_JM"), { imagemUrl: "", titulo: "" });
  assert.equal(chamadas.length, 0, "sem credencial não chama a API");

  Object.assign(process.env, { MERCADOLIVRE_CLIENT_ID: "123", MERCADOLIVRE_CLIENT_SECRET: "segredo", MERCADOLIVRE_REFRESH_TOKEN: "TG-inicial" });
  assert.deepEqual(await buscarProdutoML("https://produto.mercadolivre.com.br/MLB-1234567890-fone-_JM"), {
    imagemUrl: "https://http2.mlstatic.com/D_foto-O.jpg",
    titulo: "Fone Bluetooth XYZ Preto",
  });
  assert.match(chamadas[0][1], /grant_type=refresh_token.*refresh_token=TG-inicial/);
  assert.equal(chamadas[1][1], "Bearer APP_USR-novo");
  assert.equal(JSON.parse(getDb().prepare("SELECT valor FROM configuracoes WHERE chave = 'ml_oauth'").get().valor).refresh_token, "TG-girado");

  // Token ainda valido: nao renova de novo
  assert.deepEqual(await buscarProdutoML("https://www.mercadolivre.com.br/fone/p/MLB19703298"), {
    imagemUrl: "https://http2.mlstatic.com/D_cat.jpg",
    titulo: "Fone de Catálogo",
  });
  assert.equal(chamadas.filter(([u]) => u.endsWith("/oauth/token")).length, 1);
  assert.deepEqual(await buscarProdutoML("https://produto.mercadolivre.com.br/MLB-9999999999-x-_JM"), { imagemUrl: "", titulo: "" });
});
