// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { semMarcacao, textoCurto, textoParaRede } from "../src/lib/texto-redes.ts";

const LINK_ML = "https://www.mercadolivre.com.br/p/MLB123?matt_word=minha_tag&matt_tool=987654";

test("tira a marcacao do WhatsApp mas nao mexe no link", () => {
  assert.equal(semMarcacao(`🔥 *Fone XYZ* _novo_ ~R$ 199~\n🛒 ${LINK_ML}`), `🔥 Fone XYZ novo R$ 199\n🛒 ${LINK_ML}`);
});

test("link com _ e * continua igual", () => {
  const link = "https://s.shopee.com.br/x_y_z?a=*b*";
  assert.equal(semMarcacao(`_oi_ ${link} *fim*`), `oi ${link} fim`);
});

const longa = {
  titulo: "Kit Lavagem Automotiva Completa V-floc Intense Hidracouro Higicouro Sintra Tok Final Vonixx Acessórios Yamase ".repeat(3),
  preco: 132.92,
  desconto_pct: 17,
  cupom: "LAVA10",
  url_afiliado: LINK_ML,
};

test("X: cabe em 280 contando o link como 23", () => {
  const t = textoParaRede("twitter", longa, "");
  const semLink = [...t.replace(LINK_ML, "")].length;
  assert.ok(semLink + 23 <= 280, `ficou com ${semLink + 23}`);
  assert.ok(t.endsWith(LINK_ML), "o link inteiro fica no fim");
  assert.match(t, /R\$ 132,92 \(-17%\) · cupom LAVA10/);
  assert.match(t, /…/);
});

test("Bluesky: cabe em 300 contando o link inteiro", () => {
  const t = textoParaRede("bluesky", longa, "");
  assert.ok([...t].length <= 300, `ficou com ${[...t].length}`);
  assert.ok(t.endsWith(LINK_ML));
});

test("titulo curto nao e cortado", () => {
  const t = textoCurto({ ...longa, titulo: "Fone XYZ" }, 280, 23);
  assert.equal(t, `🔥 Fone XYZ\n💰 R$ 132,92 (-17%) · cupom LAVA10\n🛒 ${LINK_ML}`);
});

test("Threads usa a mensagem do grupo, sem marcacao", () => {
  assert.equal(textoParaRede("threads", longa, `*Fone*\n${LINK_ML}`), `Fone\n${LINK_ML}`);
});

const AVISO = "🪙 Preço usando 841 moedas no app do AliExpress";

test("aviso de moedas entra no texto curto das redes, cabe no limite e o link fica inteiro", () => {
  const l = { ...longa, aviso: AVISO };
  const x = textoParaRede("twitter", l, "");
  assert.ok(x.includes(`\n${AVISO}\n🛒 ${LINK_ML}`), x);
  assert.ok([...x.replace(LINK_ML, "")].length + 23 <= 280);
  const b = textoParaRede("bluesky", l, "");
  assert.ok(b.includes(AVISO) && b.endsWith(LINK_ML) && [...b].length <= 300);
  const muito = textoParaRede("threads", l, "x".repeat(600));
  assert.ok(muito.includes(AVISO) && muito.endsWith(LINK_ML) && [...muito].length <= 500);
});

test("sem aviso o texto curto e identico ao de hoje", () => {
  assert.equal(textoCurto({ ...longa, titulo: "Fone XYZ" }, 280, 23), `🔥 Fone XYZ\n💰 R$ 132,92 (-17%) · cupom LAVA10\n🛒 ${LINK_ML}`);
  assert.equal(textoCurto({ ...longa, titulo: "Fone XYZ", aviso: "" }, 280, 23), textoCurto({ ...longa, titulo: "Fone XYZ" }, 280, 23));
});
