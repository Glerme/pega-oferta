import { esperaCota } from "./espera-cota";
import crypto from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { getDb } from "./db";
import { detectarLoja, type LojaDetectada } from "./afiliado";

/**
 * Shopee Affiliate Open API (Brasil).
 * O link que credita com seguranca e o link curto (s.shopee.com.br/...) gerado pela
 * API oficial. Sem AppID/Secret o sistema cai no utm_source=an_<id>.
 * Credenciais: https://affiliate.shopee.com.br → Open API.
 */
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";
const cache = new Map<string, string>();

function lerCfg(chave: string): string {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as
    | { valor: string }
    | undefined;
  return (row?.valor || "").trim();
}

function gravarCfg(chave: string, valor: string) {
  getDb()
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
    )
    .run(chave, valor);
}

export function credenciaisShopee(): { appId: string; secret: string } | null {
  const appId = lerCfg("shopee_api_app_id");
  const secret = lerCfg("shopee_api_secret");
  return appId && secret ? { appId, secret } : null;
}

/** O que a tela pode ver: nunca devolve a Secret. */
export function statusShopeeApi(): { configurado: boolean; app_id: string } {
  return { configurado: Boolean(credenciaisShopee()), app_id: lerCfg("shopee_api_app_id") };
}

export function salvarCredenciaisShopee(appId: string, secret?: string) {
  gravarCfg("shopee_api_app_id", appId.trim());
  // Secret vazia mantem a atual (a tela nao recebe a Secret de volta)
  if (secret !== undefined && secret.trim()) gravarCfg("shopee_api_secret", secret.trim());
  if (!appId.trim()) gravarCfg("shopee_api_secret", "");
  cache.clear();
}

const ERROS_SHOPEE: Readonly<Partial<Record<number, string>>> = {
  10000: "A Shopee teve um erro interno ao processar a consulta.",
  10010: "A Shopee rejeitou o formato da consulta.",
  10020: "A Shopee recusou as credenciais. Confira a configuração em Afiliados.",
  10030: "A Shopee atingiu o limite de consultas.",
  11000: "A Shopee não conseguiu processar a consulta.",
};

interface FalhaShopee {
  ok: false;
  erro: string;
  motivo: "credenciais" | "graphql" | "http" | "resposta" | "tempo" | "rede";
  status?: number;
  codigo?: number;
  cotaAte?: number;
}

/** Chamada assinada na Open API da Shopee (o mesmo jeito do link curto). */
export async function consultaShopee<T>(
  query: string,
  cred = credenciaisShopee(),
  tempoMs = 15_000
): Promise<{ ok: true; data: T } | FalhaShopee> {
  if (!cred) return { ok: false, motivo: "credenciais", erro: "Configure o AppID e o Secret em Afiliados." };
  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);
  const assinatura = crypto.createHash("sha256").update(`${cred.appId}${timestamp}${payload}${cred.secret}`).digest("hex");
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(tempoMs),
      headers: {
        "Content-Type": "application/json",
        Authorization: `SHA256 Credential=${cred.appId}, Timestamp=${timestamp}, Signature=${assinatura}`,
      },
      body: payload,
    });
    const d = (await res.json().catch(() => null)) as {
      data?: T;
      errors?: Array<{ message?: unknown; extensions?: { code?: unknown } }>;
    } | null;
    if (d?.errors?.length) {
      const { extensions, message } = d.errors[0] ?? {};
      const codigoExt = typeof extensions?.code === "number" || typeof extensions?.code === "string"
        ? String(extensions.code).match(/^\d{5}$/)?.[0]
        : undefined;
      const codigoTexto = typeof message === "string" ? message.match(/^\[(\d{5})\]/)?.[1] : undefined;
      const codigo = Number(codigoExt ?? codigoTexto) || undefined;
      return {
        ok: false,
        motivo: "graphql",
        status: res.status,
        codigo,
        cotaAte: codigo === 10030 || res.status === 429 ? esperaCota(res) : undefined,
        erro: (codigo && ERROS_SHOPEE[codigo]) || "A Shopee não conseguiu processar a consulta.",
      };
    }
    if (res.status === 429) return { ok: false, motivo: "http", status: res.status, erro: ERROS_SHOPEE[10030]!, cotaAte: esperaCota(res) };
    if (!res.ok) return { ok: false, motivo: "http", status: res.status, erro: "A Shopee está indisponível para consultas." };
    if (!d?.data) return { ok: false, motivo: "resposta", status: res.status, erro: "A Shopee enviou uma resposta inesperada." };
    return { ok: true, data: d.data };
  } catch (e) {
    return e instanceof Error && e.name === "TimeoutError"
      ? { ok: false, motivo: "tempo", erro: "A Shopee demorou demais para responder." }
      : { ok: false, motivo: "rede", erro: "Não foi possível conectar à Shopee." };
  }
}

