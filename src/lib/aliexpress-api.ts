import { esperaCota } from "./espera-cota";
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
): Promise<{ ok: true; produtos: ProdutoAliExpress[] } | { ok: false; erro: string; cotaAte?: number }> {
  if (!cred) return { ok: false, erro: "Configure a App Key e o Secret em Afiliados." };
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
  function falha(erro: string, motivo: string, status?: number, codigo?: unknown) {
    // A API pode ecoar dados da requisição nas mensagens. Só registramos códigos numéricos.
    const codigoNumerico = /^\d{1,6}$/.test(String(codigo)) ? Number(codigo) : undefined;
    console.warn("[busca] AliExpress affiliate.product.query", {
      pagina: params.page_no, porPagina: params.page_size, motivo, status, codigo: codigoNumerico,
    });
    return { ok: false as const, erro };
  }
  params.sign = assinarAliExpress(params, cred.secret);
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
      body: new URLSearchParams(params).toString(),
    });
    if (res.status === 429) return { ok: false, erro: "O AliExpress atingiu o limite de consultas.", cotaAte: esperaCota(res) };
    const d = (await res.json().catch(() => null)) as {
      error_response?: { code?: string | number };
      code?: string | number;
      aliexpress_affiliate_product_query_response?: {
        resp_result?: {
          resp_code?: number;
          result?: { products?: { product?: ProdutoAliExpress[] } };
        };
      };
    } | null;
    const codigo = d?.error_response?.code ?? d?.code;
    if (d?.error_response || (codigo != null && String(codigo) !== "0")) {
      const erro = String(codigo) === "15" || codigo === "InvalidSignature"
        ? "O AliExpress recusou a assinatura. Confira as credenciais em Afiliados."
        : "O AliExpress não conseguiu processar a consulta.";
      return falha(erro, "api", res.status, codigo);
    }
    if (!res.ok) return falha("O AliExpress está indisponível para consultas.", "http", res.status);
    const r = d?.aliexpress_affiliate_product_query_response?.resp_result;
    if (!r) return falha("O AliExpress enviou uma resposta inesperada.", "resposta", res.status);
    // 405 = nenhum produto para essa busca: nao e erro
    if (r.resp_code === 405) return { ok: true, produtos: [] };
    if (r.resp_code !== 200) return falha("O AliExpress não conseguiu processar a consulta.", "api", res.status, r.resp_code);
    const produtos = r.result?.products?.product ?? [];
    if (!Array.isArray(produtos)) return falha("O AliExpress enviou uma resposta inesperada.", "resposta", res.status);
    return { ok: true, produtos };
  } catch (e) {
    return e instanceof Error && e.name === "TimeoutError"
      ? falha("O AliExpress demorou demais para responder.", "tempo")
      : falha("Não foi possível conectar ao AliExpress.", "rede");
  }
}
