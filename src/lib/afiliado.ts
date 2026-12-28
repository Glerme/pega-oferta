import crypto from "node:crypto";
import { EnderecoBloqueado, fetchSeguro } from "./rede-segura";
import type { Marca } from "./db";
import { MARCA_MOEDAS } from "./mensagem-oferta";
import { produtoDoHtmlDaVitrineML } from "./vitrine-ml";

export const USER_AGENT_MERCADOLIVRE = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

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

/** Lojas com link oficial de afiliado. So esses links vao para os grupos. */
export const LOJAS_OFICIAIS = ["amazon", "mercadolivre", "shopee", "aliexpress"] as const;
export type LojaOficial = (typeof LOJAS_OFICIAIS)[number];

export function ehLojaOficial(loja: string): loja is LojaOficial {
  return (LOJAS_OFICIAIS as readonly string[]).includes(loja);
}

function hostDoLink(urlStr: string): string {
  const t = (urlStr || "").trim();
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Dominios reais de cada loja (lista fixa). Nada de "amazon.<qualquer coisa>": amazon.zz ou
 * shopee.xyz podem ser registrados por qualquer um e nao sao loja oficial.
 */
const DOMINIOS_LOJA: Record<LojaOficial, readonly string[]> = {
  amazon: [
    "amazon.com", "amazon.com.br", "amazon.ca", "amazon.com.mx", "amazon.co.uk", "amazon.de",
    "amazon.fr", "amazon.it", "amazon.es", "amazon.nl", "amazon.se", "amazon.pl", "amazon.com.be",
    "amazon.com.tr", "amazon.ae", "amazon.sa", "amazon.eg", "amazon.in", "amazon.co.jp",
    "amazon.sg", "amazon.com.au", "amazon.cn", "amazon.ie",
  ],
  mercadolivre: [
    "mercadolivre.com.br", "mercadolivre.com", "mercadolibre.com", "mercadolibre.com.ar",
    "mercadolibre.com.mx", "mercadolibre.cl", "mercadolibre.com.co", "mercadolibre.com.pe",
    "mercadolibre.com.uy", "mercadolibre.com.ve", "mercadolibre.com.ec", "mercadolibre.com.bo",
    "mercadolibre.com.py", "mercadolibre.co.cr", "mercadolibre.com.do", "mercadolibre.com.pa",
    "mercadolibre.com.gt", "mercadolibre.com.hn", "mercadolibre.com.ni", "mercadolibre.com.sv",
  ],
  shopee: [
    "shopee.com.br", "shopee.com", "shopee.com.mx", "shopee.com.co", "shopee.cl", "shopee.co.id",
    "shopee.com.my", "shopee.ph", "shopee.sg", "shopee.co.th", "shopee.tw", "shopee.vn",
  ],
  aliexpress: ["aliexpress.com", "aliexpress.us", "aliexpress.ru"],
};

/** Site da loja de verdade (onde fica a pagina do produto): o dominio oficial ou um subdominio dele. */
function hostDeLoja(host: string): LojaOficial | null {
  const h = host.replace(/\.$/, "");
  for (const loja of LOJAS_OFICIAIS) {
    if (DOMINIOS_LOJA[loja].some((d) => h === d || h.endsWith(`.${d}`))) return loja;
  }
  return null;
}

/**
 * Detecta a loja pelo DOMINIO do link (nao por pedaco de texto: "loja.com" nao e "a.co").
 * Sem lista fixa de encurtador: qualquer dominio com o nome da loja (amazon.*, *.amazon, amzn.*,
 * mercadolivre/mercadolibre, meli.la, shopee/shope.ee/shp.ee, aliexpress) conta.
 */
export function detectarLoja(urlStr: string): LojaDetectada {
  const host = hostDoLink(urlStr);
  if (!host) return "outra";
  const loja = hostDeLoja(host);
  if (loja) return loja;
  if (/(^|\.)(amzn\.[a-z.]+|a\.co)$|(^|\.)amazon$|\.amazon\.[a-z.]+$/.test(host)) return "amazon";
  if (/(^|\.)(meli\.la|mercadoli[vb]re\.[a-z.]+)$/.test(host)) return "mercadolivre";
  if (/(^|\.)(shope\.ee|shp\.ee|shopee\.[a-z.]+)$/.test(host)) return "shopee";
  if (/(^|\.)aliexpress\.[a-z.]+$/.test(host)) return "aliexpress";
  if (/(^|\.)(awin1\.com|tidd\.ly)$/.test(host)) return "awin";
  return "outra";
}

/**
 * Ja e a pagina da loja (e nao um encurtador/redirecionador/vitrine)? So esses vao pro grupo.
 * Excecoes que sao link oficial gerado com a SUA conta: s.shopee.com.br (API da Shopee) e o
 * deep link s.click.aliexpress.com/deep_link.htm (montado com a sua aff_short_key).
 */
export function linkDeLojaOficial(url: string | null | undefined, tagMercadoLivre?: string | null): boolean {
  const u = (url || "").trim();
  const host = hostDoLink(u);
  if (!host) return false;
  if (/^s\.shopee\.com\.br$/.test(host)) return true;
  // deep_link.htm (sua aff_short_key) ou /e/ (promotion_link da API de afiliados): a tag e conferida em linkComTagDoUsuario
  if (/^s\.click\.aliexpress\.com$/.test(host)) return /\/(deep_link\.htm|e\/)/i.test(u);
  if (!hostDeLoja(host)) return false;
  // a.aliexpress.* e encurtador de campanha de terceiro (nao e pagina de loja): mesma regra de chegouNaLoja
  if (/^a\.aliexpress\./.test(host)) return false;
  if (/mercadoli[vb]re\.com(\.[a-z]{2})?\/sec\//i.test(u)) return false;
  // /social/: so a lista do proprio dono e loja oficial (a de outro perfil abre o canal dele)
  if (ehVitrineML(u)) return listaSocialDoDono(u, tagMercadoLivre);
  return true;
}

/** Link do AliExpress que e encurtador, pagina de moedas ou traz rastreio de outro afiliado: nunca vira alvo do nosso deep link. */
export function linkAliExpressDeTerceiro(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      /^(a|s\.click)\.aliexpress\./i.test(u.hostname) ||
      /\/p\/coin-index/i.test(u.pathname) ||
      [...u.searchParams.keys()].some((k) => /^(aff_|sk$|productIds$)/i.test(k))
    );
  } catch {
    return false;
  }
}

