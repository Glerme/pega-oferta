// Rode com: npm test
import assert from "node:assert/strict";
import dnsp from "node:dns/promises";
import { syncBuiltinESMExports } from "node:module";
import { test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";
import { produtoDoHtmlDaVitrineML as ler } from "../src/lib/vitrine-ml.ts";

await registrar();
dnsp.lookup = async () => [{ address: "93.184.216.34", family: 4 }];
syncBuiltinESMExports();

const { ehPaginaDeProduto, expandirLink, extrairHashDedup, listaDeOutroPerfil, produtoDaVitrineML } =
  await import("../src/lib/afiliado.ts");

const card = (url) => `{"unique_id":"x","metadata":{"id":"MLB1","url":"${url}","url_params":"?a=1"},"pictures":{}}`;
const pagina = (...urls) =>
  `<script>{"id":"card-featured","recommendation_data":{"polycards":[${urls.map(card).join(",")}]}}</script>`;
const ANUNCIO = "produto.mercadolivre.com.br/MLB-3965059663-jogo-de-lencol-ponto-palito-_JM";
const CATALOGO = "www.mercadolivre.com.br/jogo-de-lencol-azul/p/MLB59193247";
const FAMILIA = "www.mercadolivre.com.br/jogo-de-lencol-casal/up/MLBU3419246078";

test("Vitrine: vale o produto em destaque, nunca o do carrossel", () => {
  assert.equal(ler(pagina(ANUNCIO, CATALOGO)), `https://${ANUNCIO}`);
  assert.equal(ler(pagina(FAMILIA, CATALOGO, ANUNCIO)), `https://${FAMILIA}`);
  assert.equal(ler(pagina(CATALOGO, ANUNCIO)), `https://${CATALOGO}`);
});

test("Vitrine: aceita barra escapada e tira os parametros", () => {
  assert.equal(
    ler(pagina(`https://${FAMILIA}?matt_tool=1`).replaceAll("/up/", "\\u002Fup\\u002F")),
    `https://${FAMILIA}`
  );
});

test("Vitrine: sem produto no destaque, segura a oferta em vez de chutar", () => {
  assert.equal(ler(pagina("www.mercadolivre.com.br/ofertas", CATALOGO)), null);
  assert.equal(ler(pagina("golpe.com/p/MLB59193247", CATALOGO)), null);
  assert.equal(ler(`{"id":"card-featured","polycards":[]},{"polycards":[${card(CATALOGO)}]}`), null);
  assert.equal(ler(`{"polycards":[${card(CATALOGO)}]}`), null);
});

test("Vitrine: formato /up/MLBU e reconhecido como pagina de produto e gera hash dedup", () => {
  const urlFamilia = `https://${FAMILIA}`;
  assert.equal(ehPaginaDeProduto(urlFamilia), true);
  assert.equal(extrairHashDedup(urlFamilia), "mercadolivre:MLBU3419246078");
});

test("Vitrine: preserva listaDeOutroPerfil sem trocar lista social por produto", async (t) => {
  const listaOutro = "https://www.mercadolivre.com.br/social/outroperfil/lists/abc-123";
  const vitrineOutro = "https://www.mercadolivre.com.br/social/outroperfil?matt_tool=999";
  const meliLista = "https://meli.la/listaOutro";
  const meliVitrine = "https://meli.la/vitrineOutro";

  let abriuLista = false;
  t.mock.method(globalThis, "fetch", async (url) => {
    const u = String(url);
    if (u === meliLista) return new Response(null, { status: 302, headers: { location: listaOutro } });
    if (u === meliVitrine) return new Response(null, { status: 302, headers: { location: vitrineOutro } });
    if (u === listaOutro) {
      abriuLista = true;
      return new Response(pagina(FAMILIA), { status: 200, headers: { "content-type": "text/html" } });
    }
    if (u === vitrineOutro) {
      return new Response(pagina(FAMILIA, CATALOGO), { status: 200, headers: { "content-type": "text/html" } });
    }
    return new Response("<html></html>", { status: 404 });
  });

  // Lista social de outro perfil nunca vira produto e continua marcada por listaDeOutroPerfil
  assert.equal(await produtoDaVitrineML(listaOutro), null);
  const expLista = await expandirLink(meliLista);
  assert.equal(expLista.url, listaOutro);
  assert.equal(abriuLista, false);
  assert.equal(listaDeOutroPerfil(expLista.url, "meuperfil:123456"), true);

  // Vitrine comum (nao lista) extrai o primeiro produto em destaque (/up/MLBU...)
  const expVitrine = await expandirLink(meliVitrine);
  assert.equal(expVitrine.url, `https://${FAMILIA}`);
});
