// Rode com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatarMensagemOferta, parcelasDaMensagem } from "../src/lib/mensagem-oferta.ts";

const base = (extra = {}) => ({
  titulo: "Fone JBL Tune 520BT",
  loja: "amazon",
  preco: 199.9,
  preco_antigo: 299.9,
  desconto_pct: 33,
  cupom: "",
  url_afiliado: "https://www.amazon.com.br/dp/B0TESTE123?tag=loja-20",
  imagem_url: "https://m.media-amazon.com/images/I/foto.jpg",
  texto_original: "",
  ...extra,
});

const MODELOS_COM_PARCELAS = [
  {
    nome: "Preset Completo c/ Parcelas",
    template: `⚡ *{{titulo}}*\n\n💰 {{bloco_preco}}\n💳 {{parcelas}}\n{{bloco_cupom}}\n🏪 {{loja}}\n\n🔗 *Link oficial:* {{link}}\n\n_{{marca}}_`,
  },
  {
    nome: "Parcelas isolada entre linhas em branco",
    template: `🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n\n💳 {{parcelas}}\n\n🏪 {{loja}}\n\n🛒 {{link}}`,
  },
  {
    nome: "Parcelas com texto ao redor na linha",
    template: `*{{titulo}}*\n{{bloco_preco}}\n💳 Em até {{parcelas}} no cartão\n{{link}}`,
  },
  {
    nome: "Parcelas na ultima linha",
    template: `*{{titulo}}*\n💰 {{preco}}\n{{link}}\n\n💳 {{parcelas}}`,
  },
];

test("parcelasDaMensagem: extrai somente quando a oferta informa parcelas", () => {
  assert.equal(parcelasDaMensagem("Fone R$ 199,90 ou 10x de R$ 19,99 sem juros", 199.9), "10x de R$\u00a019,99 sem juros");
  assert.equal(parcelasDaMensagem("Fone R$ 199,90 em até 10x de R$ 19,99", 199.9), "10x de R$\u00a019,99");
  assert.equal(parcelasDaMensagem("TV R$ 2.000,00 em até 10x R$ 200 s/ juros", 2000), "10x de R$\u00a0200,00 sem juros");
  assert.equal(parcelasDaMensagem("Geladeira R$ 3.000,00 em até 12x sem juros", 3000), "12x sem juros");

  // Sem informacao de parcelas (mesmo com preco >= 100 ou >= 1000): nunca inventa
  assert.equal(parcelasDaMensagem("Fone JBL por R$ 199,90", 199.9), "");
  assert.equal(parcelasDaMensagem("Notebook por R$ 2.500,00 no Pix", 2500), "");
  assert.equal(parcelasDaMensagem("", 500), "");

  // Falsos positivos e valores que nao fecham com o preco
  assert.equal(parcelasDaMensagem("Kit 10x pilhas por R$ 150,00", 150), "");
  assert.equal(parcelasDaMensagem("Camera com zoom 10x por R$ 500,00", 500), "");
  assert.equal(parcelasDaMensagem("1x de R$ 200,00 sem juros", 200), "");
  assert.equal(parcelasDaMensagem("Fone R$ 500,00 (10x de R$ 5,00 sem juros)", 500), "");
});

test("D11: sem parcelas na oferta, a linha inteira some sem sobra em todos os modelos", () => {
  const semParcelas = base({ preco: 249.9, texto_original: "Fone JBL Tune 520BT por R$ 249,90 no Pix" });
  for (const { nome, template } of MODELOS_COM_PARCELAS) {
    const msg = formatarMensagemOferta(semParcelas, template, { marca: "Minha Marca" });
    assert.doesNotMatch(msg, /sem juros|10x|💳|Em até|no cartão/i, nome);
    assert.doesNotMatch(msg, /\n{3,}/, `${nome}: nao deve sobrar linha em branco extra`);
    assert.equal(msg, msg.trim(), `${nome}: nao deve sobrar espaco nas pontas`);
  }
});

test("D11: quando a oferta informa parcelas, a linha aparece preenchida em todos os modelos", () => {
  const comParcelas = base({
    preco: 199.9,
    texto_original: "Fone JBL Tune 520BT\nPor R$ 199,90 ou 10x de R$ 19,99 sem juros",
  });
  for (const { nome, template } of MODELOS_COM_PARCELAS) {
    const msg = formatarMensagemOferta(comParcelas, template, { marca: "Minha Marca" });
    assert.match(msg, /10x de R\$\s*19,99 sem juros/, nome);
    assert.doesNotMatch(msg, /\n{3,}/, `${nome}: sem linha em branco extra`);
  }
});
