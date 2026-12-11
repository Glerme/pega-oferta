/**
 * Legenda dos posts de feed do Instagram (modelos do PO no ENG-4). Texto puro, sem marcacao do WhatsApp.
 * O link nunca vai na legenda (nao e clicavel): o CTA manda para a bio.
 * #publi e a primeira hashtag e nao sai (CONAR: post de afiliado e publicidade).
 */
import { formatarMoeda, limparTituloOferta } from "./mensagem-oferta";
import { classificarNichos } from "./nichos";

export type OfertaLegenda = { titulo: string; preco: number; desconto_pct: number | null; cupom: string };

const HASHTAGS_NICHO: Record<string, string[]> = {
  tech: ["#tecnologia", "#eletronicos"],
  celulares: ["#celular", "#smartphone"],
  games: ["#games", "#gamer"],
  casa: ["#casa", "#cozinha"],
  beleza: ["#beleza", "#skincare"],
  moda: ["#moda", "#look"],
  fitness: ["#fitness", "#treino"],
  bebes: ["#maternidade", "#bebe"],
  brinquedos: ["#brinquedos", "#criancas"],
  pet: ["#pet", "#petlovers"],
  mercado: ["#mercado", "#economia"],
  ferramentas: ["#ferramentas", "#reforma"],
  auto: ["#carros", "#automotivo"],
  livros: ["#livros", "#leitura"],
  viagem: ["#viagem", "#viajar"],
};

/** "#Tal, tal\n#outra" vira ["#tal", "#outra"]: so letras, numeros e _ (o Instagram corta o resto). */
export function lerHashtags(texto: string): string[] {
  return [
    ...new Set(
      (texto || "")
        .split(/[\s,;]+/)
        .map((h) => h.replace(/^#+/, "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}_]/gu, ""))
        .filter(Boolean)
        .map((h) => `#${h.slice(0, 40)}`)
    ),
  ];
}

/** #publi primeiro, 3 a 5 do nicho (3 gerais e as do nicho das ofertas) e a lista fixa do dono (Configuracao de ofertas), sem repetir. */
export function hashtagsFeed(titulos: string[], fixas: string): string {
  const doNicho = ["#achados", "#ofertas", "#promocao", ...titulos.flatMap((t) => classificarNichos(t).flatMap((n) => HASHTAGS_NICHO[n] || []))];
  return [...new Set(["#publi", ...doNicho.slice(0, 5), ...lerHashtags(fixas)])].join(" ");
}

/** Titulo curto: sem emoji nem marcacao, cortado no fim da palavra. */
export function tituloCurto(titulo: string, max = 70): string {
  const t = limparTituloOferta(titulo);
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  return `${corte.slice(0, corte.lastIndexOf(" ") > 30 ? corte.lastIndexOf(" ") : max).trim()}…`;
}

const preco = (v: number) => formatarMoeda(v).replace(/\u00a0/g, " ");

/** Post de 1 produto. */
export function legendaPost(o: OfertaLegenda, fixas: string): string {
  const linhaPreco = [`💰 ${preco(o.preco)}${(o.desconto_pct || 0) > 0 ? ` (−${o.desconto_pct}%)` : ""}`, o.cupom ? `🏷️ cupom ${o.cupom}` : ""]
    .filter(Boolean)
    .join(" · ");
  return [`🔥 ${tituloCurto(o.titulo)}`, linhaPreco, "👉 Link na bio · Grupo grátis na bio", "", hashtagsFeed([o.titulo], fixas)].join("\n");
}

/** Carrossel: titulo do lote, uma linha por oferta (cupom so se houver) e o CTA de arrastar. */
export function legendaCarrossel(titulo: string, ofertas: OfertaLegenda[], fixas: string): string {
  const linhas = ofertas.map((o, i) => [`${i + 1}. ${tituloCurto(o.titulo, 60)}`, preco(o.preco), o.cupom ? `cupom ${o.cupom}` : ""].filter(Boolean).join(" · "));
  return [titulo.trim(), "", ...linhas, "", "👉 Arrasta pro lado · links de todos na bio", "", hashtagsFeed(ofertas.map((o) => o.titulo), fixas)].join("\n");
}
