import assert from "node:assert/strict";
import { converterLinkAfiliado, desencurtarUrl } from "../src/lib/afiliado";
import { parsearTextoOferta } from "../src/lib/parser";

const marca = {
  mercadolivre_tag: "minhatag:999",
  template_mensagem: "{titulo} {link}",
} as Parameters<typeof parsearTextoOferta>[1];

const curto = "https://meli.la/2VTpmVK?matt_word=bp20260513110121&matt_tool=67100026";
assert.equal(converterLinkAfiliado(curto, marca).convertido, false);

const fetchReal = globalThis.fetch;
try {
  // (1) preview meli.la 200 com og:url para https://www.mercadolivre.com.br/social/x?matt_word=a&amp;matt_tool=1
  // => desencurtarUrl devolve essa URL com & decodificado
  globalThis.fetch = async (input) => {
    const res = new Response(
      '<html><head><meta property="og:url" content="https://www.mercadolivre.com.br/social/x?matt_word=a&amp;matt_tool=1"></head></html>',
      { status: 200 }
    );
    Object.defineProperty(res, "url", { value: String(input) });
    return res;
  };
  assert.equal(
    await desencurtarUrl("https://meli.la/abc1"),
    "https://www.mercadolivre.com.br/social/x?matt_word=a&matt_tool=1"
  );

  // (2) og:url apontando para https://evil.com => NAO devolve evil.com
  globalThis.fetch = async (input) => {
    const res = new Response(
      '<html><head><meta property="og:url" content="https://evil.com/phish"></head></html>',
      { status: 200 }
    );
    Object.defineProperty(res, "url", { value: String(input) });
    return res;
  };
  const resEvil = await desencurtarUrl("https://meli.la/abc2");
  assert.doesNotMatch(resEvil, /evil\.com/i);
  assert.equal(resEvil, "https://meli.la/abc2");
  assert.equal(converterLinkAfiliado(resEvil, marca).convertido, false);

  // (3) og:url http:// (nao https) => rejeitado
  globalThis.fetch = async (input) => {
    const res = new Response(
      '<html><head><meta property="og:url" content="http://www.mercadolivre.com.br/social/x"></head></html>',
      { status: 200 }
    );
    Object.defineProperty(res, "url", { value: String(input) });
    return res;
  };
  const resHttp = await desencurtarUrl("https://meli.la/abc3");
  assert.equal(resHttp, "https://meli.la/abc3");
  assert.equal(converterLinkAfiliado(resHttp, marca).convertido, false);

  // (4) sem og:url mas com <a href> do ML => usa o href
  globalThis.fetch = async (input) => {
    const res = new Response(
      '<html><body><a href="https://produto.mercadolivre.com.br/MLB-12345678-item?matt_word=x&amp;matt_tool=2">Ir</a></body></html>',
      { status: 200 }
    );
    Object.defineProperty(res, "url", { value: String(input) });
    return res;
  };
  assert.equal(
    await desencurtarUrl("https://meli.la/abc4"),
    "https://produto.mercadolivre.com.br/MLB-12345678-item?matt_word=x&matt_tool=2"
  );

  // (5) URL que nao e encurtador => devolvida sem fetch
  let fetchChamado = false;
  globalThis.fetch = async () => {
    fetchChamado = true;
    throw new Error("fetch nao deveria ser chamado para URL nao encurtadora");
  };
  const urlDireta = "https://www.mercadolivre.com.br/produto/p/MLB12345678";
  assert.equal(await desencurtarUrl(urlDireta), urlDireta);
  assert.equal(fetchChamado, false);

  // (6) converterLinkAfiliado com URL de produto ML normal continua convertido:true com matt_word da marca
  const convNormal = converterLinkAfiliado(
    "https://produto.mercadolivre.com.br/MLB-12345678-item?matt_word=outro&matt_tool=111",
    marca
  );
  assert.equal(convNormal.convertido, true);
  assert.equal(convNormal.loja, "mercadolivre");
  const urlConvNormal = new URL(convNormal.urlAfiliado);
  assert.equal(urlConvNormal.searchParams.get("matt_word"), "minhatag");
  assert.equal(urlConvNormal.searchParams.get("matt_tool"), "999");
} finally {
  globalThis.fetch = fetchReal;
}

const oferta = await parsearTextoOferta(`Oferta R$ 10 ${curto}`, marca);
const url = new URL(oferta.url_afiliado);
assert.match(url.hostname, /(^|\.)mercadolivre\.com\.br$/i);
assert.equal(url.searchParams.get("matt_word"), "minhatag");
assert.doesNotMatch(oferta.url_afiliado, /leoxet|27008954/i);
assert.equal(oferta.convertido, true);

console.log("Self-check meli.la passou.");