const UA_EXPANDIR =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

/** Pagina /social/ do ML (vitrine, lista ou campanha de um afiliado) em qualquer dominio do ML. */
export function ehVitrineML(url: string): boolean {
  try {
    const u = new URL(url);
    return hostDeLoja(u.hostname.toLowerCase()) === "mercadolivre" && /^\/+social(\/|$)/i.test(u.pathname);
  } catch {
    return false;
  }
}

/** Segmentos do caminho ja decodificados (so para reconhecer lista; "%6cists" nao esconde a lista). */
function segmentosSocial(url: string): string[] {
  try {
    return new URL(url).pathname.split("/").filter(Boolean).map((x) => decodeURIComponent(x).toLowerCase());
  } catch {
    return [];
  }
}

/** Lista social (/social/<perfil>/lists/<id>) de qualquer perfil, em qualquer dominio do ML. */
export function ehListaSocialML(url: string): boolean {
  const seg = segmentosSocial(url);
  return ehVitrineML(url) && seg[0] === "social" && seg[2] === "lists";
}

/**
 * UNICA regra de "perfil do dono": o perfil do link e igual ao usuario (matt_word) da tag do Mercado Livre
 * salva, sem diferenciar maiusculas. Exige tag completa (usuario e ID). Nao olha matt_tool do link:
 * ele pode ser colado em lista de outra pessoa.
 */
export function perfilEhDoDono(perfil: string, tagMercadoLivre?: string | null): boolean {
  const t = lerTagMercadoLivre(tagMercadoLivre);
  return t.completa && perfil.toLowerCase() === t.word.toLowerCase();
}

/** /social/<perfil>[/...] do dono: host do ML e segmento exato do perfil (sem //, prefixo ou codificacao). */
export function socialDoDono(url: string, tagMercadoLivre?: string | null): boolean {
  if (!ehVitrineML(url)) return false;
  const seg = new URL(url).pathname.split("/");
  return seg[1] === "social" && /^[A-Za-z0-9._-]+$/.test(seg[2] || "") && perfilEhDoDono(seg[2], tagMercadoLivre);
}

/** Lista social do proprio dono: a unica /social/ que pode ser enviada. */
export function listaSocialDoDono(url: string, tagMercadoLivre?: string | null): boolean {
  if (!socialDoDono(url, tagMercadoLivre)) return false;
  const seg = new URL(url).pathname.split("/"); // exato, sem decodificar: ["", "social", perfil, "lists", id]
  return seg[3] === "lists" && Boolean(seg[4]);
}

