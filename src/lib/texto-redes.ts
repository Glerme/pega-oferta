/**
 * Texto da oferta para cada rede do Buffer. Sem dependencias para poder ser testado
 * direto (tests/texto-redes.test.mjs).
 */

export interface OfertaTexto {
  titulo: string;
  preco: number;
  desconto_pct: number | null;
  cupom: string;
  url_afiliado: string;
  /** Aviso de moedas do AliExpress (avisoMoedas), vazio na maioria das ofertas. */
  aviso?: string;
}

/**
 * Tira a marcacao do WhatsApp (*negrito*, _italico_, ~riscado~) para as outras redes.
 * Os links ficam intactos: "matt_word=x&matt_tool=y" tem "_" e e a tag de afiliado.
 */
export function semMarcacao(texto: string): string {
  return texto
    .split(/(https?:\/\/\S+)/i)
    .map((parte, i) => (i % 2 === 1 ? parte : parte.replace(/([*_~])(\S(?:[^\n]*?\S)?)\1/g, "$2")))
    .join("");
}

function reais(v: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v).replace(/ /g, " ");
}

/** Texto curto para redes com limite apertado. tamanhoLink: quanto o link conta (no X, sempre 23). */
export function textoCurto(oferta: OfertaTexto, limite: number, tamanhoLink: number): string {
  const cupom = oferta.cupom ? ` · cupom ${oferta.cupom}` : "";
  const desconto = oferta.desconto_pct ? ` (-${oferta.desconto_pct}%)` : "";
  const resto = `\n💰 ${reais(oferta.preco)}${desconto}${cupom}${oferta.aviso ? `\n${oferta.aviso}` : ""}\n🛒 `;
  // "🔥 " + titulo + resto + link; emoji conta 2 em algumas redes, entao sobra folga
  const espacoTitulo = limite - tamanhoLink - [...resto].length - 6;
  const titulo =
    [...oferta.titulo].length > espacoTitulo
      ? `${[...oferta.titulo].slice(0, Math.max(10, espacoTitulo - 1)).join("").trim()}…`
      : oferta.titulo;
  return `🔥 ${titulo}${resto}${oferta.url_afiliado}`;
}

export function textoParaRede(rede: string, oferta: OfertaTexto, mensagem: string): string {
  if (rede === "twitter") return textoCurto(oferta, 280, 23);
  if (rede === "bluesky") return textoCurto(oferta, 300, oferta.url_afiliado.length);
  const limite = rede === "threads" || rede === "mastodon" ? 500 : 3000;
  const texto = semMarcacao(mensagem);
  return [...texto].length <= limite ? texto : textoCurto(oferta, limite, oferta.url_afiliado.length);
}