/** Sub-ID: so letras e numeros (o mesmo que a Shopee aceita). */
function limparSub(v: string) {
  return v.replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
}

export async function gerarLinkCurtoShopee(
  originUrl: string,
  cred = credenciaisShopee(),
  subIds: string[] = ["pegaoferta"]
): Promise<{ ok: true; link: string } | { ok: false; erro: string }> {
  if (!cred) return { ok: false, erro: "AppID e Secret da Shopee não configurados." };
  const subs = subIds.map(limparSub).filter(Boolean).slice(0, 5);
  const chaveCache = `${subs.join(",")}|${originUrl}`;
  const emCache = cache.get(chaveCache);
  if (emCache) return { ok: true, link: emCache };

  const query = `mutation{generateShortLink(input:{originUrl:${JSON.stringify(originUrl)},subIds:${JSON.stringify(subs)}}){shortLink}}`;
  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);
  const assinatura = crypto
    .createHash("sha256")
    .update(`${cred.appId}${timestamp}${payload}${cred.secret}`)
    .digest("hex");

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `SHA256 Credential=${cred.appId}, Timestamp=${timestamp}, Signature=${assinatura}`,
      },
      body: payload,
    });
    clearTimeout(t);
    const d = (await res.json().catch(() => ({}))) as {
      data?: { generateShortLink?: { shortLink?: string } };
      errors?: Array<{ message?: string }>;
    };
    const link = d.data?.generateShortLink?.shortLink;
    if (link) {
      if (cache.size > 2000) cache.clear();
      cache.set(chaveCache, link);
      return { ok: true, link };
    }
    return { ok: false, erro: d.errors?.[0]?.message || `Shopee respondeu ${res.status}.` };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com a Shopee." };
  }
}

