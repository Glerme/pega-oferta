// Rode com: npm test. ENG-27: link de afiliado do AliExpress tem que abrir o produto, nao a campanha de moedas.
import assert from "node:assert/strict";
import dnsp from "node:dns/promises";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "ali-link-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

// Rede simulada: DNS publico fixo e fetch que responde pela tabela `rede` (nada sai da maquina).
dnsp.lookup = async () => [{ address: "93.184.216.34", family: 4 }];
syncBuiltinESMExports();
const rede = new Map();
const pedidos = [];
globalThis.fetch = async (url) => {
  pedidos.push(String(url));
  const destino = rede.get(String(url));
  if (destino === "falha") throw new Error("rede caiu");
  if (typeof destino === "string") return new Response(null, { status: 302, headers: { location: destino } });
  return new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } });
};
beforeEach(() => {
  rede.clear();
  pedidos.length = 0;
});

const { converterLinkAfiliado, desencurtarUrl } = await import("../src/lib/afiliado.ts");
const { urlDaLojaNaMensagem } = await import("../src/lib/parser.ts");
const { MARCA_MOEDAS, formatarMensagemOferta } = await import("../src/lib/mensagem-oferta.ts");

const marca = { amazon_tag: "", shopee_id: "", mercadolivre_tag: "", aliexpress_id: "_DONO123", awin_id: "" };
const PRODUTO = "https://pt.aliexpress.com/item/1005012807765854.html";
const DEEP = `https://s.click.aliexpress.com/deep_link.htm?aff_short_key=_DONO123&dl_target_url=${encodeURIComponent(PRODUTO)}`;
const APP = "https://a.aliexpress.com/_c3DqSPbk";
const PC = "https://a.aliexpress.com/_c3QCVyVG";
const MOEDAS =
  "https://m.aliexpress.com/p/coin-index/index.html?utm=aceleraafiliado&productIds=1005012807765854&aff_fsk=_c3DqSPbk&sk=_c3DqSPbk";
const ITEM_TERCEIRO = "https://www.aliexpress.com/item/1005012807765854.html?aff_fsk=_c3QCVyVG&sk=_c3QCVyVG";

async function ponta(url) {
  return converterLinkAfiliado(await desencurtarUrl(url), marca);
}
function semTerceiro(link) {
  assert.ok(!/_c3DqSPbk|_c3QCVyVG/.test(link), `sobrou chave de terceiro: ${link}`);
  assert.equal((link.match(/aff_short_key/g) || []).length, 1, "link aninhado");
}

test("caso ENG-27: link curto que cai na pagina de moedas vira deep link do produto, sem a chave de terceiro", async () => {
  rede.set(APP, MOEDAS);
  const c = await ponta(APP);
  assert.equal(c.convertido, true);
  assert.equal(c.urlAfiliado, DEEP);
  semTerceiro(c.urlAfiliado);
});

test("link direto de produto: nenhuma requisicao e a chave de terceiro sai", async () => {
  const c = await ponta(ITEM_TERCEIRO);
  assert.equal(c.urlAfiliado, DEEP);
  assert.deepEqual(pedidos, []);
});

test("link curto que resolve em /item/", async () => {
  rede.set(PC, ITEM_TERCEIRO);
  const c = await ponta(PC);
  assert.equal(c.urlAfiliado, DEEP);
  semTerceiro(c.urlAfiliado);
});

test("falha de rede: nao inventa produto, fica sem converter e sem link aninhado", async () => {
  rede.set(APP, "falha");
  const c = await ponta(APP);
  assert.equal(c.convertido, false);
  assert.ok(!c.urlAfiliado.includes("dl_target_url"));
});

test("pagina de moedas com varios productIds ou nenhum: nao escolhe produto", async () => {
  for (const q of ["productIds=1005012807765854,1005000000000001", "utm=x"]) {
    const c = converterLinkAfiliado(`https://m.aliexpress.com/p/coin-index/index.html?${q}&aff_fsk=_c3DqSPbk`, marca);
    assert.equal(c.convertido, false);
    assert.ok(!c.urlAfiliado.includes("dl_target_url"));
  }
});

test("host nao permitido: nao segue redirecionamento do AliExpress para fora dele", async () => {
  rede.set(APP, "https://evil.example.com/x");
  rede.set("https://evil.example.com/x", PRODUTO);
  assert.equal(await desencurtarUrl(APP), APP);
  assert.deepEqual(pedidos, [APP]);
  assert.equal((await ponta(APP)).convertido, false);
});

test("host privado: o fetch seguro continua bloqueando", async () => {
  rede.set(APP, "http://127.0.0.1/admin");
  assert.equal(await desencurtarUrl(APP), APP);
  assert.deepEqual(pedidos, [APP]);
});

for (const [nome, links] of [["APP primeiro", [APP, PC]], ["PC primeiro", [PC, APP]]]) {
  test(`mensagem com Link APP e Link PC (${nome}): usa o produto, nenhum link de terceiro sobra`, async () => {
    rede.set(APP, MOEDAS);
    rede.set(PC, ITEM_TERCEIRO);
    const [a, b] = links;
    const texto = `Fone XYZ\nR$ 83 + 841 moedas no App\nLink ${a === APP ? "APP" : "PC"}: ${a}\nLink ${b === APP ? "APP" : "PC"}: ${b}`;
    const r = await urlDaLojaNaMensagem(texto);
    assert.equal(r.encontrada, PC);
    assert.equal(r.expandida, ITEM_TERCEIRO);
    const c = converterLinkAfiliado(r.expandida, marca);
    assert.equal(c.urlAfiliado, DEEP);
    semTerceiro(c.urlAfiliado);
  });
}

test("mensagem so com o link de moedas: monta o produto a partir de productIds", async () => {
  rede.set(APP, MOEDAS);
  const r = await urlDaLojaNaMensagem(`Fone XYZ R$ 83\nLink APP: ${APP}`);
  assert.equal(r.expandida, `${PRODUTO}?${MARCA_MOEDAS}`);
  assert.equal(converterLinkAfiliado(r.expandida, marca).urlAfiliado, DEEP);
  // so o link de moedas: o aviso sai mesmo sem "moedas" no texto
  const o = { titulo: "Fone XYZ", loja: "aliexpress", preco: 83, preco_antigo: null, desconto_pct: null, cupom: "", url_afiliado: DEEP, imagem_url: "", url_original: r.expandida, texto_original: `Fone XYZ R$ 83\nLink APP: ${APP}` };
  assert.match(formatarMensagemOferta(o, "Por {{preco}}\n{{link}}"), /\n🪙 Preço usando moedas no app do AliExpress\n/);
});

test("links para produtos diferentes: vale o /item/ e o link de moedas e descartado", async () => {
  rede.set(APP, MOEDAS.replace("1005012807765854", "1005099999999999"));
  rede.set(PC, ITEM_TERCEIRO);
  const r = await urlDaLojaNaMensagem(`Link APP: ${APP}\nLink PC: ${PC}`);
  assert.equal(r.expandida, ITEM_TERCEIRO);
});
