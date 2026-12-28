// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { notaOferta, descontoDaOferta, SEM_FATOS } from "../src/lib/nota-oferta.ts";
import { classificarNichos } from "../src/lib/nichos.ts";

const base = {
  titulo: "Fone Bluetooth JBL Tune 520BT com Microfone",
  loja: "amazon",
  preco: 99.9,
  preco_antigo: 249.9,
  desconto_pct: 60,
  cupom: "JBL10",
  imagem_url: "https://m.media-amazon.com/foto.jpg",
};

test("oferta confirmada na loja com 60% de desconto, cupom, avaliacao, ganho e procura tira nota alta", () => {
  const r = notaOferta(base, {
    ...SEM_FATOS,
    veredito: "boa",
    comissao: 15,
    ficha: { avaliacoes: 500, estrelas: 4.8, compras_mes: 2000 },
    pedidos: 2,
  });
  assert.ok(r.nota >= 85, `esperava nota alta, veio ${r.nota}`);
  assert.ok(r.ganho > 14);
});

test("desconto pesa no bloco Preco e para de crescer em 60%", () => {
  assert.equal(notaOferta({ ...base, desconto_pct: 90 }).nota, notaOferta(base).nota);
  const sem = notaOferta({ ...base, desconto_pct: 0, preco_antigo: null, cupom: "" });
  assert.equal(sem.partes.find((p) => p.nome === "Preço").pontos, 4);
  assert.ok(sem.nota < notaOferta(base).nota);
});

test("sem desconto informado, usa o preco antigo", () => {
  assert.equal(descontoDaOferta({ preco: 50, preco_antigo: 100, desconto_pct: null }), 50);
  assert.equal(descontoDaOferta({ preco: 50, preco_antigo: 40, desconto_pct: null }), 0);
});

test("oferta marcada como lixo fica limitada ao teto de 15", () => {
  const r = notaOferta(base, { ...SEM_FATOS, veredito: "lixo" });
  assert.ok(r.nota <= 15);
});

test("oferta fraca sem desconto nem fatos fica abaixo de 50", () => {
  const fraca = { titulo: "Kit", loja: "outra", preco: 10, preco_antigo: null, desconto_pct: 0, cupom: "", imagem_url: "" };
  assert.ok(notaOferta(fraca).nota < 50);
});

test("nicho Brinquedos pega brinquedo e continua em Bebes", () => {
  const n = classificarNichos("LEGO City Caminhão de Bombeiros 60374");
  assert.ok(n.includes("brinquedos"));
  assert.ok(classificarNichos("Boneca Barbie Fashionista").includes("brinquedos"));
  assert.ok(classificarNichos("Brinquedo educativo infantil").includes("bebes"));
  assert.ok(!classificarNichos("Controle remoto para ar condicionado").includes("brinquedos"));
  assert.ok(!classificarNichos("Pistola Fixação Finca Pino").includes("brinquedos"));
});