/** shopId e itemId do link da Shopee: "-i.<loja>.<item>", "/product/<loja>/<item>" ou "/<nome-da-loja>/<loja>/<item>". */
export function idsProdutoShopee(urlStr: string): { shopId: string; itemId: string } | null {
  let url: URL;
  try {
    url = new URL(urlStr);
  } catch {
    return null;
  }
  if (!/(^|\.)shopee\.com\.br$/i.test(url.hostname)) return null;
  const m =
    url.pathname.match(/-i\.(\d{3,15})\.(\d{3,20})(?:[/?#]|$)/) ||
    url.pathname.match(/^\/product\/(\d{3,15})\/(\d{3,20})\/?$/) ||
    url.pathname.match(/^\/[^/]+\/(\d{3,15})\/(\d{3,20})\/?$/);
  return m ? { shopId: m[1], itemId: m[2] } : null;
}

/** Faixa de preco do produto pela Open API (muda com a variacao). null = sem credencial ou a API nao respondeu. */
export async function precoProdutoShopee(urlStr: string): Promise<{ existe: boolean; menor: number; maior: number } | null> {
  const ids = idsProdutoShopee(urlStr);
  const cred = credenciaisShopee();
  if (!ids || !cred) return null;
  const r = await consultaShopee<{ productOfferV2?: { nodes?: Array<{ priceMin?: string; priceMax?: string }> } }>(
    `query{productOfferV2(shopId:${ids.shopId},itemId:${ids.itemId},limit:1){nodes{priceMin priceMax}}}`,
    cred,
    8_000
  );
  if (!r.ok) return null;
  const no = r.data.productOfferV2?.nodes?.[0];
  return { existe: Boolean(no), menor: Number(no?.priceMin) || 0, maior: Number(no?.priceMax) || 0 };
}

/** Foto do produto pela API de afiliados (a pagina da Shopee nao entrega og:image). */
export async function buscarImagemShopee(urlProduto: string): Promise<string> {
  if (!/^https?:\/\//i.test(urlProduto) || detectarLoja(urlProduto) !== "shopee") return "";
  const caminho = new URL(urlProduto).pathname;
  const itemId =
    caminho.match(/(?:\/(?:product|opaanlp)\/\d+\/|-i\.\d+\.)(\d+)\/?$/)?.[1] ||
    caminho.match(/^\/[^/]+\/\d{3,15}\/(\d{3,20})\/?$/)?.[1];
  if (!itemId) return "";
  const r = await consultaShopee<{ productOfferV2?: { nodes?: Array<{ itemId: number | string; imageUrl: string }> } }>(
    `{productOfferV2(itemId:${itemId},limit:1){nodes{itemId imageUrl}}}`,
    undefined,
    6000
  );
  if (!r.ok) return "";
  const foto = r.data.productOfferV2?.nodes?.find((item) => String(item.itemId) === itemId)?.imageUrl;
  return typeof foto === "string" && foto.startsWith("https://") && URL.canParse(foto) ? foto : "";
}

export interface ProdutoShopee {
  itemId: number | string;
  productName?: string;
  priceMin?: string | number;
  priceDiscountRate?: number;
  sales?: number;
  ratingStar?: string | number;
  imageUrl?: string;
  productLink?: string;
}

/**
 * https://affiliate.shopee.com.br/open_api/document
 * productOfferV2: keyword busca pelo nome e sortType 2 ordena por vendas.
 * O link de afiliado sai depois pelo fluxo de sempre (finalizarLinkAfiliado).
 */
export async function buscarProdutosShopee(
  palavras: string,
  { pagina = 1, porPagina = 20, ordem = 2 }: { pagina?: number; porPagina?: number; ordem?: 1 | 2 | 3 | 4 | 5 } = {},
  cred = credenciaisShopee()
): Promise<{ ok: true; produtos: ProdutoShopee[]; temMais: boolean } | { ok: false; erro: string; cotaAte?: number }> {
  const keyword = palavras.trim();
  if (!keyword) return { ok: false, erro: "Informe um termo para a busca." };
  if (![pagina, porPagina].every((n) => Number.isInteger(n) && n >= 1 && n <= 2_147_483_647)) {
    return { ok: false, erro: "A página e o limite precisam ser inteiros positivos válidos." };
  }
  const query = `{productOfferV2(keyword:${JSON.stringify(keyword)},sortType:${ordem},page:${pagina},limit:${porPagina}){nodes{itemId productName priceMin priceDiscountRate sales ratingStar imageUrl productLink} pageInfo{hasNextPage}}}`;
  for (let tentativa = 1; ; tentativa++) {
    const r = await consultaShopee<{
      productOfferV2?: { nodes?: Array<ProdutoShopee | null>; pageInfo?: { hasNextPage?: boolean } };
    }>(query, cred);
    if (r.ok) {
      const oferta = r.data.productOfferV2;
      if (Array.isArray(oferta?.nodes) && typeof oferta.pageInfo?.hasNextPage === "boolean") {
        return { ok: true, produtos: oferta.nodes.filter((node) => node !== null), temMais: oferta.pageInfo.hasNextPage };
      }
      console.warn("[busca] Shopee productOfferV2", { pagina, porPagina, ordem, tentativa, motivo: "resposta" });
      return { ok: false, erro: "A Shopee enviou uma resposta incompleta." };
    }
    console.warn("[busca] Shopee productOfferV2", {
      pagina, porPagina, ordem, tentativa, motivo: r.motivo, status: r.status, codigo: r.codigo,
    });
    if (r.cotaAte) return { ok: false, erro: r.erro, cotaAte: r.cotaAte };
    if (r.codigo !== 10000 || tentativa === 2) return { ok: false, erro: r.erro };
    await esperar(1_000);
  }
}

/**
 * Passo final da troca de link: na Shopee, se tiver API configurada, troca pelo link
 * curto oficial. Se a API falhar, mantem o link com utm_source=an_<id>.
 */
export async function finalizarLinkAfiliado<
  T extends { urlAfiliado: string; loja: LojaDetectada; convertido: boolean },
>(conv: T, urlProduto: string): Promise<T> {
  if (conv.loja !== "shopee" || !credenciaisShopee()) return conv;
  let limpa = urlProduto;
  try {
    const u = new URL(urlProduto);
    for (const p of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "af_siteid", "sp_atk", "xptdk"]) {
      u.searchParams.delete(p);
    }
    limpa = u.toString();
  } catch {
    /* usa como veio */
  }
  const r = await gerarLinkCurtoShopee(limpa);
  return r.ok ? { ...conv, urlAfiliado: r.link, convertido: true } : conv;
}
