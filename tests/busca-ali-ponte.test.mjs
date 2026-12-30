// Busca AliExpress: promotion_link /s/ invalido cai no gerador proprio a partir da URL original validada;
// "Pok É Mon" vira "Pokémon" apenas no titulo da busca AliExpress; /e/ valido passa na conferencia sem relaxar o resto.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-ali-busca-"));
Object.assign(process.env, {
  PEGA_DADOS_DIR: pasta,
  WHATSAPP_URL: "http://wa.invalid",
  ALIEXPRESS_APP_KEY: "chave-falsa",
  ALIEXPRESS_APP_SECRET: "segredo-falso",
});
after(() => fs.rmSync(pasta, { recursive: true, force: true }));
await registrar();

const { getDb } = await import("../src/lib/db.ts");
const { adicionarGrupo, atualizarGrupo, esteiraDoGrupo, getDbGrupos } = await import("../src/lib/grupos.ts");
const { compilarPalavrasNicho, compararPalavrasNicho } = await import("../src/lib/nichos.ts");
const { linkComTagDoUsuario, linkDeLojaOficial } = await import("../src/lib/afiliado.ts");
const { normalizarTituloBuscaAliExpress, itemDoAliExpress, salvarBuscaDoGrupo, buscarTermo } = await import("../src/lib/busca-termos.ts");
const { quebrar, salvarRigor } = await import("../src/lib/quebra.ts");

const db = getDb();
const TITULO = "144 Pet Pok É Mon Estatuetas Pok É Mon Pok É Mon Brinquedo de Ovo Torcido Bonecas Presentes de Natal para Crianças";
const TITULO_NORMAL = "144 Pet Pokémon Estatuetas Pokémon Pokémon Brinquedo de Ovo Torcido Bonecas Presentes de Natal para Crianças";
const PRODUTO = "https://www.aliexpress.com/item/1005012807765854.html";

db.prepare("UPDATE marcas SET aliexpress_id = '_DONO123', amazon_tag = 'exemplo-20' WHERE id = 'mrc_principal'").run();

let respostaAli = [];
globalThis.fetch = async (url) => {
  if (String(url) === "https://api-sg.aliexpress.com/sync") {
    return Response.json({
      aliexpress_affiliate_product_query_response: {
        resp_result: { resp_code: 200, result: { products: { product: respostaAli } } },
      },
    });
  }
  throw new Error(`fetch inesperado: ${url}`);
};
beforeEach(() => { respostaAli = []; });

function produto(extra = {}) {
  return {
    product_id: 1005012807765854,
    product_title: TITULO,
    product_main_image_url: "https://ae01.alicdn.com/img.jpg",
    product_detail_url: PRODUTO,
    promotion_link: "https://s.click.aliexpress.com/s/invalido",
    target_sale_price: "49.90",
    target_original_price: "99.80",
    discount: "50%",
    lastest_volume: 320,
    evaluate_rate: "96.0%",
    ...extra,
  };
}

test("normalizacao restrita de Pok É Mon no titulo da busca AliExpress: positivo e negativo com pokemon!", () => {
  assert.equal(normalizarTituloBuscaAliExpress(TITULO), TITULO_NORMAL);
  assert.equal(normalizarTituloBuscaAliExpress("Pokémon Pikachu original"), "Pokémon Pikachu original");
  assert.equal(normalizarTituloBuscaAliExpress("Pok É Monstro"), "Pok É Monstro");
  assert.equal(normalizarTituloBuscaAliExpress("Pok E Mon sem acento"), "Pok E Mon sem acento");

  const inclusao = compilarPalavrasNicho(["pokemon!"]);
  assert.equal(compararPalavrasNicho(TITULO)(inclusao), false, "titulo cru nao casa");
  assert.equal(compararPalavrasNicho(TITULO_NORMAL)(inclusao), true, "titulo normalizado casa");
  assert.equal(compararPalavrasNicho("Jogo Pokémonista")(inclusao), false, "nao amplia o filtro");
  assert.equal(compararPalavrasNicho("Capa Pokémon")(inclusao), true);
});

