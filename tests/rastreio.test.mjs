// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { etiquetaDoLinkML, linkComRastreio, subIdDoDestino, tagAmazonValida, limparSubId } from "../src/lib/rastreio-link.ts";

test("Amazon: troca a tag da conta pela do canal", () => {
  const u = linkComRastreio("https://www.amazon.com.br/dp/B0ABC12345?tag=conta-20&th=1", { amazon_tag: "conta-ig-20" });
  assert.equal(new URL(u).searchParams.get("tag"), "conta-ig-20");
  assert.equal(new URL(u).searchParams.get("th"), "1");
});

test("Amazon: link curto e tag invalida ficam como estao", () => {
  assert.equal(linkComRastreio("https://amzn.to/3abc", { amazon_tag: "conta-ig-20" }), "https://amzn.to/3abc");
  const longo = "https://www.amazon.com.br/dp/B0ABC12345?tag=conta-20";
  assert.equal(linkComRastreio(longo, { amazon_tag: "qualquer" }), longo);
  assert.equal(tagAmazonValida("meunome-ig-20"), true);
  assert.equal(tagAmazonValida("meunome"), false);
});

test("Mercado Livre: troca matt_word e matt_tool juntos", () => {
  const u = new URL(linkComRastreio("https://produto.mercadolivre.com.br/MLB-123?matt_word=conta&matt_tool=111", { ml_word: "conta", ml_tool: "999" }));
  assert.equal(u.searchParams.get("matt_tool"), "999");
  assert.deepEqual(etiquetaDoLinkML("https://www.mercadolivre.com.br/x?matt_word=eu&matt_tool=4242"), { word: "eu", tool: "4242" });
  assert.equal(etiquetaDoLinkML("https://www.mercadolivre.com.br/x?matt_word=eu"), null);
});

test("Awin: clickref com o sub-ID do canal", () => {
  const u = new URL(linkComRastreio("https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued=x", { subid: "ig-app_korely" }));
  assert.equal(u.searchParams.get("clickref"), "igappkorely");
});

test("Shopee e loja desconhecida nao mudam (Shopee vai pela API)", () => {
  const s = "https://s.shopee.com.br/abc";
  assert.equal(linkComRastreio(s, { subid: "x", amazon_tag: "a-20" }), s);
});

test("sub-ID do destino: prefixo do canal e so letras e numeros", () => {
  assert.equal(subIdDoDestino("buffer:123", "Instagram (story) · appkorely"), "igappkorely");
  assert.equal(subIdDoDestino("120363@g.us", "Promoções do Zé ⚡"), "wapromocoesdoze");
  assert.equal(subIdDoDestino("buffer:9", "X · mongarde_"), "xmongarde");
  assert.equal(limparSubId("açaí-01!"), "acai01");
});

import { ehRobo, lojaDoLink, normalizarUrlPublica, aparelhoDoUa } from "../src/lib/rastreio-link.ts";

test("link proprio: loja do link e Amazon de fora", () => {
  assert.equal(lojaDoLink("https://amzn.to/abc"), "amazon");
  assert.equal(lojaDoLink("https://www.amazon.com.br/dp/X?tag=a-20"), "amazon");
  assert.equal(lojaDoLink("https://s.shopee.com.br/abc"), "shopee");
  assert.equal(lojaDoLink("https://produto.mercadolivre.com.br/MLB-1"), "mercadolivre");
  assert.equal(lojaDoLink("https://s.click.aliexpress.com/e/_x"), "aliexpress");
  assert.equal(lojaDoLink("nada"), null);
});

test("link proprio: robo de previa nao conta clique", () => {
  assert.equal(ehRobo("WhatsApp/2.23.20.0 A"), true);
  assert.equal(ehRobo("facebookexternalhit/1.1"), true);
  assert.equal(ehRobo("TelegramBot (like TwitterBot)"), true);
  assert.equal(ehRobo(""), true);
  assert.equal(ehRobo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Instagram 300.0"), false);
  assert.equal(aparelhoDoUa("Mozilla/5.0 (Linux; Android 14) Mobile"), "celular");
});

test("link proprio: endereco publico", () => {
  assert.equal(normalizarUrlPublica("oferta.meusite.com/"), "https://oferta.meusite.com");
  assert.equal(normalizarUrlPublica("http://localhost:3000"), "");
  assert.equal(normalizarUrlPublica("ftp://x.com"), "");
});
