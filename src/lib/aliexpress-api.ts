import crypto from "node:crypto";
import { getDb } from "./db";

/**
 * AliExpress Affiliate API (Open Platform). Usada pela Busca por termos.
 * Credenciais: salvas pelo painel (Afiliados) ou ALIEXPRESS_APP_KEY / ALIEXPRESS_APP_SECRET.
 */
const ENDPOINT = "https://api-sg.aliexpress.com/sync";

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

export function credenciaisAliExpress(): { appKey: string; secret: string } | null {
  const appKey = lerCfg("aliexpress_api_app_key");
  const secret = lerCfg("aliexpress_api_secret");
  if (appKey && secret) return { appKey, secret };
  const envKey = (process.env.ALIEXPRESS_APP_KEY || "").trim();
  const envSecret = (process.env.ALIEXPRESS_APP_SECRET || "").trim();
  return envKey && envSecret ? { appKey: envKey, secret: envSecret } : null;
}

/** O que a tela pode ver: nunca devolve a Secret. */
export function statusAliExpressApi(): { configurado: boolean; app_key: string; origem: "painel" | "ambiente" | "" } {
  const cred = credenciaisAliExpress();
  const doPainel = Boolean(lerCfg("aliexpress_api_app_key") && lerCfg("aliexpress_api_secret"));
  return {
    configurado: Boolean(cred),
    app_key: lerCfg("aliexpress_api_app_key") || (cred && !doPainel ? cred.appKey : ""),
    origem: cred ? (doPainel ? "painel" : "ambiente") : "",
  };
}

export function salvarCredenciaisAliExpress(appKey: string, secret?: string) {
  gravarCfg("aliexpress_api_app_key", appKey.trim());
  // Secret vazia mantem a atual (a tela nao recebe a Secret de volta)
  if (secret !== undefined && secret.trim()) gravarCfg("aliexpress_api_secret", secret.trim());
  if (!appKey.trim()) gravarCfg("aliexpress_api_secret", "");
}

/** sign_method sha256: HMAC-SHA256 (App Secret) sobre chave+valor dos parametros em ordem, hex maiusculo. */
export function assinarAliExpress(params: Record<string, string>, secret: string): string {
  const base = Object.keys(params)
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join("");
  return crypto.createHmac("sha256", secret).update(base, "utf8").digest("hex").toUpperCase();
}

export interface ProdutoAliExpress {
  product_id?: number | string;
  product_title?: string;
  product_main_image_url?: string;
  product_detail_url?: string;
  promotion_link?: string;
  target_sale_price?: string | number;
  target_original_price?: string | number;
  discount?: string;
  lastest_volume?: number | string;
  evaluate_rate?: string;
}

/** Uma pagina do aliexpress.affiliate.product.query (BRL, PT, entrega no Brasil). */
export async function buscarProdutosAliExpress(
  palavras: string,
  opcoes: { pagina?: number; porPagina?: number; ordem?: string } = {},
  cred = credenciaisAliExpress()
): Promise<{ ok: true; produtos: ProdutoAliExpress[] } | { ok: false; erro: string }> {
  if (!cred) return { ok: false, erro: "App Key e Secret do AliExpress não configurados." };
  const params: Record<string, string> = {
    app_key: cred.appKey,
    method: "aliexpress.affiliate.product.query",
    sign_method: "sha256",
    timestamp: String(Date.now()),
    keywords: palavras,
    target_currency: "BRL",
    target_language: "PT",
    ship_to_country: "BR",
    page_no: String(opcoes.pagina || 1),
    page_size: String(opcoes.porPagina || 20),
    sort: opcoes.ordem || "LAST_VOLUME_DESC",
  };
  params.sign = assinarAliExpress(params, cred.secret);
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
      body: new URLSearchParams(params).toString(),
    });
    const d = (await res.json().catch(() => ({}))) as {
      error_response?: { code?: string | number; msg?: string; sub_msg?: string };
      code?: string;
      message?: string;
      aliexpress_affiliate_product_query_response?: {
        resp_result?: {
          resp_code?: number;
          resp_msg?: string;
          result?: { products?: { product?: ProdutoAliExpress[] } };
        };
      };
    };
    if (d.error_response) {
      return { ok: false, erro: `AliExpress: ${d.error_response.sub_msg || d.error_response.msg || d.error_response.code}` };
    }
    // Formato novo da plataforma: { code, message } quando falha antes de chegar no metodo
    if (d.code && d.code !== "0") return { ok: false, erro: `AliExpress: ${d.message || d.code}` };
    const r = d.aliexpress_affiliate_product_query_response?.resp_result;
    if (!res.ok || !r) return { ok: false, erro: `AliExpress respondeu ${res.status}.` };
    // 405 = nenhum produto para essa busca: nao e erro
    if (r.resp_code === 405) return { ok: true, produtos: [] };
    if (r.resp_code !== 200) return { ok: false, erro: `AliExpress: ${r.resp_msg || r.resp_code}` };
    return { ok: true, produtos: r.result?.products?.product || [] };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com o AliExpress." };
  }
}
