/** O que a pagina da loja mostrou agora. So fala de preco quando leu de verdade. */
export interface LeituraLoja {
  /** lida: achou o preco. acabou: a loja diz que nao tem. sem_acesso: a loja nao deixou ler. */
  estado: "lida" | "acabou" | "sem_acesso";
  preco: number;
  preco_antigo: number;
  /** Por que nao leu, para mostrar na tela. */
  motivo: string;
  /** O que a mesma pagina diz do produto. */
  ficha?: FichaLoja;
}

/** 0 ou "" = a loja nao mostrou. */
export interface FichaLoja {
  estrelas: number;
  avaliacoes: number;
  /** Compras no ultimo mes, o numero redondo que a loja mostra. */
  compras_mes: number;
  vendedor: string;
  categoria: string;
  /** Cupom que so aparece na pagina e a pessoa precisa marcar. */
  cupom: string;
}

export const semAcesso = (motivo: string): LeituraLoja => ({ estado: "sem_acesso", preco: 0, preco_antigo: 0, motivo });
export const acabou = (motivo: string): LeituraLoja => ({ estado: "acabou", preco: 0, preco_antigo: 0, motivo });

export function lida(preco: number, precoAntigo = 0): LeituraLoja {
  if (!(preco > 0)) return semAcesso("A página abriu sem preço");
  return { estado: "lida", preco, preco_antigo: precoAntigo > preco ? precoAntigo : 0, motivo: "" };
}

/** "R$ 1.299,90" -> 1299.9 */
export function numeroBr(texto: string): number {
  const m = (texto || "").match(/\d[\d.]*(?:,\d{1,2})?/);
  return m ? Number(m[0].replace(/\./g, "").replace(",", ".")) || 0 : 0;
}

const semMarcas = (html: string) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|\s+/g, " ").trim();

/** "Mais de 9 mil compras no mês passado" -> 9000 */
const quantos = (t: string) => {
  const m = /(\d[\d.]*(?:,\d+)?)\s*(mil|mi\b|milh)?/i.exec(t);
  return m ? Math.round(numeroBr(m[1]) * (!m[2] ? 1 : /^mil$/i.test(m[2]) ? 1_000 : 1_000_000)) : 0;
};

/** Estrelas, avaliacoes, compras do mes, quem vende, categoria e cupom escondido na pagina da Amazon. */
export function lerFichaAmazon(html: string): FichaLoja {
  const parte = (re: RegExp, tamanho: number) => {
    const i = html.search(re);
    return i < 0 ? "" : semMarcas(html.slice(html.indexOf(">", i) + 1, i + tamanho));
  };
  const estrelas = numeroBr(/id="acrPopover"[^>]*title="([\d,.]+) de 5/.exec(html)?.[1] || "");
  const vendedor = /(?:Enviado \/ Vendido|Vendido por)\s+(.{2,60}?)\s+(?=\1|Enviado \/ Vendido|Devolu|Pagamento)/.exec(parte(/id="merchantInfoFeature_feature_div"/, 6_000))?.[1] || "";
  return {
    estrelas: estrelas <= 5 ? estrelas : 0,
    avaliacoes: Math.round(numeroBr(/id="acrCustomerReviewText"[^>]*>([^<]*)</.exec(html)?.[1] || "")),
    compras_mes: quantos(parte(/id="social-proofing-faceout-title-tk_bought"/, 500).split(/no m[eê]s/i)[0]),
    vendedor,
    categoria: parte(/id="wayfinding-breadcrumbs_feature_div"/, 5_000).split("›").map((t) => t.trim()).filter((t) => t && t.length < 50)[0] || "",
    cupom: /Cupom de\s+(R\$\s*[\d.,]*\d|\d+\s*%)/i.exec(parte(/id="couponText/, 400))?.[1] || "",
  };
}

/** Pagina de produto da Amazon. O preco e o de comprar agora (no Pix, quando a loja mostra os dois). */
export function lerPaginaAmazon(html: string): LeituraLoja {
  if (!/id="(?:productTitle|dp-container)"/.test(html)) {
    return /captcha|automated access|opfcaptcha/i.test(html)
      ? semAcesso("A Amazon pediu verificação")
      : semAcesso("A página não é de um produto");
  }
  const inicio = html.search(/<div[^>]*\bid="availability"/);
  const estoque = inicio < 0 ? "" : semMarcas(html.slice(inicio, inicio + 2_500)).toLowerCase();
  const comprar = Number(html.match(/customerVisiblePrice\]\[amount\]"\s+value="([\d.]+)"/)?.[1]) || 0;
  const principal = html.search(/<div[^>]*\bid="corePriceDisplay_desktop_feature_div"/);
  const bloco = principal >= 0 ? principal : html.search(/<div[^>]*\bid="corePrice_feature_div"/);
  const precos = bloco < 0 ? "" : html.slice(bloco, bloco + 12_000);
  const preco = comprar || numeroBr(precos.match(/priceToPay[\s\S]{0,400}?a-offscreen">([^<]*\d[^<]*)</)?.[1] || "");
  if (/n[aã]o dispon[ií]vel|indispon[ií]vel|sem estoque/.test(estoque.slice(0, 260))) return acabou("Sem estoque na Amazon");
  if (!preco) return acabou("A Amazon não está vendendo esse produto agora");
  const antigo = numeroBr(precos.match(/basisPrice[\s\S]{0,400}?a-offscreen">([^<]+)</)?.[1] || "");
  return { ...lida(preco, antigo), ficha: lerFichaAmazon(html) };
}
