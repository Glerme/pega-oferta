import { getDb } from "./db";

/**
 * Foto e titulo de um produto do Mercado Livre pela API oficial, pelo ID MLB do link.
 * Usado quando a pagina responde com o anti-robo (/gz/account-verification): nada de contornar o bloqueio.
 *
 * A API (/items e /products) exige token. A doc oficial so oferece authorization_code + refresh_token,
 * entao o dono autoriza o app uma vez e configura:
 *   MERCADOLIVRE_CLIENT_ID, MERCADOLIVRE_CLIENT_SECRET, MERCADOLIVRE_REFRESH_TOKEN
 * O refresh token gira a cada renovacao: o novo fica salvo em configuracoes (chave ml_oauth).
 */

const API = "https://api.mercadolibre.com";
const CHAVE = "ml_oauth";

export type IdMercadoLivre = { tipo: "item" | "produto"; id: string };

/** ID do anuncio (item) ou do catalogo (produto) no link. Aceita o link escondido no ?go= do anti-robo. */
export function idDoLinkML(url: string): IdMercadoLivre | null {
  let texto = url;
  try {
    texto = decodeURIComponent(url);
  } catch { /* usa o link cru */ }
  const item = texto.match(/[?&#](?:wid|item_id)=(MLB)-?(\d{6,})/i);
  if (item) return { tipo: "item", id: `MLB${item[2]}` };
  const produto = texto.match(/\/p\/(MLB)(\d{6,})/i);
  if (produto) return { tipo: "produto", id: `MLB${produto[2]}` };
  const anuncio = texto.match(/mercadoli(?:vre|bre)\.com(?:\.br)?\/(?:[^?#\s]*\/)?(MLB)-?(\d{6,})/i);
  return anuncio ? { tipo: "item", id: `MLB${anuncio[2]}` } : null;
}

type Tokens = { access_token: string; refresh_token: string; expira_em: number };

function lerTokens(): Tokens | null {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(CHAVE) as { valor: string } | undefined;
  try {
    return row ? (JSON.parse(row.valor) as Tokens) : null;
  } catch {
    return null;
  }
}

/** Tem as chaves do app e um token (salvo ou no ambiente)? Nao fala com a rede. */
export function credenciaisMercadoLivre(): boolean {
  if (!process.env.MERCADOLIVRE_CLIENT_ID?.trim() || !process.env.MERCADOLIVRE_CLIENT_SECRET?.trim()) return false;
  return Boolean(lerTokens()?.refresh_token || process.env.MERCADOLIVRE_REFRESH_TOKEN?.trim());
}

export async function tokenML(): Promise<string> {
  const clientId = process.env.MERCADOLIVRE_CLIENT_ID?.trim();
  const secret = process.env.MERCADOLIVRE_CLIENT_SECRET?.trim();
  if (!clientId || !secret) return "";
  const salvo = lerTokens();
  if (salvo?.access_token && salvo.expira_em > Date.now() + 60_000) return salvo.access_token;
  const refresh = salvo?.refresh_token || process.env.MERCADOLIVRE_REFRESH_TOKEN?.trim();
  if (!refresh) return "";
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: clientId, client_secret: secret, refresh_token: refresh }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return "";
  const j = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!j.access_token) return "";
  const tokens: Tokens = {
    access_token: j.access_token,
    refresh_token: j.refresh_token || refresh,
    expira_em: Date.now() + (Number(j.expires_in) || 21600) * 1000,
  };
  getDb()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(CHAVE, JSON.stringify(tokens));
  return tokens.access_token;
}

/** { imagemUrl, titulo } pela API oficial; vazio se o link nao tem ID, falta token ou a API falha. */
export async function buscarProdutoML(url: string): Promise<{ imagemUrl: string; titulo: string }> {
  const vazio = { imagemUrl: "", titulo: "" };
  const alvo = idDoLinkML(url);
  if (!alvo) return vazio;
  try {
    const token = await tokenML();
    if (!token) return vazio;
    const res = await fetch(`${API}/${alvo.tipo === "item" ? "items" : "products"}/${alvo.id}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return vazio;
    const j = (await res.json()) as {
      title?: string;
      name?: string;
      thumbnail?: string;
      pictures?: Array<{ secure_url?: string; url?: string }>;
    };
    const foto = j.pictures?.[0];
    const imagemUrl = [foto?.secure_url, foto?.url, j.thumbnail].find((u) => u && /^https?:\/\//i.test(u)) || "";
    return { imagemUrl: imagemUrl.replace(/^http:/i, "https:"), titulo: (j.title || j.name || "").trim() };
  } catch {
    return vazio;
  }
}
