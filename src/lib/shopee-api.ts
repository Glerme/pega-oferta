import crypto from "node:crypto";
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

async function consultarShopee<T>(query: string, cred: NonNullable<ReturnType<typeof credenciaisShopee>>) {
  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);
  const assinatura = crypto
    .createHash("sha256")
    .update(`${cred.appId}${timestamp}${payload}${cred.secret}`)
    .digest("hex");

  const res = await fetch(ENDPOINT, {
    method: "POST",
    signal: AbortSignal.timeout(6000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `SHA256 Credential=${cred.appId}, Timestamp=${timestamp}, Signature=${assinatura}`,
    },
    body: payload,
  });
  const d = (await res.json().catch(() => ({}))) as { data?: T; errors?: Array<{ message?: string }> };
  return { ...d, status: res.status };
}

export async function gerarLinkCurtoShopee(
  originUrl: string,
  cred = credenciaisShopee()
): Promise<{ ok: true; link: string } | { ok: false; erro: string }> {
  if (!cred) return { ok: false, erro: "AppID e Secret da Shopee não configurados." };
  const emCache = cache.get(originUrl);
  if (emCache) return { ok: true, link: emCache };

  const query = `mutation{generateShortLink(input:{originUrl:${JSON.stringify(originUrl)},subIds:["pegaoferta"]}){shortLink}}`;
  try {
    const d = await consultarShopee<{ generateShortLink?: { shortLink?: string } }>(query, cred);
    const link = d.data?.generateShortLink?.shortLink;
    if (link) {
      if (cache.size > 2000) cache.clear();
      cache.set(originUrl, link);
      return { ok: true, link };
    }
    return { ok: false, erro: d.errors?.[0]?.message || `Shopee respondeu ${d.status}.` };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com a Shopee." };
  }
}

export async function buscarImagemShopee(urlProduto: string): Promise<string> {
  if (!/^https?:\/\//i.test(urlProduto) || detectarLoja(urlProduto) !== "shopee") return "";
  const caminho = new URL(urlProduto).pathname;
  const itemId = caminho.match(/(?:\/(?:product|opaanlp)\/\d+\/|-i\.\d+\.)(\d+)\/?$/)?.[1];
  if (!itemId) return "";
  const cred = credenciaisShopee();
  if (!cred) return "";

  try {
    const query = `{productOfferV2(itemId:${itemId},limit:1){nodes{itemId imageUrl}}}`;
    const d = await consultarShopee<{ productOfferV2?: { nodes?: Array<{ itemId: number | string; imageUrl: string }> } }>(query, cred);
    const foto = d.data?.productOfferV2?.nodes?.find((item) => String(item.itemId) === itemId)?.imageUrl;
    return typeof foto === "string" && foto.startsWith("https://") && URL.canParse(foto) ? foto : "";
  } catch {
    return "";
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
