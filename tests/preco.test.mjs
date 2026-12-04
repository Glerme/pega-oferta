// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { extrairPrecos } from "../src/lib/preco.ts";

/** [mensagem, preco, precoAntigo] */
const casos = [
  // v1.2.3: parcela nao e preco
  ["R$ 199,90 ou 10x de R$ 19,99", 199.9, null],
  ["De R$ 299,90 por R$ 199,90", 199.9, 299.9],

  // v1.2.4: "frete gratis" nao leva o preco junto
  ["Frete grátis por R$ 99,90", 99.9, null],
  ["Frete grátis! Apenas R$ 49,90", 49.9, null],
  ["De R$ 199,90 com frete grátis por R$ 99,90", 99.9, 199.9],
  ["Fone R$ 99,90 frete grátis", 99.9, null],

  // Valor colado no frete continua sendo frete
  ["Fone R$ 99,90 + frete R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete: R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete de R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete - R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete fixo R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete sai por R$ 12,00", 99.9, null],

  // Relato do Robson (1.2.4): palavras entre "frete" e o valor
  ["Fone R$ 99,90 + frete a partir de R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 (frete para SP R$ 15,00)", 99.9, null],
  ["Fone R$ 99,90 + frete por R$ 12,00", 99.9, null],

  // Relato do Robson (1.2.4): preco na linha de baixo
  ["Fone com frete\nR$ 99,90", 99.9, null],
  ["Fone com frete grátis\nR$ 99,90", 99.9, null],

  // Pontuacao ou frete incluso no meio: o valor e o preco
  ["Frete rápido, por apenas R$ 99,90", 99.9, null],
  ["Fone com frete incluso R$ 99,90", 99.9, null],
  ["Frete grátis | Fone R$ 79,90", 79.9, null],

  // Minimo de compra do frete gratis nao e preco
  ["Fone R$ 59,90 (frete grátis acima de R$ 79)", 59.9, null],
];

for (const [mensagem, preco, precoAntigo] of casos) {
  test(JSON.stringify(mensagem), () => {
    const r = extrairPrecos(mensagem);
    assert.equal(r.preco, preco);
    assert.equal(r.precoAntigo, precoAntigo);
  });
}