/** Lista de OUTRO perfil (ou sem tag completa para conferir): abre o canal dele, nunca e enviada. */
export function listaDeOutroPerfil(url: string, tagMercadoLivre?: string | null): boolean {
  return ehListaSocialML(url) && !listaSocialDoDono(url, tagMercadoLivre);
}

/** Vitrine/lista /social/ de OUTRO afiliado: nunca recebe a nossa tag. */
export function socialDeTerceiro(url: string, tagMercadoLivre?: string | null): boolean {
  return ehVitrineML(url) && !socialDoDono(url, tagMercadoLivre);
}

/** Link curto do ML que esconde a pagina final: meli.la ou /sec/. */
export function linkCurtoML(url: string): boolean {
  try {
    const u = new URL(url);
    return /(^|\.)meli\.la$/i.test(u.hostname) || (hostDeLoja(u.hostname.toLowerCase()) === "mercadolivre" && /^\/+sec\//i.test(u.pathname));
  } catch {
    return false;
  }
}

/**
 * Abre meli.la ou /sec/ seguindo so redirecionamentos entre meli.la e hosts do ML (fetch seguro, 10 s).
 * null = nao deu para abrir (rede, outro host, muitos pulos): quem chamou nao deve aceitar o link.
 */
async function abrirLinkCurtoML(url: string): Promise<string | null> {
  let atual = url;
  for (let pulo = 0; pulo < 6; pulo++) {
    const r = await abrir(atual);
    if (!r) return null;
    if (r.status < 300) {
      // vitrine geral (nao lista) pode ter produto em destaque; lista nunca troca por produto
      if (ehVitrineML(atual) && !ehListaSocialML(atual)) return produtoDoHtmlDaVitrineML(r.html) || atual;
      return atual;
    }
    if (r.status >= 400 || !r.local) return null;
    let proximo: URL;
    try {
      proximo = new URL(r.local, atual);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(proximo.protocol)) return null;
    if (!/(^|\.)meli\.la$/i.test(proximo.hostname) && hostDeLoja(proximo.hostname.toLowerCase()) !== "mercadolivre") return null;
    atual = proximo.toString();
    // Lista ou produto: a validacao so precisa do endereco; nao abre a pagina (o ML pode negar o IP do servidor)
    if (ehListaSocialML(atual) || ehPaginaDeProduto(atual)) return atual;
  }
  return null;
}

/**
 * Link digitado a mao no campo da oferta (Editar oferta). Link curto do ML (meli.la, /sec/) e expandido no
 * servidor e so entao validado; /social/ do dono ganha matt_word e matt_tool dele (troca os de outra pessoa).
 * Outro link fica como foi digitado. ok:false = nao abriu o link curto: nada deve ser salvo.
 */
export async function linkAfiliadoEditado(
  url: string,
  marca: Pick<Marca, "amazon_tag" | "shopee_id" | "mercadolivre_tag" | "aliexpress_id" | "awin_id">
): Promise<{ ok: true; url: string } | { ok: false; erro: string }> {
  let final = url.trim();
  if (linkCurtoML(final)) {
    const aberto = await abrirLinkCurtoML(final);
    if (!aberto) {
      return { ok: false, erro: "Não consegui abrir esse link curto do Mercado Livre agora. Nada foi alterado: confira o link ou tente de novo em instantes." };
    }
    final = aberto;
  }
  if (ehVitrineML(final) || (final !== url.trim() && detectarLoja(final) === "mercadolivre")) {
    return { ok: true, url: converterLinkAfiliado(final, marca).urlAfiliado };
  }
  return { ok: true, url };
}

/**
 * productId do AliExpress: /item/<id>.html ou, na pagina de moedas/campanha (m.aliexpress.com/p/coin-index),
 * o parametro productIds. Com mais de um id diferente nao da pra saber qual e o produto: devolve null.
 */
export function idProdutoAliExpress(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (hostDeLoja(u.hostname.toLowerCase()) !== "aliexpress") return null;
  const item = u.pathname.match(/\/item\/(\d+)\.html/);
  if (item) return item[1];
  const ids = new Set((u.searchParams.get("productIds") || "").split(/[,;\s]+/).filter((i) => /^\d{6,}$/.test(i)));
  return ids.size === 1 ? [...ids][0] : null;
}

/** Pagina que e o produto em si (nao busca, nao vitrine). */
export function ehPaginaDeProduto(url: string): boolean {
  const loja = hostDeLoja(hostDoLink(url));
  if (!loja) return false;
  if (loja === "amazon") return /\/(dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}/i.test(url);
  if (loja === "mercadolivre") return /\/p\/MLB\d+|\/up\/MLBU\d+|MLB-?\d{7,}/i.test(url) && !ehVitrineML(url);
  if (loja === "shopee") return /-i\.\d+\.\d+|\/product\/\d+\/\d+/.test(url);
  return /\/item\/\d+\.html/.test(url);
}

/**
 * Chegou na loja de verdade? (pagina da loja que nao e encurtador/vitrine). Daqui pra frente nao
 * segue mais: a loja as vezes joga robo pra pagina de erro (ex.: shopee.com.br/unsupported.html).
 */
export function chegouNaLoja(url: string): boolean {
  const host = hostDoLink(url);
  if (!hostDeLoja(host)) return false;
  if (/^(s\.shopee\.|shope\.ee|shp\.ee|s\.click\.aliexpress\.|a\.aliexpress\.)/.test(host)) return false;
  if (/mercadoli[vb]re\.com(\.[a-z]{2})?\/sec\//i.test(url) || ehVitrineML(url)) return false;
  let caminho = "";
  try {
    caminho = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`).pathname;
  } catch {
    return false;
  }
  if (/\/(unsupported|error|captcha|login|signin)(\.html)?([/?#]|$)/i.test(caminho)) return false;
  return true;
}

async function abrir(url: string): Promise<{ status: number; local: string; html: string } | null> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetchSeguro(url, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": UA_EXPANDIR, "Accept-Language": "pt-BR,pt;q=0.9", Accept: "text/html,*/*" },
      });
      let html = "";
      if (res.status < 300 && (res.headers.get("content-type") || "").includes("html")) {
        html = (await res.text()).slice(0, 1_500_000);
      }
      clearTimeout(timer);
      return { status: res.status, local: res.headers.get("location") || "", html };
    } catch (e) {
      if (e instanceof EnderecoBloqueado) return null;
      /* tenta mais uma vez */
    }
  }
  return null;
}

/** Proximo pulo escondido no HTML: meta refresh, location.href em JS, ou canonical/og:url da loja. */
function proximoPuloNoHtml(html: string, base: string): string | null {
  const absoluto = (v: string) => {
    try {
      return new URL(v.replace(/&amp;/g, "&").replace(/\\\//g, "/"), base).toString();
    } catch {
      return null;
    }
  };
  const refresh = html.match(/<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["'][^"']*url=([^"'>\s]+)/i);
  if (refresh) return absoluto(refresh[1]);
  const js = html.match(/(?:window\.|document\.)?location(?:\.href)?\s*(?:=|\.replace\(|\.assign\()\s*["']([^"']+)["']/i);
  if (js && /^https?:|^\//i.test(js[1])) return absoluto(js[1]);
  for (const re of [
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i,
  ]) {
    const m = html.match(re);
    const u = m && absoluto(m[1]);
    if (u && hostDeLoja(hostDoLink(u))) return u;
  }
  return null;
}

/** Pagina intermediaria (agregador, encurtador com botao) com UM produto de loja dentro: pega ele. */
function produtoUnicoNoHtml(html: string): string | null {
  const texto = html.replace(/\\u002F/gi, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");
  const achados = new Map<string, string>();
  const padroes: Array<[RegExp, (m: RegExpMatchArray) => [string, string]]> = [
    [/https?:\/\/(?:www\.)?amazon\.com\.br\/(?:[^"'\s<>]*\/)?(?:dp|gp\/product)\/([A-Z0-9]{10})/gi, (m) => [`amz:${m[1].toUpperCase()}`, `https://www.amazon.com.br/dp/${m[1].toUpperCase()}`]],
    [/https?:\/\/(?:www\.)?mercadolivre\.com\.br\/[^"'\s<>?#]*\/p\/(MLB\d+)/gi, (m) => [`ml:${m[1]}`, m[0]]],
    [/https?:\/\/produto\.mercadolivre\.com\.br\/(MLB-\d+)[^"'\s<>?#]*/gi, (m) => [`ml:${m[1]}`, m[0]]],
    [/https?:\/\/(?:www\.)?shopee\.com\.br\/[^"'\s<>?#]*-i\.(\d+)\.(\d+)/gi, (m) => [`shp:${m[2]}`, m[0]]],
    [/https?:\/\/(?:[a-z]{2,3}\.)?aliexpress\.com\/item\/(\d+)\.html/gi, (m) => [`ali:${m[1]}`, m[0]]],
  ];
  for (const [re, f] of padroes) {
    for (const m of texto.matchAll(re)) {
      const [chave, url] = f(m);
      if (!achados.has(chave)) achados.set(chave, url);
    }
  }
  return achados.size === 1 ? Array.from(achados.values())[0] : null;
}

/**
 * Link de afiliado do ML (meli.la, mercadolivre.com/sec) de outra pessoa abre a VITRINE dela
 * (/social/<perfil>?matt_tool=<tag dela>), nao o produto. Pega o link limpo do produto em
 * destaque, sem a tag de ninguem (ver vitrine-ml). Lista social nunca troca por produto.
 */
export async function produtoDaVitrineML(urlVitrine: string): Promise<string | null> {
  if (!ehVitrineML(urlVitrine) || ehListaSocialML(urlVitrine)) return null;
  const r = await abrir(urlVitrine);
  return r?.html ? produtoDoHtmlDaVitrineML(r.html) : null;
}

/**
 * Do link que chegou (encurtador de qualquer tipo, redirecionador, vitrine, link de afiliado de
 * outra pessoa) ate a pagina da loja. Nao depende de lista de encurtadores: segue pulo a pulo
 * qualquer link que ainda nao seja a loja (ate 10 pulos) e para assim que chega nela.
 * Se nao chegar na loja, devolve o ultimo endereco (e a oferta cai em "Sem link oficial de loja").
 */
export async function desencurtarUrl(urlInicial: string): Promise<string> {
  return (await expandirLink(urlInicial)).url;
}

/** Por onde o link passou ate chegar na loja, para a Sala de quebra mostrar. So os ultimos. */
const lembrado = globalThis as typeof globalThis & { __pegaTrilhas?: Map<string, string[]> };
const trilhas = (lembrado.__pegaTrilhas ??= new Map<string, string[]>());
export const trilhaAte = (urlFinal: string) => trilhas.get(urlFinal) || [];

/** A identificacao de afiliado que o link carrega, de quem quer que seja. "" = link limpo. */
export function tagNoLink(url: string): string {
  try {
    const q = new URL(url).searchParams;
    const shopee = q.get("utm_source") || "";
    return (
      q.get("tag") || q.get("matt_word") || (/^an_/.test(shopee) ? shopee.slice(3) : "") || q.get("aff_short_key") || q.get("aff_fcid")?.slice(0, 10) || ""
    ).slice(0, 60);
  } catch {
    return "";
  }
}

/**
 * Igual a desencurtarUrl, mas diz se o produto do AliExpress foi tirado do productIds da pagina de
 * moedas/campanha (link "APP") e nao de uma pagina /item/ (link "PC"): quem tem os dois prefere o /item/.
 * No AliExpress so segue pulo para outro host do AliExpress; o resultado vira pt.aliexpress.com/item/<id>.html.
 */
export async function expandirLink(urlInicial: string): Promise<{ url: string; porMoedas: boolean }> {
  let atual = urlInicial.trim();
  const fim = (url: string) => ({ url, porMoedas: false });
  if (!/^https?:\/\//i.test(atual)) return fim(atual);
  const ehAli = (u: string) => hostDeLoja(hostDoLink(u)) === "aliexpress";
  const vistos = new Set<string>();
  for (let pulo = 0; pulo < 10; pulo++) {
    if (ehAli(atual) && !/\/item\/\d+\.html/.test(atual)) {
      const id = idProdutoAliExpress(atual);
      if (id) return { url: `https://pt.aliexpress.com/item/${id}.html?${MARCA_MOEDAS}`, porMoedas: true };
    }
    if (ehListaSocialML(atual)) return fim(atual);
    if (chegouNaLoja(atual)) return fim(atual);
    if (vistos.has(atual)) return fim(atual);
    vistos.add(atual);
    const r = await abrir(atual);
    if (!r) return fim(atual);
    let proximo: string | null = null;
    if (r.status >= 300 && r.status < 400 && r.local) {
      try {
        proximo = new URL(r.local, atual).toString();
      } catch {
        return fim(atual);
      }
    } else {
      if (ehVitrineML(atual)) return fim(ehListaSocialML(atual) ? atual : produtoDoHtmlDaVitrineML(r.html) || atual);
      if (!r.html) return fim(atual);
      proximo = proximoPuloNoHtml(r.html, atual) || produtoUnicoNoHtml(r.html);
      if (!proximo || proximo === atual) return fim(atual);
    }
    if (ehAli(atual) && !ehAli(proximo)) return fim(atual);
    atual = proximo;
  }
  return fim(atual);
}

export function extrairHashDedup(urlStr: string, tituloFallback = ""): string {
  const loja = detectarLoja(urlStr);

  // Amazon ASIN
  if (loja === "amazon") {
    const m = urlStr.match(/(?:\/dp\/|\/gp\/product\/|\/product\/)([A-Z0-9]{10})/i);
    if (m) return `amazon:${m[1].toUpperCase()}`;
  }

  // Mercado Livre MLB ID
  if (loja === "mercadolivre") {
    const m = urlStr.match(/(MLBU\d{7,14}|MLB-?\d{7,14})/i);
    if (m) return `mercadolivre:${m[1].replace("-", "").toUpperCase()}`;
  }

  // Shopee item ID
  if (loja === "shopee") {
    const m =
      urlStr.match(/-i\.(\d+)\.(\d+)/) ||
      urlStr.match(/\/product\/(\d+)\/(\d+)/);
    if (m) return `shopee:${m[2]}`;
  }

  // AliExpress item ID
  if (loja === "aliexpress") {
    const id = idProdutoAliExpress(urlStr);
    if (id) return `aliexpress:${id}`;
  }

  // Posts sociais do Mercado Livre ainda sem produto: ref identifica o post.
  try {
    const u = new URL(urlStr);
    if (loja === "mercadolivre" && /^\/social\//i.test(u.pathname)) {
      const ref = u.searchParams.get("ref");
      if (ref) {
        const base = `${u.hostname.toLowerCase()}${u.pathname.toLowerCase()}?ref=${encodeURIComponent(ref)}`;
        return `mercadolivre:${crypto.createHash("sha1").update(base).digest("hex").slice(0, 12)}`;
      }
      for (const key of [...u.searchParams.keys()]) {
        if (/^matt_/i.test(key)) u.searchParams.delete(key);
      }
      return `mercadolivre:${crypto.createHash("sha1").update(u.toString()).digest("hex").slice(0, 12)}`;
    }
  } catch {
    // Mantem o fallback de titulo para URLs invalidas.
  }

  // Fallback por URL limpa (sem query) ou titulo normalizado
  try {
    const u = new URL(urlStr);
    const base = `${u.hostname}${u.pathname}`.toLowerCase().replace(/\/+$/, "");
    const digest = crypto.createHash("sha1").update(base).digest("hex").slice(0, 12);
    return `${loja}:${digest}`;
  } catch {
    const norm = tituloFallback
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .slice(0, 60);
    const digest = crypto.createHash("sha1").update(norm || urlStr).digest("hex").slice(0, 12);
    return `${loja}:${digest}`;
  }
}

const TAGS_PLACEHOLDER = new Set([
  "suatag-20",
  "sua_tag_ml",
  "seu_id_shopee",
  "seu_id_aliexpress",
  "seu_id_awin",
  "pegaoferta-20",
]);

export function tagValida(valor?: string | null): string {
  const limpa = (valor || "").trim();
  if (!limpa || TAGS_PLACEHOLDER.has(limpa.toLowerCase())) return "";
  return limpa;
}

/**
 * Tag do Mercado Livre. O link oficial do Gerador de Links leva DOIS parametros:
 * matt_word (seu usuario de afiliado) e matt_tool (o ID da ferramenta/conta).
 * So o matt_tool nao identifica a conta. Aceita:
 *  - "usuario:12345678" (formato salvo)
 *  - "matt:usuario:12345678"
 *  - o link longo inteiro gerado pelo ML (com matt_word= e matt_tool=)
 *  - so um dos dois (fica marcado como incompleto)
 */
export function lerTagMercadoLivre(valor?: string | null): {
  word: string;
  tool: string;
  completa: boolean;
} {
  const limpa = tagValida(valor);
  let word = "";
  let tool = "";
  if (/matt_(word|tool)=/i.test(limpa)) {
    try {
      const u = new URL(limpa.startsWith("http") ? limpa : `https://x.com/?${limpa.replace(/^.*\?/, "")}`);
      word = (u.searchParams.get("matt_word") || "").trim();
      tool = (u.searchParams.get("matt_tool") || "").trim();
    } catch {
      /* segue vazio */
    }
  } else if (limpa.includes(":")) {
    const partes = limpa.split(":").map((x) => x.trim()).filter(Boolean);
    if (partes[0]?.toLowerCase() === "matt") partes.shift();
    word = partes[0] || "";
    tool = partes[1] || "";
  } else if (/^\d+$/.test(limpa)) {
    tool = limpa;
  } else {
    word = limpa;
  }
  // Link colado no lugar da tag (ex.: a vitrine .../social/perfil) virava matt_word=https:
  // so vale usuario de afiliado de verdade e ID numerico.
  if (!/^[A-Za-z0-9._-]{2,60}$/.test(word)) word = "";
  if (!/^\d{3,20}$/.test(tool)) tool = "";
  return { word, tool, completa: Boolean(word && tool) };
}

/** Mensagem pro usuario quando o que ele colou nao serve como tag do Mercado Livre (null = ok). */
export function erroTagMercadoLivre(valor?: string | null): string | null {
  const bruto = (valor || "").trim();
  if (!bruto || !tagValida(bruto)) return null;
  if (lerTagMercadoLivre(bruto).completa) return null;
  if (/\/social\//i.test(bruto) && !/matt_(word|tool)=/i.test(bruto)) {
    return "Esse é o link da sua vitrine do Mercado Livre, não a sua tag. No Gerador de Links do ML, gere o link de um produto, abra e cole aqui a URL longa (com matt_word= e matt_tool=), ou digite usuario:ID.";
  }
  return "Tag do Mercado Livre incompleta ou inválida. Precisa do usuário (matt_word) e do ID numérico (matt_tool): cole a URL longa do Gerador de Links ou digite usuario:ID.";
}

/** Formato salvo no banco: "usuario:id". */
export function normalizarTagMercadoLivre(valor?: string | null): string {
  const t = lerTagMercadoLivre(valor);
  if (t.word && t.tool) return `${t.word}:${t.tool}`;
  return t.word || t.tool;
}

export function converterLinkAfiliado(
  urlExpandida: string,
  marca: Pick<
    Marca,
    "amazon_tag" | "shopee_id" | "mercadolivre_tag" | "aliexpress_id" | "awin_id"
  >
): { urlAfiliado: string; loja: LojaDetectada; convertido: boolean } {
  const loja = detectarLoja(urlExpandida);

  try {
    const u = new URL(urlExpandida);

    // Limpa parametros de rastreio de terceiros
    const remover = [
      "tag",
      "ref",
      "ref_",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
      "fbclid",
      "gclid",
      "matt_tool",
      "matt_word",
      "af_siteid",
      "aff_fcid",
      "aff_fsk",
      "aff_platform",
      "sk",
      // Amazon (link de outro afiliado)
      "linkCode",
      "linkId",
      "ascsubtag",
      "btn_type",
      "btn_ref",
      "creative",
      "creativeASIN",
      "camp",
      // Shopee (link de outro afiliado)
      "mmp_pid",
      "uls_trackid",
      "sp_atk",
      "xptdk",
      "af_sub_siteid",
      "af_click_lookback",
      // Mercado Livre
      "forceInApp",
      "matt_event_ts",
      "matt_d2id",
    ];
    for (const p of remover) u.searchParams.delete(p);

    const amz = tagValida(marca.amazon_tag);
    const ml = tagValida(marca.mercadolivre_tag);
    const shp = tagValida(marca.shopee_id);
    const ali = tagValida(marca.aliexpress_id);
    const awin = tagValida(marca.awin_id);

    if (loja === "amazon" && amz) {
      if (!/(^|\.)amazon\.(com|com\.br)$/i.test(u.hostname)) {
        return { urlAfiliado: urlExpandida, loja, convertido: false };
      }
      const m = urlExpandida.match(/(?:\/dp\/|\/gp\/product\/)([A-Z0-9]{10})/i);
      const urlLimpa = m
        ? `https://www.amazon.com.br/dp/${m[1].toUpperCase()}?tag=${encodeURIComponent(amz)}`
        : (() => {
            u.searchParams.set("tag", amz);
            return u.toString();
          })();
      return { urlAfiliado: urlLimpa, loja, convertido: true };
    }

    // Vitrine/lista de outro afiliado nao recebe a nossa tag: abriria o canal dele. Fica sem converter.
    if (loja === "mercadolivre" && ml && !socialDeTerceiro(urlExpandida, ml)) {
      const t = lerTagMercadoLivre(ml);
      if (t.word) u.searchParams.set("matt_word", t.word);
      if (t.tool) u.searchParams.set("matt_tool", t.tool);
      return { urlAfiliado: u.toString(), loja, convertido: t.completa };
    }

    if (loja === "shopee" && shp) {
      u.searchParams.set("utm_source", `an_${shp}`);
      u.searchParams.set("utm_medium", "affiliates");
      return { urlAfiliado: u.toString(), loja, convertido: true };
    }

    // AliExpress Portals: a chave da conta (aff_short_key) vai no deep link oficial
    // s.click.aliexpress.com/deep_link.htm apontando pro produto limpo.
    if (loja === "aliexpress" && ali) {
      const id = idProdutoAliExpress(urlExpandida);
      // Encurtador (a./s.click) ou pagina de campanha de outro afiliado sem produto identificavel: nao
      // aninha o link dele no nosso deep link (abriria a campanha dele). Fica sem converter.
      if (!id && linkAliExpressDeTerceiro(urlExpandida)) return { urlAfiliado: urlExpandida, loja, convertido: false };
      const alvo = id ? `https://pt.aliexpress.com/item/${id}.html` : `${u.origin}${u.pathname}`;
      return {
        urlAfiliado: `https://s.click.aliexpress.com/deep_link.htm?aff_short_key=${encodeURIComponent(
          ali
        )}&dl_target_url=${encodeURIComponent(alvo)}`,
        loja,
        convertido: true,
      };
    }

    // Awin: o link ja traz o ID da loja (awinmid). Mantem a loja e troca so o
    // afiliado (awinaffid) pelo seu Publisher ID.
    if (awin && loja === "awin") {
      const awinOriginal = new URL(urlExpandida);
      const mid = awinOriginal.searchParams.get("awinmid") || awinOriginal.searchParams.get("mid");
      const destino = awinOriginal.searchParams.get("ued") || awinOriginal.searchParams.get("p");
      if (mid && destino && /awin1\.com$/i.test(awinOriginal.hostname)) {
        return {
          urlAfiliado: `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(
            mid
          )}&awinaffid=${encodeURIComponent(awin)}&ued=${encodeURIComponent(destino)}`,
          loja,
          convertido: true,
        };
      }
      return { urlAfiliado: urlExpandida, loja, convertido: false };
    }

    return { urlAfiliado: u.toString(), loja, convertido: false };
  } catch {
    return { urlAfiliado: urlExpandida, loja, convertido: false };
  }
}

/** Links curtos da Shopee: a comissao vai para quem GEROU o link, e nao da pra saber quem foi so pelo endereco. */
export function linkCurtoShopee(url: string): boolean {
  try {
    return /(^|\.)(s\.shopee\.com\.br|shope\.ee|shp\.ee)$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * O link carrega a SUA tag? Confere o parametro de cada loja contra o que esta salvo na marca.
 * Link curto s.shopee.com.br so conta quando a API oficial da Shopee esta ligada e o link original
 * da oferta e o produto (expandido): ai foi a sua API que gerou o link curto, com a sua conta.
 */
export function linkComTagDoUsuario(
  url: string | null | undefined,
  marca: Pick<Marca, "amazon_tag" | "shopee_id" | "mercadolivre_tag" | "aliexpress_id"> | null | undefined,
  opcoes: { shopeeApiAtiva: boolean; aliexpressApiAtiva?: boolean; urlOriginal?: string | null }
): boolean {
  if (!url || !marca) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const loja = detectarLoja(url);

  if (loja === "amazon") {
    const tag = tagValida(marca.amazon_tag);
    return Boolean(tag) && u.searchParams.get("tag") === tag;
  }
  if (loja === "mercadolivre") {
    if (socialDeTerceiro(url, marca.mercadolivre_tag)) return false;
    const t = lerTagMercadoLivre(marca.mercadolivre_tag);
    return t.completa && u.searchParams.get("matt_word") === t.word && u.searchParams.get("matt_tool") === t.tool;
  }
  if (loja === "shopee") {
    if (linkCurtoShopee(url)) {
      // Aceito so se a API oficial esta ligada E o produto original foi aberto (nao e o link curto de terceiro)
      const original = (opcoes.urlOriginal || "").trim();
      return (
        opcoes.shopeeApiAtiva &&
        /^s\.shopee\.com\.br$/i.test(u.hostname) &&
        detectarLoja(original) === "shopee" &&
        !linkCurtoShopee(original)
      );
    }
    const id = tagValida(marca.shopee_id);
    return Boolean(id) && u.searchParams.get("utm_source") === `an_${id}`;
  }
  if (loja === "aliexpress") {
    // promotion_link (s.click.aliexpress.com/e/...): aceito so com a API do AliExpress ligada e o produto aberto
    // (mesma regra do link curto da Shopee; link /e/ de terceiro chega sem a pagina do produto e cai aqui)
    if (u.hostname === "s.click.aliexpress.com" && u.pathname.startsWith("/e/")) {
      return Boolean(opcoes.aliexpressApiAtiva) && ehPaginaDeProduto(opcoes.urlOriginal || "");
    }
    const id = tagValida(marca.aliexpress_id);
    return (
      Boolean(id) &&
      u.hostname === "s.click.aliexpress.com" &&
      u.searchParams.get("aff_short_key") === id
    );
  }
  return false;
}

export function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}
