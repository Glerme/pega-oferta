export type LojaDetectada =
  | "amazon"
  | "mercadolivre"
  | "shopee"
  | "aliexpress"
  | "awin"
  | "outra";

export const NOMES_LOJAS: Record<LojaDetectada, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Awin",
  outra: "Loja",
};

export function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}

export function limparTituloOferta(raw: string): string {
  return (raw || "")
    .replace(/[\uFE0F\u200D]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[*_~`]/g, "")
    .replace(/^[\s•\-–—|\]>]+|[\s•\-–—|\[]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function limparUrlPlaceholder(urlStr: string): string {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    const placeholders = new Set([
      "suatag-20", "sua_tag_ml", "an_seu_id_shopee", "seu_id_shopee",
      "seu_id_aliexpress", "seu_id_awin", "pegaoferta-20",
    ]);
    for (const [k, v] of Array.from(u.searchParams.entries())) {
      if (placeholders.has(v.toLowerCase())) u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    return urlStr;
  }
}

/** Link curto `<app>/ir/<id>` (redireciona pro link de afiliado e conta clique). So com URL publica https. */
export function linkCurtoOferta(oferta: { id?: string; url_afiliado: string }): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
  if (oferta.id && oferta.url_afiliado && base.startsWith("https://")) return `${base}/ir/${oferta.id}`;
  return limparUrlPlaceholder(oferta.url_afiliado);
}

export function formatarMensagemOferta(
  oferta: {
    id?: string;
    titulo: string;
    nome_produto?: string;
    loja: string;
    preco: number;
    preco_antigo: number | null;
    desconto_pct: number | null;
    cupom: string;
    url_afiliado: string;
    imagem_url: string;
  },
  template: string,
  extras?: { marca?: string; vitrine?: string; link?: string }
): string {
  const nomeLoja = NOMES_LOJAS[(oferta.loja as LojaDetectada) || "outra"] || oferta.loja;
  const temAntigo = Boolean(oferta.preco > 0 && oferta.preco_antigo && oferta.preco_antigo > oferta.preco);
  const economiaVal = temAntigo && oferta.preco_antigo ? oferta.preco_antigo - oferta.preco : 0;
  const economiaFmt = economiaVal > 0 ? formatarMoeda(economiaVal) : "";
  const parcelasFmt = oferta.preco >= 100 ? `10x de ${formatarMoeda(oferta.preco / 10)} sem juros` : "";
  let blocoPreco = "";
  if (temAntigo && oferta.preco_antigo) {
    const desc = oferta.desconto_pct ? ` (-${oferta.desconto_pct}%)` : "";
    blocoPreco = `De ~${formatarMoeda(oferta.preco_antigo)}~ por *${formatarMoeda(oferta.preco)}*${desc}`;
  } else if (oferta.preco > 0) {
    blocoPreco = `Por *${formatarMoeda(oferta.preco)}*`;
  }
  const blocoCupom = oferta.cupom ? `🏷️ Cupom: \`${oferta.cupom}\`` : "";
  const tituloLimpo = limparTituloOferta(oferta.titulo) || oferta.titulo;
  const nomeProdutoLimpo = limparTituloOferta(oferta.nome_produto || "") || tituloLimpo;
  const linkLimpo = extras?.link ?? linkCurtoOferta(oferta);
  const mapa: Record<string, string> = {
    "{{titulo}}": tituloLimpo,
    "{{nome_produto}}": nomeProdutoLimpo,
    "{{preco}}": oferta.preco > 0 ? formatarMoeda(oferta.preco) : "",
    "{{preco_antigo}}": temAntigo && oferta.preco_antigo ? formatarMoeda(oferta.preco_antigo) : "",
    "{{desconto}}": oferta.desconto_pct ? `${oferta.desconto_pct}%` : "",
    "{{economia}}": economiaFmt,
    "{{parcelas}}": parcelasFmt,
    "{{cupom}}": oferta.cupom || "",
    "{{loja}}": nomeLoja,
    "{{link}}": linkLimpo,
    "{{bloco_preco}}": blocoPreco,
    "{{bloco_cupom}}": blocoCupom,
    "{{marca}}": extras?.marca || "",
    "{{vitrine}}": extras?.vitrine || "",
  };
  const linhas = template.split(/\r?\n/);
  const saida: string[] = [];
  for (const linha of linhas) {
    const varsNaLinha = linha.match(/\{\{[a-z_]+\}\}/g) || [];
    let substituida = linha;
    for (const [k, v] of Object.entries(mapa)) substituida = substituida.replaceAll(k, v);
    // Remove linhas com variaveis opcionais vazias para nao deixar lixo visual.
    if (varsNaLinha.length > 0 && !varsNaLinha.some((v) => Boolean(mapa[v]))) continue;
    saida.push(substituida.replace(/[ \t]+$/g, ""));
  }
  return saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function extrasMensagemOferta(marca?: { nome: string }) {
  return { marca: marca?.nome };
}
