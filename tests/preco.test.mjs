// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { extrairPrecos } from "../src/lib/preco.ts";

/** [mensagem, preco, precoAntigo] */
const casos = [
  // Cashback com o valor antes da palavra (1.4.2)
  ["Fone R$ 99,90 com R$ 10 de cashback", 99.9, null],
  ["Fone R$ 99,90 + R$ 10,00 em cashback", 99.9, null],
  ["R$ 10 cashback\nFone por R$ 99,90", 99.9, null],
  ["De R$ 199,90 por R$ 99,90 com R$ 10 de cashback", 99.9, 199.9],
  ["Fone R$ 99,90 com cashback de R$ 10", 99.9, null],
  ["Fone R$ 99,90 com cashback", 99.9, null],
  ["Fone 99,90 com R$ 10 de cashback", 0, null],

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

  // 1.4.1: tipo de frete + "por" e o preco, nao o frete
  ["Fone com frete Full por R$ 99,90", 99.9, null],
  ["Fone com frete Prime por R$ 99,90", 99.9, null],
  ["Fone com frete rápido por R$ 99,90", 99.9, null],
  ["Fone com frete FULL por R$ 99,90", 99.9, null],
  ["Fone com frete Full por apenas R$ 99,90", 99.9, null],
  ["Fone com frete Full por: R$ 99,90", 99.9, null],
  ["Fone com frete Full agora R$ 99,90", 99.9, null],
  ["Fone com frete expresso só R$ 99,90", 99.9, null],
  ["Fone com frete Full hoje por R$ 99,90", 99.9, null],
  ["Fone com frete Full por R$ 99,90 (10x de R$ 9,99)", 99.9, null],
  ["Fone com frete Full de R$ 149,90 por R$ 99,90", 99.9, 149.9],
  ["Fone com frete Full de ~R$ 149,90~ por *R$ 99,90*", 99.9, 149.9],
  ["Fone R$ 99,90 frete de R$ 12,00 para todo o Brasil", 99.9, null],
  ["De R$ 149,90 por R$ 99,90 com frete Prime", 99.9, 149.9],
  ["Fone com frete rápido por R$ 99,90 + frete R$ 12,00", 99.9, null],
  ["Fone com frete Prime por R$ 1.299,90", 1299.9, null],

  // 1.4.1: mais de 4 palavras ou ":" entre "frete" e o valor do frete
  ["Fone R$ 99,90 + frete para o Rio de Janeiro R$ 15,00", 99.9, null],
  ["Fone R$ 99,90, frete para SP: a partir de R$ 15,00", 99.9, null],
  ["Fone R$ 99,90 + frete para o interior de São Paulo: R$ 15,00", 99.9, null],
  ["Fone R$ 99,90 + frete para Rio de Janeiro e Minas Gerais R$ 15,00", 99.9, null],
  ["Fone R$ 99,90 + frete p/ RJ - a partir de R$ 15,00", 99.9, null],
  ["Fone R$ 99,90 + frete para SP – R$ 15,00", 99.9, null],
  ["Fone R$ 99,90\nfrete para o Rio de Janeiro R$ 15,00", 99.9, null],
  ["De R$ 199,90 por R$ 99,90 + frete para o Rio de Janeiro R$ 15,00", 99.9, 199.9],
  ["Fone R$ 99,90 ou 10x de R$ 9,99 + frete para SP: a partir de R$ 15,00", 99.9, null],
  ["Fone R$ 1.299,90 + frete para o Rio de Janeiro R$ 15,00", 1299.9, null],
  ["Fone R$ 99,90 + frete para o interior de São Paulo a partir de R$ 15,00", 99.9, null],

  // Frete com verbo continua sendo frete
  ["Fone R$ 99,90 frete sai por apenas R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete fica por R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete custa R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 + frete por apenas R$ 12,00", 99.9, null],

  // Preco sem "R$" continua funcionando junto com frete e cashback
  ["Fone por 99,90 + frete R$ 12,00", 99.9, null],
  ["Fone por 1299 no pix com R$ 50 de cashback", 1299, null],

  // So tem o valor que parecia frete: ele e o preco (melhor que perder a oferta)
  ["Fone com frete para todo o Brasil R$ 99,90", 99.9, null],
  ["Fone com frete Full para todo o Brasil por R$ 99,90", 99.9, null],

  // Sem valor nenhum continua sem preco
  ["Fone com frete Full, corre!", 0, null],
];

for (const [mensagem, preco, precoAntigo] of casos) {
  test(JSON.stringify(mensagem), () => {
    const r = extrairPrecos(mensagem);
    assert.equal(r.preco, preco);
    assert.equal(r.precoAntigo, precoAntigo);
  });
}
