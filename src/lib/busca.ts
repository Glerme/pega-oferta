/** "air fryer até 300" vira as palavras e o teto de preco. */
export function lerBusca(texto: string): { palavras: string[]; teto: number } {
  const t = texto.toLowerCase().trim();
  const m = t.match(/\s*(?:at[eé]|abaixo de|menos de|por menos de|no m[aá]ximo)\s*(?:r\$\s*)?(\d[\d.]*(?:,\d{1,2})?)(?:\s*reais)?\s*$/);
  const palavras = (m ? t.slice(0, m.index) : t)
    .split(/\s+/)
    .filter((p) => p.length > 1 && !["de", "um", "uma", "para", "com", "quero"].includes(p))
    .slice(0, 6);
  return { palavras, teto: m ? Number(m[1].replace(/\./g, "").replace(",", ".")) || 0 : 0 };
}

export const semEnfeite = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const comecosDe = (pedido: string) => lerBusca(pedido).palavras.map((p) => ` ${semEnfeite(p)}`.replace(/(\w{3})s$/, "$1")).filter((p) => p.length > 2);
const palavrasDe = (nome: string) => new Set(semEnfeite(nome).split(" ").filter((p) => p.length > 1));

function guardar<T>(mapa: Map<string, T[]>, chave: string, item: T) {
  const lista = mapa.get(chave);
  if (lista) lista.push(item);
  else mapa.set(chave, [item]);
}

/**
 * Quais pedidos o titulo atende: ele tem tudo que a pessoa pediu, sem ligar para acento e plural, e "fone" nao vale para
 * "telefone". Os pedidos ficam separados pelo comeco da primeira palavra: com milhares deles, cada titulo so olha os poucos que podem servir.
 */
export function abrirPedidos<T extends { quer: string }>(pedidos: T[]): (titulo: string) => T[] {
  const porComeco = new Map<string, Array<{ p: T; comecos: string[] }>>();
  for (const p of pedidos) {
    const comecos = comecosDe(p.quer);
    if (comecos.length) guardar(porComeco, comecos[0].slice(1, 3), { p, comecos });
  }
  return (titulo) => {
    const t = ` ${semEnfeite(titulo)}`;
    const chaves = new Set(t.split(" ").map((w) => w.slice(0, 2)));
    return [...chaves].flatMap((c) => porComeco.get(c) ?? []).filter((x) => x.comecos.every((c) => t.includes(c))).map((x) => x.p);
  };
}
export const tituloAtende = (titulo: string, pedido: string) => abrirPedidos([{ quer: pedido }])(titulo).length > 0;

/** Acha, numa lista de nomes, os que sao do mesmo produto do titulo, mesmo escritos por lojas diferentes. */
export function abrirNomes(nomes: string[]): (titulo: string) => string[] {
  const porPalavra = new Map<string, number[]>();
  const tamanho = nomes.map((nome, i) => {
    const palavras = palavrasDe(nome);
    for (const p of palavras) guardar(porPalavra, p, i);
    return palavras.size;
  });
  return (titulo) => {
    const palavras = palavrasDe(titulo);
    const iguais = new Map<number, number>();
    for (const p of palavras) for (const i of porPalavra.get(p) ?? []) iguais.set(i, (iguais.get(i) || 0) + 1);
    return [...iguais].flatMap(([i, n]) => {
      const menor = Math.min(tamanho[i], palavras.size);
      return menor >= 3 && n / menor >= 0.75 ? [nomes[i]] : [];
    });
  };
}
export const mesmoNome = (a: string, b: string) => abrirNomes([a])(b).length > 0;

/** O que a pessoa quer ser avisada. null = a mensagem nao e pedido de aviso. */
export function extrairDesejo(bruto: string): { produto: string; precoMax: number } | null {
  const texto = bruto.trim();
  if (!texto || texto.length > 160 || /https?:\/\//i.test(texto)) return null;
  const m = texto.match(/(?:quero|procurando|procuro|me\s*avisa|avisa\s*quando|alerta\s*de|buscando)\s+(?:um|uma|de)?\s*([^.,!?\n]{3,60}?)(?:\s+(?:at[eé]|abaixo\s+de|menos\s+de|por\s+at[eé]|<=?)\s*(?:R\$\s*)?([\d.,]+)(?:\s*reais)?)?[.!?\s]*$/i);
  if (m) {
    const produto = (m[1] || "").replace(/\s+(?:baixar|cair|ficar|chegar).*$/i, "").trim();
    const teto = Number((m[2] || "").replace(/\./g, "").replace(",", ".")) || 0;
    // "Quero entrar no grupo" e "quero saber o preco" nao sao produto
    return produto.length < 3 || /^(?:entrar|participar|sair|saber|ver|falar|mais|ajuda|o link|link)\b|\bgrupos?\b/i.test(produto) ? null : { produto, precoMax: teto };
  }
  // So o produto e o preco: "airfryer até 300"
  const { palavras, teto } = lerBusca(texto.replace(/[.!?\s]+$/, ""));
  return teto >= 10 && palavras.length > 0 && palavras.length <= 5 && palavras.some((p) => /\p{L}{3}/u.test(p)) && !/^(?:hoje|amanha|amanhã|dia|estou|vou|fico|aberto)\b/i.test(texto) ? { produto: palavras.join(" "), precoMax: teto } : null;
}
/** Quem nao quer mais aviso. */
export const pediuParaParar = (texto: string) => /^\s*(?:parar?|pare|sair|cancelar?|n[aã]o quero mais(?: avisos?)?)[\s.!]*$/i.test(texto);

/** Para cada pessoa, as ofertas que servem, da mais barata para a mais cara. */
export function ofertasDosPedidos<O extends { titulo: string; preco: number }>(contatos: Array<{ id: string; desejo_produto: string; desejo_preco_max: number }>, ofertas: O[]): Map<string, O[]> {
  const quem = abrirPedidos(contatos.filter((c) => c.desejo_produto.trim()).map((c) => ({ quer: c.desejo_produto, c })));
  const por = new Map<string, O[]>();
  for (const o of ofertas)
    for (const { c } of quem(o.titulo)) if (c.desejo_preco_max <= 0 || (o.preco > 0 && o.preco <= c.desejo_preco_max)) por.set(c.id, [...(por.get(c.id) ?? []), o]);
  for (const lista of por.values()) lista.sort((a, b) => a.preco - b.preco);
  return por;
}
