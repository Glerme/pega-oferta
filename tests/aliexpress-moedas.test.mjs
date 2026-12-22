// Rode com: npm test. ENG-27: aviso quando o preco da oferta do AliExpress depende de moedas no app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { avisoMoedas, formatarMensagemOferta, garantirAvisoMoedas, usoDeMoedas } from "../src/lib/mensagem-oferta.ts";

const base = {
  titulo: "Fone XYZ", loja: "aliexpress", preco: 83, preco_antigo: null, desconto_pct: null, cupom: "",
  url_afiliado: "https://s.click.aliexpress.com/deep_link.htm?aff_short_key=_D", imagem_url: "",
};
const PADRAO = "🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n\n🛒 {{link}}";
const com = (texto_original, extra = {}) => ({ ...base, texto_original, ...extra });

test("mensagem de exemplo com quantidade: aviso logo abaixo do preco, valor intacto", () => {
  const msg = formatarMensagemOferta(com("Fone XYZ\nR$ 83 + 841 moedas no App"), PADRAO);
  assert.equal(
    msg,
    "🔥 *Fone XYZ*\n\n💰 Por *R$\u00a083,00*\n🪙 Preço usando 841 moedas no app do AliExpress\n\n🛒 https://s.click.aliexpress.com/deep_link.htm?aff_short_key=_D"
  );
});

test("sem quantidade e variacoes de texto", () => {
  assert.equal(avisoMoedas(com("R$ 83 com moedas")), "🪙 Preço usando moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("R$ 83 - MOEDAS NO APP")), "🪙 Preço usando moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("R$ 83 + 1.200 Moedas")), "🪙 Preço usando 1.200 moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("R$ 83 + 1 moeda")), "🪙 Preço usando 1 moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("R$ 83 + 300 moedas no app")), "🪙 Preço usando 300 moedas no app do AliExpress");
});

test("so o link de moedas (marca no url_original) avisa sem quantidade", () => {
  const o = com("Fone R$ 83", { url_original: "https://pt.aliexpress.com/item/1005012807765854.html?pega_moedas=1" });
  assert.equal(avisoMoedas(o), "🪙 Preço usando moedas no app do AliExpress");
});

test("falsos positivos: produto que fala de moedas e link de moedas em outra loja", () => {
  for (const t of ["Cofre para moedas R$ 83", "Porta-moedas couro R$ 83", "Moedas colecionáveis R$ 83", "Kit 100 moedas antigas R$ 83", "Carteira porta moedas R$ 83"]) {
    assert.equal(avisoMoedas(com(t)), "", t);
  }
  assert.equal(avisoMoedas({ ...com("R$ 83 + 841 moedas no App"), loja: "shopee" }), "");
  assert.equal(avisoMoedas({ ...com("R$ 83", { url_original: "https://x.com/item/1.html?pega_moedas=1" }), loja: "amazon" }), "");
  assert.equal(usoDeMoedas(com("R$ 83 com moedas\nLink: https://a.aliexpress.com/_x")).usa, true);
});

test("template personalizado sem campo: o aviso entra mesmo assim; com {{aviso_moedas}} usa o campo", () => {
  const o = com("R$ 83 + 841 moedas no App");
  const sem = formatarMensagemOferta(o, "{{titulo}} por {{preco}}\n{{link}}");
  assert.equal(sem.split("\n")[1], "🪙 Preço usando 841 moedas no app do AliExpress");
  const campo = formatarMensagemOferta(o, "{{titulo}}\n{{aviso_moedas}}\n{{preco}}");
  assert.equal(campo.split("\n").filter((l) => l.includes("🪙")).length, 1);
  assert.equal(formatarMensagemOferta(o, "{{titulo}}").split("\n")[1], "🪙 Preço usando 841 moedas no app do AliExpress");
});

test("oferta sem moedas: mensagem identica a de hoje (e {{aviso_moedas}} some)", () => {
  const o = com("Fone XYZ\nR$ 83");
  assert.equal(formatarMensagemOferta(o, PADRAO), "🔥 *Fone XYZ*\n\n💰 Por *R$\u00a083,00*\n\n🛒 https://s.click.aliexpress.com/deep_link.htm?aff_short_key=_D");
  assert.equal(formatarMensagemOferta(o, "{{titulo}}\n{{aviso_moedas}}"), "Fone XYZ");
  const { texto_original: _, ...semCampo } = o;
  assert.equal(formatarMensagemOferta(semCampo, PADRAO), formatarMensagemOferta(o, PADRAO));
});

test("texto editado a mao (envio manual) ganha o aviso uma vez so", () => {
  const o = com("R$ 83 + 841 moedas no App");
  const t = garantirAvisoMoedas("Olha esse fone por R$ 83\nhttps://x", o);
  assert.ok(t.endsWith("🪙 Preço usando 841 moedas no app do AliExpress"));
  assert.equal(garantirAvisoMoedas(t, o), t);
  assert.equal(garantirAvisoMoedas("texto", com("R$ 83")), "texto");
});

test("falsos positivos de 'com moedas' e formas novas de aviso", () => {
  for (const t of ["Kit com moedas colecionáveis R$ 83", "Cofre com moedas R$ 83", "R$ 83 Cofre com moedas antigas", "Cofre com moedas"]) {
    assert.equal(avisoMoedas(com(t)), "", t);
  }
  assert.equal(avisoMoedas(com("R$ 83 com moedas")), "🪙 Preço usando moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("Fone\nR$ 83,00 - com moedas")), "🪙 Preço usando moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("R$ 83 com moedas no app")), "🪙 Preço usando moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("R$ 83 e 841 moedas")), "🪙 Preço usando 841 moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("Fone por R$ 83 + 841 moedas de desconto")), "🪙 Preço usando 841 moedas no app do AliExpress");
  assert.equal(avisoMoedas(com("841 moedas de desconto")), "🪙 Preço usando 841 moedas no app do AliExpress");
});

test("texto editado com 'moedas' no titulo (Porta-moedas) ainda recebe o aviso; o aviso proprio nao duplica", () => {
  const o = com("R$ 83 + 841 moedas no App");
  const t = garantirAvisoMoedas("Porta-moedas couro por R$ 83", o);
  assert.ok(t.endsWith("🪙 Preço usando 841 moedas no app do AliExpress"));
  assert.equal(garantirAvisoMoedas(t, o), t);
  assert.equal(garantirAvisoMoedas("Fone R$ 83\nPreço usando 841 moedas no app", o), "Fone R$ 83\nPreço usando 841 moedas no app");
});
