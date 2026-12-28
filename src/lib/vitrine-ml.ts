/**
 * Leitura da vitrine de afiliado do Mercado Livre (/social/<perfil>). Sem dependencias para poder
 * ser testado direto com `npm test` (tests/vitrine-ml.test.mjs).
 */

/** Os tres enderecos de produto do ML: catalogo (/p/MLB1), anuncio (MLB-1-nome) e familia (/up/MLBU1). */
const RE_PRODUTO_ML =
  /^(?:https?:\/\/)?((?:www\.)?mercadolivre\.com\.br\/(?:[^"?#]*\/)?(?:p\/MLB|up\/MLBU)\d+|(?:produto|www)\.mercadolivre\.com\.br\/MLB-\d+[^"?#]*)(?:[?#]|$)/i;

/**
 * Produto que o link divulga: o PRIMEIRO card do bloco "card-featured". Os cards seguintes sao o
 * carrossel de recomendados, que muda a cada acesso: se o primeiro nao tiver link de produto,
 * devolve null (a oferta fica segurada) em vez de mandar o produto errado.
 */
export function produtoDoHtmlDaVitrineML(htmlBruto: string): string | null {
  const html = htmlBruto.replace(/\\u002F/gi, "/").replace(/\\\//g, "/");
  const inicio = html.indexOf('"id":"card-featured"');
  if (inicio < 0) return null;
  const bloco = html.slice(inicio);
  const cards = bloco.search(/"polycards":\[\{/);
  // Lista vazia no destaque: a proxima lista ja e de outro bloco da pagina
  const vazia = bloco.search(/"polycards":\[\]/);
  if (cards < 0 || (vazia >= 0 && vazia < cards)) return null;
  const resto = bloco.slice(cards);
  const segundo = resto.indexOf('"metadata":{', resto.indexOf('"metadata":{') + 1);
  const primeiro = segundo < 0 ? resto.slice(0, 10000) : resto.slice(0, segundo);
  const url = primeiro.match(/"metadata":\{[\s\S]*?"url":"([^"]*)"/)?.[1];
  const m = url?.match(RE_PRODUTO_ML);
  return m ? `https://${m[1]}` : null;
}
