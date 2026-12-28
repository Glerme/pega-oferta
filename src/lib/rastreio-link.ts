/**
 * Rastreio por canal, sem link no meio: o link da oferta leva a identificacao do canal
 * que a loja ja entende (tag da Amazon, etiqueta do ML, sub-ID da Shopee, clickref da Awin).
 * Modulo puro (sem banco), para testar e usar no disparo.
 */
export interface RastreioCanal {
  /** Tag de rastreamento da Amazon so deste canal (ex.: seunome-ig-20). Vazio = a tag da conta. */
  amazon_tag: string;
  /** matt_word e matt_tool de um link gerado com a etiqueta deste canal no ML. Vazio = os da conta. */
  ml_word: string;
  ml_tool: string;
  /** Sub-ID para Shopee e Awin (so letras e numeros). */
  subid: string;
}

const RE_TAG_AMAZON = /^[a-z0-9][a-z0-9-]{1,48}-2[0-9]$/i;

export function tagAmazonValida(tag: string): boolean {
  return RE_TAG_AMAZON.test(tag.trim());
}

const CODIGO_REDE: Record<string, string> = {
  instagram: "ig",
  x: "x",
  threads: "th",
  bluesky: "bs",
  mastodon: "md",
  facebook: "fb",
  linkedin: "in",
};

/** Sub-ID a partir do destino: codigo do canal + nome, so letras e numeros (a Shopee recusa simbolo). */
export function subIdDoDestino(jid: string, nome: string): string {
  if (jid === "bio") return "bio";
  let prefixo = jid.endsWith("@g.us") ? "wa" : jid.endsWith("@newsletter") ? "wc" : jid.startsWith("telegram:") ? "tg" : "pg";
  let resto = nome || jid;
  // Canal das redes: "Instagram (story) · perfil" vira "ig" + perfil
  const rede = /^([A-Za-z]+)[^·]*·\s*(.+)$/.exec(resto);
  if (jid.startsWith("buffer:")) {
    prefixo = (rede && CODIGO_REDE[rede[1].toLowerCase()]) || "rd";
    if (rede) resto = rede[2];
  }
  const limpo = resto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return (prefixo + limpo).slice(0, 40);
}

/** O sub-ID que a pessoa digitou, limpo. */
export function limparSubId(v: string): string {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
}

/** Le matt_word e matt_tool de um link do ML (gerado com a etiqueta do canal). */
export function etiquetaDoLinkML(link: string): { word: string; tool: string } | null {
  try {
    const u = new URL(link.trim());
    const word = (u.searchParams.get("matt_word") || "").trim();
    const tool = (u.searchParams.get("matt_tool") || "").trim();
    return word && /^\d+$/.test(tool) ? { word, tool } : null;
  } catch {
    return null;
  }
}

/**
 * Troca, no link, a identificacao da conta pela do canal. So mexe no que a loja reconhece
 * e so quando o link ja tem a tag da pessoa (link curto de terceiro fica como esta).
 */
export function linkComRastreio(url: string, r: Partial<RastreioCanal>): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  const host = u.hostname.toLowerCase();
  // Amazon: so link longo com tag (amzn.to nao da para mudar sem desfazer o link)
  if (/(^|\.)amazon\.[a-z.]+$/.test(host) && u.searchParams.has("tag") && r.amazon_tag && tagAmazonValida(r.amazon_tag)) {
    u.searchParams.set("tag", r.amazon_tag.trim());
    return u.toString();
  }
  // Mercado Livre: troca os dois juntos (um sem o outro nao credita)
  if (/(^|\.)mercadoli(vre|bre)\.[a-z.]+$/.test(host) && u.searchParams.has("matt_word") && r.ml_word && r.ml_tool && /^\d+$/.test(r.ml_tool)) {
    u.searchParams.set("matt_word", r.ml_word);
    u.searchParams.set("matt_tool", r.ml_tool);
    return u.toString();
  }
  // Awin: clickref volta no relatorio de transacoes
  if (/(^|\.)awin1\.com$/.test(host) && r.subid) {
    u.searchParams.set("clickref", limparSubId(r.subid));
    return u.toString();
  }
  return url;
}

/** Mercado Livre: tira o nome do produto do meio do link. O codigo do produto, os filtros e a tag ficam como estao. */
export function semNomeDoProduto(url: string): string {
  return url
    .replace(/^(https:\/\/www\.mercadolivre\.com\.br)\/[^/?#]+(\/(?:p\/MLB|up\/MLBU)\d+(?=[?#]|$))/, "$1$2")
    .replace(/^(https:\/\/produto\.mercadolivre\.com\.br\/MLB-\d+-)[^/?#]+(_JM(?=[?#]|$))/, "$1$2");
}

// ---------- Link proprio (link curto que conta clique) ----------

/** Lojas que aceitam passar pelo link curto. A Amazon nunca: ela tira a comissao de compra redirecionada. */
export const LOJAS_LINK_PROPRIO = ["shopee", "aliexpress", "mercadolivre", "awin"] as const;
export type LojaLinkProprio = (typeof LOJAS_LINK_PROPRIO)[number];

export function lojaDoLink(url: string): LojaLinkProprio | "amazon" | null {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (/(^|\.)(amazon\.[a-z.]+|amzn\.to|amzn\.com|a\.co)$/.test(host)) return "amazon";
  if (/(^|\.)shopee\.com\.br$|(^|\.)shope\.ee$/.test(host)) return "shopee";
  if (/(^|\.)aliexpress\.(com|us)$|(^|\.)a\.aliexpress\.com$/.test(host)) return "aliexpress";
  if (/(^|\.)mercadoli(vre|bre)\.[a-z.]+$|(^|\.)meli\.la$/.test(host)) return "mercadolivre";
  if (/(^|\.)awin1\.com$/.test(host)) return "awin";
  return null;
}

/** Robos de previa (WhatsApp, Telegram, X...) abrem o link sozinhos: redireciona, mas nao conta clique. */
export function ehRobo(userAgent: string): boolean {
  const ua = userAgent || "";
  if (!ua.trim()) return true;
  return /bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|whatsapp|telegram|twitterbot|slackbot|discordbot|linkedinbot|skypeuripreview|embedly|pinterest|vkshare|curl\/|wget\/|python|node-fetch|undici|go-http|okhttp|axios|headless|lighthouse/i.test(
    ua
  );
}

export function aparelhoDoUa(userAgent: string): "celular" | "computador" {
  return /android|iphone|ipad|ipod|mobile|windows phone/i.test(userAgent) ? "celular" : "computador";
}

/** Endereco publico normalizado (https, sem barra no fim). Vazio se nao for um endereco valido. */
export function normalizarUrlPublica(v: string): string {
  const t = v.trim();
  if (!t) return "";
  try {
    const u = new URL(t.includes("://") ? t : `https://${t}`);
    if (!/^https?:$/.test(u.protocol)) return "";
    if (/^(localhost|127\.|10\.|192\.168\.|0\.0\.0\.0|\[?::1)/.test(u.hostname)) return "";
    if (!u.hostname.includes(".")) return "";
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}
