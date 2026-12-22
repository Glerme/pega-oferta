// Rode com: npm test. ENG-28: lista/vitrine social de OUTRO afiliado do ML nunca sai como link da oferta.
import assert from "node:assert/strict";
import dnsp from "node:dns/promises";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "lista-social-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

// Rede simulada: DNS publico fixo e fetch que responde pela tabela `rede` (nada sai da maquina).
dnsp.lookup = async () => [{ address: "93.184.216.34", family: 4 }];
syncBuiltinESMExports();
const rede = new Map();
globalThis.fetch = async (url) => {
  const destino = rede.get(String(url));
  if (destino === "falha") throw new Error("rede caiu");
  return new Response(destino ?? "<html></html>", { status: 200, headers: { "content-type": "text/html" } });
};
beforeEach(() => rede.clear());

const { converterLinkAfiliado, expandirLink, linkComTagDoUsuario, ehVitrineML } = await import("../src/lib/afiliado.ts");
const { motivoBloqueioLink } = await import("../src/lib/disparador.ts");
const { parsearTextoOferta } = await import("../src/lib/parser.ts");
const { destinoAfiliadoValido } = await import("../src/lib/destino-link.ts");

const marca = { amazon_tag: "", shopee_id: "", mercadolivre_tag: "dono:123456", aliexpress_id: "", awin_id: "", template_mensagem: "" };
const LISTA = "https://www.mercadolivre.com.br/social/linksbrazil/lists/b802d155-3565-4b07-8893-04c9e80ed084?forceInApp=true";
const prod = (n) => `<a href="https://www.mercadolivre.com.br/tenis-corrida/p/MLB${n}">x</a>`;
const opcoes = { shopeeApiAtiva: false };

test("link exato do exemplo: nao recebe a tag do dono e e retido com motivo claro", () => {
  const conv = converterLinkAfiliado(LISTA, marca);
  assert.equal(conv.convertido, false);
  assert.doesNotMatch(conv.urlAfiliado, /matt_word=dono|matt_tool=123456/);
  assert.equal(linkComTagDoUsuario(LISTA, marca, opcoes), false);
  assert.match(motivoBloqueioLink({ url_afiliado: LISTA, url_original: LISTA }, marca), /lista ou vitrine social/);
});

test("lista com varios produtos: nao escolhe um, oferta fica retida", async () => {
  rede.set(LISTA, `<html>${prod(1111111111)}${prod(2222222222)}${prod(3333333333)}</html>`);
  assert.equal((await expandirLink(LISTA)).url, LISTA);
  const o = await parsearTextoOferta(`15% OFF, Limite\nPor R$ 40\n${LISTA}`, marca);
  assert.equal(o.convertido, false);
  assert.match(o.url_afiliado, /\/social\/linksbrazil\/lists\//);
  assert.doesNotMatch(o.url_afiliado, /dono|123456/);
  assert.ok(motivoBloqueioLink({ url_afiliado: o.url_afiliado, url_original: o.url_original }, marca));
});

test("lista com um unico produto: usa o produto com a tag do dono", async () => {
  rede.set(LISTA, `<html>${prod(1111111111)}${prod(1111111111)}</html>`);
  const { url } = await expandirLink(LISTA);
  assert.equal(url, "https://www.mercadolivre.com.br/tenis-corrida/p/MLB1111111111");
  const conv = converterLinkAfiliado(url, marca);
  assert.equal(conv.convertido, true);
  assert.match(conv.urlAfiliado, /p\/MLB1111111111\?matt_word=dono&matt_tool=123456$/);
  assert.equal(motivoBloqueioLink({ url_afiliado: conv.urlAfiliado, url_original: url }, marca), null);
});

test("perfil social do proprio dono continua aceito na conversao", () => {
  const meu = "https://www.mercadolivre.com.br/social/Dono/lists/abc";
  const conv = converterLinkAfiliado(meu, marca);
  assert.equal(conv.convertido, true);
  assert.equal(linkComTagDoUsuario(conv.urlAfiliado, marca, opcoes), true);
});

test("falha de rede: link da lista nao vira link da oferta", async () => {
  rede.set(LISTA, "falha");
  const { url } = await expandirLink(LISTA);
  assert.equal(url, LISTA);
  const o = await parsearTextoOferta(`15% OFF, Limite\nPor R$ 40\n${LISTA}`, marca);
  assert.equal(o.convertido, false);
  assert.match(motivoBloqueioLink({ url_afiliado: o.url_afiliado, url_original: o.url_original }, marca), /outro afiliado/);
});

test("link editado a mao no painel: com a tag do dono colada, ou em outro dominio do ML, continua bloqueado", () => {
  const colado = `${LISTA.split("?")[0]}?matt_word=dono&matt_tool=123456`;
  const cl = "https://www.mercadolibre.cl/social/otro/lists/abc?matt_word=dono&matt_tool=123456";
  for (const url of [colado, cl, "https://www.mercadolivre.com.br//social/otro?matt_word=dono&matt_tool=123456"]) {
    assert.ok(ehVitrineML(url), url);
    assert.match(motivoBloqueioLink({ url_afiliado: url, url_original: url }, marca), /lista ou vitrine social/, url);
  }
});

test("links ja publicados com /social/ continuam redirecionando em /l e /ir", () => {
  assert.equal(destinoAfiliadoValido(LISTA), true);
  assert.equal(destinoAfiliadoValido("https://www.mercadolivre.com.br/social/linksbrazil?matt_word=x&matt_tool=1"), true);
  assert.equal(destinoAfiliadoValido("https://www.mercadolibre.cl/social/x?matt_word=x"), true);
});
