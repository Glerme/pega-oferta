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

const {
  idDoLinkML,
  buscarProdutoML,
  buscarProdutosMercadoLivre,
  disponibilidadeMercadoLivre,
  salvarCredenciaisMercadoLivre,
  statusMercadoLivreApi,
} = await import("../src/lib/mercadolivre-api.ts");
const { converterLinkAfiliado } = await import("../src/lib/afiliado.ts");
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

test("disponibilidade e busca oficial /sites/MLB/search com OAuth, PolicyAgent 403, 429 e reuso do link de afiliado ML", async (t) => {
  delete process.env.MERCADOLIVRE_CLIENT_ID;
  delete process.env.MERCADOLIVRE_CLIENT_SECRET;
  delete process.env.MERCADOLIVRE_REFRESH_TOKEN;
  salvarCredenciaisMercadoLivre("");

  assert.equal(disponibilidadeMercadoLivre("").disponivel, false);
  assert.equal(disponibilidadeMercadoLivre("so_usuario").disponivel, false);

  // Sem credencial OAuth nao faz chamada de rede
  let chamadasRede = 0;
  t.mock.method(globalThis, "fetch", async () => {
    chamadasRede++;
    return new Response(null, { status: 500 });
  });
  const semCred = await buscarProdutosMercadoLivre("pokemon pelucia");
  assert.equal(semCred.ok, false);
  assert.equal(semCred.motivo, "credenciais");
  assert.equal(chamadasRede, 0);

  // Credenciais salvas no painel nunca expoem secret ou refresh_token
  salvarCredenciaisMercadoLivre("ml-app-1", "ml-secret-sigilo", "TG-refresh-sigilo");
  const st = statusMercadoLivreApi();
  assert.deepEqual(st, { configurado: true, client_id: "ml-app-1", origem: "painel" });
  assert.ok(!JSON.stringify(st).includes("sigilo"));
  assert.equal(disponibilidadeMercadoLivre("usuario:12345678").disponivel, true);
  assert.equal(disponibilidadeMercadoLivre("usuario").disponivel, false, "tag incompleta sem matt_tool nao libera busca");

  // Busca oficial bem-sucedida (mockada) + link de afiliado reutilizando converterLinkAfiliado
  const chamadas = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    chamadas.push({ url: String(url), auth: init?.headers?.Authorization || "" });
    if (String(url).endsWith("/oauth/token")) {
      return Response.json({ access_token: "APP_USR-busca-ok", refresh_token: "TG-girado-2", expires_in: 21600 });
    }
    if (String(url).includes("/sites/MLB/search")) {
      return Response.json({
        paging: { total: 40, offset: 0, limit: 20 },
        results: [
          {
            id: "MLB555111222",
            variation_id: 987654,
            title: "Pelúcia Pikachu Pokémon Original",
            price: 39.9,
            original_price: 59.9,
            permalink: "https://produto.mercadolivre.com.br/MLB-555111222-pelucia-pikachu-_JM",
            thumbnail: "http://http2.mlstatic.com/D_pikachu.jpg",
            sold_quantity: 120,
            reviews: { rating_average: 4.84 },
          },
        ],
      });
    }
    return new Response(null, { status: 404 });
  });

  const ok = await buscarProdutosMercadoLivre("pokemon pelucia", { pagina: 1, porPagina: 20 });
  assert.equal(ok.ok, true);
  assert.equal(ok.temMais, true);
  assert.equal(ok.produtos.length, 1);
  assert.equal(ok.produtos[0].id, "MLB555111222");
  assert.equal(ok.produtos[0].varianteId, "987654");
  assert.equal(ok.produtos[0].preco, 39.9);
  assert.equal(ok.produtos[0].precoAntigo, 59.9);
  assert.equal(ok.produtos[0].desconto, 33);
  assert.equal(ok.produtos[0].imagem, "https://http2.mlstatic.com/D_pikachu.jpg");
  assert.equal(ok.produtos[0].vendas, 120);
  assert.equal(ok.produtos[0].avaliacao, 4.8);
  assert.equal(chamadas[1].auth, "Bearer APP_USR-busca-ok");

  // Reuso do formato oficial de afiliado ja usado no repositorio (matt_word + matt_tool)
  const link = converterLinkAfiliado(ok.produtos[0].urlProduto, {
    amazon_tag: "",
    shopee_id: "",
    mercadolivre_tag: "usuario:12345678",
    aliexpress_id: "",
    awin_id: "",
  });
  assert.equal(link.convertido, true);
  assert.match(link.urlAfiliado, /matt_word=usuario/);
  assert.match(link.urlAfiliado, /matt_tool=12345678/);

  // 403 PolicyAgent isolado e sem scraping/bypass
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async () => {
    return new Response(
      JSON.stringify({ code: "PA_UNAUTHORIZED_RESULT_FROM_POLICIES", blocked_by: "PolicyAgent", message: "blocked" }),
      { status: 403 }
    );
  });
  const bloqueado = await buscarProdutosMercadoLivre("pokemon pelucia");
  assert.equal(bloqueado.ok, false);
  assert.equal(bloqueado.motivo, "policy_agent");
  assert.equal(bloqueado.status, 403);
  assert.match(bloqueado.erro, /PolicyAgent/i);

  // 429 cota
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ message: "rate limit" }), { status: 429 }));
  const cota = await buscarProdutosMercadoLivre("pokemon pelucia");
  assert.equal(cota.ok, false);
  assert.equal(cota.motivo, "cota");
  assert.equal(cota.status, 429);
});
