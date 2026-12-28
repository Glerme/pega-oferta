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

/**
 * Marca no url_original que o link recebido era o de moedas (coin-index, "Link APP"): a pagina de moedas
 * some quando o link vira o produto, e o aviso precisa continuar derivavel do que ja esta gravado.
 */
export const MARCA_MOEDAS = "pega_moedas=1";

const QTD = "(\\d{1,3}(?:\\.\\d{3})+|\\d+)";
// "moedas" so conta como desconto quando vem de "+ N moedas", "moedas no app", "com moedas"...
// "porta-moedas", "cofre para moedas" e "moedas colecionaveis" nao casam.
const MOEDAS_MAIS = new RegExp(`\\+\\s*${QTD}\\s+moedas?(?![\\p{L}-])`, "iu");
const MOEDAS_APP = new RegExp(`(?<![\\p{L}-])(?:${QTD}\\s+)?moedas?\\s+(?:no|do|pelo|via|em)\\s+app\\b`, "iu");
// "usar/usando/resgate moedas" e "R$ 83 com moedas": nao pode vir palavra depois (menos "no app"/"de desconto"),
// senao "Kit com moedas colecionaveis" e "Cofre com moedas" virariam aviso.
const FIM_MOEDAS = "(?![\\p{L}-])(?![ \\t]+(?!no\\s+app|do\\s+app|de\\s+desconto|do\\s+ali)\\p{L})";
const MOEDAS_COM = new RegExp(
  `(?:(?<![\\p{L}-])(?:usando|use|usar|resgate|resgatando)|R\\$\\s*[\\d.,]+\\s*(?:[-–|•+,.:]\\s*|e\\s+|no\\s+pix\\s+)?com)\\s+(?:as\\s+|suas\\s+)?moedas?${FIM_MOEDAS}`,
  "iu"
);
const MOEDAS_E = new RegExp(`R\\$\\s*[\\d.,]+\\s+e\\s+${QTD}\\s+moedas?(?![\\p{L}-])`, "iu");
const MOEDAS_DESC = new RegExp(`${QTD}\\s+moedas?\\s+de\\s+desconto`, "iu");

/** O preco da oferta do AliExpress depende de moedas no app? `qtd` so quando o texto diz quantas. */
export function usoDeMoedas(oferta: {
  loja: string;
  texto_original?: string | null;
  url_original?: string | null;
}): { usa: boolean; qtd: string } {
  if (oferta.loja !== "aliexpress") return { usa: false, qtd: "" };
  const texto = (oferta.texto_original || "").replace(/https?:\/\/\S+/g, " ");
  const m = texto.match(MOEDAS_MAIS) || texto.match(MOEDAS_APP) || texto.match(MOEDAS_E) || texto.match(MOEDAS_DESC);
  if (m) return { usa: true, qtd: m[1] || "" };
  if (MOEDAS_COM.test(texto) || (oferta.url_original || "").includes(MARCA_MOEDAS)) return { usa: true, qtd: "" };
  return { usa: false, qtd: "" };
}

export function avisoMoedas(oferta: Parameters<typeof usoDeMoedas>[0]): string {
  const { usa, qtd } = usoDeMoedas(oferta);
  return usa ? `🪙 Preço usando ${qtd ? `${qtd} ${qtd === "1" ? "moeda" : "moedas"}` : "moedas"} no app do AliExpress` : "";
}

/** Texto ja pronto (editado a mao): se a oferta usa moedas e o texto nao avisa, poe o aviso antes do link/no fim. */
export function garantirAvisoMoedas(texto: string, oferta: Parameters<typeof usoDeMoedas>[0]): string {
  const aviso = avisoMoedas(oferta);
  // so conta como "ja avisou" o proprio aviso de uso de moedas; "Porta-moedas" no titulo nao
  if (!aviso || /🪙|usando\s+(?:[\d.]+\s+)?moedas|moedas\s+no\s+app/i.test(texto)) return texto;
  return `${texto.trimEnd()}\n${aviso}`;
}

/** Parcelamento informado no texto da oferta. Nunca inventa parcelas quando a oferta nao informa. */
export function parcelasDaMensagem(texto: string, preco: number): string {
  const limpo = (texto || "").replace(/https?:\/\/\S+/gi, " ");
  // Formato com valor da parcela: "10x de R$ 19,99 sem juros", "12x R$ 100 s/ juros", "6x de R$ 25,00"
  for (const m of limpo.matchAll(
    /\b(\d{1,2})\s*x\s*(?:de\s*)?R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)(\s*(?:sem|s\/)\s*juros)?\b/gi
  )) {
    const qtd = Number(m[1]);
    const valor = Number(m[2].replace(/\./g, "").replace(",", "."));
    if (qtd < 2 || qtd > 36 || !Number.isFinite(valor) || valor <= 0) continue;
    const total = qtd * valor;
    if (preco > 0 && total >= preco * 0.97 && total <= preco * 1.35) {
      return `${qtd}x de ${formatarMoeda(valor)}${m[3] ? " sem juros" : ""}`;
    }
  }
  // Formato sem valor da parcela, mas informando expressamente sem juros: "em ate 10x sem juros", "12x s/ juros"
  const semValor = limpo.match(/\b(\d{1,2})\s*x\s*(?:sem|s\/)\s*juros\b/i);
  if (semValor) {
    const qtd = Number(semValor[1]);
    if (qtd >= 2 && qtd <= 36) return `${qtd}x sem juros`;
  }
  return "";
}

export function formatarMensagemOferta(
  oferta: {
    id?: string;
    titulo: string;
    nome_produto?: string;
    loja: string;
    preco: number;
    preco_antigo?: number | null;
    desconto_pct?: number | null;
    cupom: string;
    url_afiliado: string;
    imagem_url?: string;
    url_original?: string | null;
    texto_original?: string | null;
  },
  template: string,
  extras?: { marca?: string; vitrine?: string; link?: string }
): string {
  const nomeLoja = NOMES_LOJAS[(oferta.loja as LojaDetectada) || "outra"] || oferta.loja;
  const temAntigo = Boolean(oferta.preco > 0 && oferta.preco_antigo && oferta.preco_antigo > oferta.preco);
  const economiaVal = temAntigo && oferta.preco_antigo ? oferta.preco_antigo - oferta.preco : 0;
  const economiaFmt = economiaVal > 0 ? formatarMoeda(economiaVal) : "";
  const parcelasFmt = parcelasDaMensagem(oferta.texto_original || "", oferta.preco);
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
  const aviso = avisoMoedas(oferta);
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
    "{{aviso_moedas}}": aviso,
  };
  const linhas = template.split(/\r?\n/);
  // Template sem {{aviso_moedas}} (todos os de hoje): o aviso entra logo abaixo do preco, ou no fim.
  if (aviso && !template.includes("{{aviso_moedas}}")) {
    const i = linhas.findIndex((l) => /\{\{(?:bloco_preco|preco)\}\}/.test(l));
    linhas.splice(i >= 0 ? i + 1 : linhas.length, 0, aviso);
  }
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
