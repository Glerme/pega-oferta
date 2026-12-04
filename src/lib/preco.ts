/**
 * Leitura do preco escrito na mensagem da oferta. Sem dependencias para poder ser testado
 * direto com `npm test` (tests/preco.test.mjs).
 */

export function parseNumeroBR(str: string): number {
  const limpo = str.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Frete: leva o valor que vem depois de "frete" na MESMA linha, com ate 4 palavras no meio
 * ("frete R$ 15", "frete: R$ 15", "frete a partir de R$ 12", "(frete para SP R$ 15)").
 * Nao leva quando o frete e gratis/incluso ("frete gratis por R$ 99" e o preco), quando tem
 * pontuacao no meio ("Frete rapido, por R$ 99" e o preco) nem o valor da linha de baixo.
 */
const FRETE =
  "frete(?:[ \\t]*[:=-])?(?:[ \\t]+(?!(?:gr[aá]tis|gratuito|free|incluso|inclu[ií]do)(?![A-Za-zÀ-ÿ0-9]))[A-Za-zÀ-ÿ0-9/]+){0,4}[ \\t]*[:=-]?[ \\t]*";

/** Valores que nao sao o preco do produto: parcela, frete, minimo de compra, cashback. */
const VALOR_QUE_NAO_E_PRECO = new RegExp(
  `(?:\\d{1,2}\\s*x\\s*(?:de\\s*)?|parcelas?\\s+de\\s*|${FRETE}|acima\\s+de\\s*|compras?\\s+(?:a\\s+partir\\s+)?de\\s*|m[ií]nimo\\s+(?:de\\s*)?|cashback\\s+(?:de\\s*)?|economi[az]e?\\s+(?:de\\s*)?)R\\$\\s*[\\d.,]+`,
  "gi"
);

const RE_VALOR = /R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/i;

export function extrairPrecos(texto: string): {
  preco: number;
  precoAntigo: number | null;
  descontoPct: number | null;
} {
  const limpo = texto.replace(VALOR_QUE_NAO_E_PRECO, " ");
  const comDesconto = (preco: number, antigo: number | null) => ({
    preco,
    precoAntigo: antigo && antigo > preco ? antigo : null,
    descontoPct: antigo && antigo > preco ? Math.round(((antigo - preco) / antigo) * 100) : null,
  });

  // "De R$ X por R$ Y" escrito na mensagem vale mais que qualquer chute
  const dePor = limpo.match(
    new RegExp(`\\bde\\s*:?\\s*~?${RE_VALOR.source}~?[\\s\\S]{0,40}?\\bpor\\s*:?\\s*\\*?${RE_VALOR.source}`, "i")
  );
  if (dePor) {
    const antigo = parseNumeroBR(dePor[1]);
    const preco = parseNumeroBR(dePor[2]);
    if (preco > 0) return comDesconto(preco, antigo);
  }

  const encontrados: number[] = [];
  for (const m of limpo.matchAll(new RegExp(RE_VALOR.source, "gi"))) {
    const val = parseNumeroBR(m[1]);
    if (val > 0) encontrados.push(val);
  }

  // Preco sem "R$": "por 99,90", "por 1299 no pix". Inteiro sem separador so conta com forma de pagamento.
  const semUrls = limpo.replace(/https?:\/\/[^\s<>()]+/gi, " ");
  const regexSemSimbolo = /\b(?:por\s+(?:apenas\s+)?|de\s+(?=[\d.]+(?:,\d{1,2})?\s+por\b))((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?)(?!\d|[.,]\d|%)/gi;
  for (const m of semUrls.matchAll(regexSemSimbolo)) {
    const sufixo = semUrls.slice((m.index ?? 0) + m[0].length);
    const inteiroSimples = !m[1].includes(",") && !m[1].includes(".");
    const formaPagamento = /^\s*(?:no\s+pix\b|[àa]\s+vista\b|no\s+boleto\b|no\s+cart(?:ã|a)o\b|em\s+at(?:é|e)\b|reais\b)/i.test(sufixo);
    if (inteiroSimples && !formaPagamento) continue;
    if (/^\s*(?:x\b|unidades?\b|meses?\b|kg\b|g\b|%|BTU\b)/i.test(sufixo)) continue;
    const val = parseNumeroBR(m[1]);
    if (val > 0 && !encontrados.includes(val)) encontrados.push(val);
  }
  if (encontrados.length === 0) return { preco: 0, precoAntigo: null, descontoPct: null };
  if (encontrados.length === 1) return comDesconto(encontrados[0], null);

  // Varios valores sem "de/por": o menor e o atual e o maior o antigo, mas so se for um desconto
  // plausivel (ate 90%). Diferenca maior que isso e outra coisa (ex.: valor de outro produto).
  const sorted = [...encontrados].sort((a, b) => a - b);
  const preco = sorted[0];
  const antigo = sorted[sorted.length - 1];
  return comDesconto(preco, antigo > preco && preco >= antigo * 0.1 ? antigo : null);
}