test("itemDoAliExpress: /s/ invalido e descartado; /e/ valido fica; URL original e validada", () => {
  const semLink = itemDoAliExpress(produto());
  assert.equal(semLink.urlAfiliado, "");
  assert.equal(semLink.titulo, TITULO_NORMAL);
  assert.equal(semLink.urlProduto, PRODUTO);

  const comE = itemDoAliExpress(produto({ promotion_link: "https://s.click.aliexpress.com/e/_ok" }));
  assert.equal(comE.urlAfiliado, "https://s.click.aliexpress.com/e/_ok");

  const urlRuim = itemDoAliExpress(produto({ product_detail_url: "https://evil.example/item/1005012807765854.html" }));
  assert.equal(urlRuim.urlProduto, "https://pt.aliexpress.com/item/1005012807765854.html");

  const idDiferente = itemDoAliExpress(produto({ product_id: 123456, product_detail_url: PRODUTO }));
  assert.equal(idDiferente.urlProduto, "https://pt.aliexpress.com/item/123456.html");

  assert.equal(itemDoAliExpress(produto({ product_id: "abc123" })), null, "ID nao numerico e descartado");
  assert.equal(itemDoAliExpress(produto({ promotion_link: "https://evil.s.click.aliexpress.com/e/_ok" })).urlAfiliado, "");
  assert.equal(itemDoAliExpress(produto({ promotion_link: "https://s.click.aliexpress.com/s/abc" })).urlAfiliado, "");
  assert.equal(itemDoAliExpress(produto({ promotion_link: "https://s.click.aliexpress.com/deep_link.htm?aff_short_key=x" })).urlAfiliado, "");
});

test("busca AliExpress usa o gerador proprio quando promotion_link e /s/ e entra na fila do grupo", async () => {
  const jid = "grama@g.us";
  adicionarGrupo(jid, "Grama Alta • Ofertas Pokémon", "principal");
  atualizarGrupo(jid, { palavras_incluir: ["pokemon!"] });
  salvarBuscaDoGrupo(jid, { termos: ["pokemon estatueta"], lojas: ["aliexpress"] });

  respostaAli = [produto()];
  const r = await buscarTermo(jid, "pokemon estatueta");
  assert.equal(r.novas, 1);
  assert.equal(r.erro, undefined);

  const oferta = db.prepare("SELECT * FROM ofertas WHERE hash_dedup = ?").get("aliexpress:1005012807765854");
  assert.ok(oferta);
  assert.equal(oferta.titulo, TITULO_NORMAL);
  assert.equal(oferta.url_original, PRODUTO);
  const esperado =
    "https://s.click.aliexpress.com/deep_link.htm?aff_short_key=_DONO123&dl_target_url=" +
    encodeURIComponent("https://pt.aliexpress.com/item/1005012807765854.html");
  assert.equal(oferta.url_afiliado, esperado);
  assert.ok(!oferta.url_afiliado.includes("s.click.aliexpress.com/s/"));

  const marca = db.prepare("SELECT * FROM marcas WHERE id = 'mrc_principal'").get();
  assert.equal(linkDeLojaOficial(oferta.url_afiliado), true);
  assert.equal(linkComTagDoUsuario(oferta.url_afiliado, marca, { shopeeApiAtiva: false, aliexpressApiAtiva: true, urlOriginal: oferta.url_original }), true);

  const esteira = esteiraDoGrupo(jid);
  assert.ok(esteira.fila.some((i) => i.oferta_id === oferta.id), "resultado normalizado entra na fila");
});

test("conferencia aceita /e/ do AliExpress com API ligada e produto aberto, mas mantem /s/ e terceiro bloqueados", async () => {
  salvarRigor("tudo");
  const inserir = db.prepare(
    `INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, cliques, exemplo, criado_em)
     VALUES (?, 'mrc_principal', ?, 'aliexpress', 49.9, ?, ?, 'https://ae01.alicdn.com/img.jpg', ?, 'nova', 0, 0, ?)`
  );
  const agoraIso = new Date().toISOString();
  inserir.run("ali_e_ok", "Pokemon E ok", PRODUTO, "https://s.click.aliexpress.com/e/_ok", "aliexpress:eok", agoraIso);
  inserir.run("ali_e_terceiro", "Pokemon E terceiro", "https://s.click.aliexpress.com/e/_terceiro", "https://s.click.aliexpress.com/e/_terceiro", "aliexpress:eterceiro", agoraIso);
  inserir.run("ali_s_invalido", "Pokemon S invalido", PRODUTO, "https://s.click.aliexpress.com/s/invalido", "aliexpress:sinvalido", agoraIso);

  const ok = await quebrar("ali_e_ok");
  assert.equal(ok?.problema_link, 0);
  assert.notEqual(ok?.veredito, "lixo");
  assert.ok(!String(ok?.motivos || "").includes("Sem a sua tag"));

  const terceiro = await quebrar("ali_e_terceiro");
  assert.equal(terceiro?.problema_link, 1);
  assert.equal(terceiro?.veredito, "lixo");

  const sInvalido = await quebrar("ali_s_invalido");
  assert.equal(sInvalido?.problema_link, 1);
  assert.equal(sInvalido?.veredito, "lixo");
});
