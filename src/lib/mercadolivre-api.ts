import { getDb } from "./db";
import { lerTagMercadoLivre } from "./afiliado";

/**
 * Integracao oficial com a API de Desenvolvedores do Mercado Livre (https://api.mercadolibre.com).
 *
 * 1) Foto e titulo de um produto (/items e /products) quando a pagina cai no anti-robo.
 * 2) Busca oficial por termos (GET /sites/MLB/search) com OAuth 2.0.
 *    Observacao importante: o Mercado Livre nao oferece API publica de afiliados; buscas em
 *    /sites/MLB/search exigem OAuth autorizado e podem ser recusadas por PolicyAgent (HTTP 403).
 *    Sem scraping, sem bypass e sem simular sucesso.
 *
 * Credenciais: painel (configuracoes) ou ambiente:
 *   MERCADOLIVRE_CLIENT_ID, MERCADOLIVRE_CLIENT_SECRET, MERCADOLIVRE_REFRESH_TOKEN
 * O refresh token gira a cada renovacao e fica salvo em configuracoes (chave ml_oauth).
 */

const API = "https://api.mercadolibre.com";
const CHAVE = "ml_oauth";

export const REQUISITO_MERCADOLIVRE =
  "Requer credenciais OAuth do Mercado Livre (Client ID, Client Secret e Refresh Token com permissão aprovada para /sites/MLB/search) e tag de afiliado completa (matt_word:matt_tool) em Afiliados.";

export type IdMercadoLivre = { tipo: "item" | "produto"; id: string };

export interface CredenciaisMercadoLivre {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export interface ProdutoMercadoLivre {
  id: string;
  varianteId?: string;
  titulo: string;
  preco: number;
  precoAntigo: number | null;
  desconto: number | null;
  imagem: string;
  urlProduto: string;
  vendas: number | null;
  avaliacao: number | null;
}

export type ResultadoBuscaMercadoLivre =
  | { ok: true; produtos: ProdutoMercadoLivre[]; temMais: boolean }
  | {
      ok: false;
      motivo: "credenciais" | "autenticacao" | "policy_agent" | "cota" | "http" | "resposta" | "tempo" | "rede" | "validacao";
      status?: number;
      erro: string;
    };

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

function lerCfg(chave: string): string {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined;
  return (row?.valor || "").trim();
}

function gravarCfg(chave: string, valor: string) {
  getDb()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(chave, valor);
}

function lerTokens(): Tokens | null {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(CHAVE) as { valor: string } | undefined;
  try {
    return row ? (JSON.parse(row.valor) as Tokens) : null;
  } catch {
    return null;
  }
}

export function credenciaisMercadoLivre(): CredenciaisMercadoLivre | null {
  const salvo = lerTokens();
  const idPainel = lerCfg("ml_api_client_id");
  const secPainel = lerCfg("ml_api_client_secret");
  const refPainel = salvo?.refresh_token || lerCfg("ml_api_refresh_token");
  if (idPainel && secPainel && refPainel) {
    return { clientId: idPainel, clientSecret: secPainel, refreshToken: refPainel };
  }
  const clientId = (process.env.MERCADOLIVRE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.MERCADOLIVRE_CLIENT_SECRET || "").trim();
  const refreshToken = salvo?.refresh_token || (process.env.MERCADOLIVRE_REFRESH_TOKEN || "").trim();
  if (!clientId || !clientSecret || !refreshToken) return null;
  return { clientId, clientSecret, refreshToken };
}

/** O que a tela pode ver: nunca devolve Client Secret nem tokens. */
export function statusMercadoLivreApi(): { configurado: boolean; client_id: string; origem: "painel" | "ambiente" | "" } {
  const cred = credenciaisMercadoLivre();
  const doPainel = Boolean(lerCfg("ml_api_client_id") && lerCfg("ml_api_client_secret"));
  return {
    configurado: Boolean(cred),
    client_id: lerCfg("ml_api_client_id") || (cred && !doPainel ? cred.clientId : ""),
    origem: cred ? (doPainel ? "painel" : "ambiente") : "",
  };
}

export function salvarCredenciaisMercadoLivre(clientId: string, clientSecret?: string, refreshToken?: string) {
  const id = clientId.trim();
  gravarCfg("ml_api_client_id", id);
  if (clientSecret !== undefined && clientSecret.trim()) gravarCfg("ml_api_client_secret", clientSecret.trim());
  if (refreshToken !== undefined && refreshToken.trim()) {
    gravarCfg("ml_api_refresh_token", refreshToken.trim());
    getDb().prepare("DELETE FROM configuracoes WHERE chave = ?").run(CHAVE);
  }
  if (!id) {
    gravarCfg("ml_api_client_secret", "");
    gravarCfg("ml_api_refresh_token", "");
    getDb().prepare("DELETE FROM configuracoes WHERE chave = ?").run(CHAVE);
  }
}

export function disponibilidadeMercadoLivre(tagMl?: string | null): { disponivel: boolean; motivo: string; requisito: string } {
  const cred = credenciaisMercadoLivre();
  const tag = lerTagMercadoLivre(tagMl);
  if (!cred && !tag.completa) {
    return {
      disponivel: false,
      motivo: "Sem credenciais OAuth do Mercado Livre e sem tag completa (matt_word:matt_tool).",
      requisito: REQUISITO_MERCADOLIVRE,
    };
  }
  if (!cred) {
    return {
      disponivel: false,
      motivo: "Integração OAuth do Mercado Livre não configurada.",
      requisito: REQUISITO_MERCADOLIVRE,
    };
  }
  if (!tag.completa) {
    return {
      disponivel: false,
      motivo: "Tag de afiliado do Mercado Livre incompleta (precisa de matt_word e matt_tool).",
      requisito: REQUISITO_MERCADOLIVRE,
    };
  }
  return { disponivel: true, motivo: "", requisito: REQUISITO_MERCADOLIVRE };
}

async function tokenML(cred = credenciaisMercadoLivre()): Promise<string> {
  if (!cred) return "";
  const salvo = lerTokens();
  if (salvo?.access_token && salvo.expira_em > Date.now() + 60_000) return salvo.access_token;
  const refresh = salvo?.refresh_token || cred.refreshToken;
  if (!refresh) return "";
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: cred.clientId,
      client_secret: cred.clientSecret,
      refresh_token: refresh,
    }),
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
  gravarCfg(CHAVE, JSON.stringify(tokens));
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

interface ResultadoItemML {
  id?: string;
  variation_id?: number | string;
  title?: string;
  price?: number | string | null;
  original_price?: number | string | null;
  permalink?: string;
  thumbnail?: string;
  sold_quantity?: number | string | null;
  reviews?: { rating_average?: number | string | null };
}

function numeroPositivo(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function mapearResultadoML(r: ResultadoItemML): ProdutoMercadoLivre | null {
  const id = String(r.id || "").trim().toUpperCase();
  const permalink = String(r.permalink || "").trim();
  if (!/^MLB\d{6,}$/.test(id) || !/^https?:\/\/.*mercadoli[vb]re\.com/i.test(permalink)) return null;
  const preco = numeroPositivo(r.price);
  const original = numeroPositivo(r.original_price);
  const precoAntigo = original > preco && preco > 0 ? original : null;
  const desconto = precoAntigo && preco > 0 ? Math.min(99, Math.round(((precoAntigo - preco) / precoAntigo) * 100)) : null;
  const thumb = String(r.thumbnail || "").trim().replace(/^http:/i, "https:");
  const imagem = /^https:\/\//i.test(thumb) ? thumb : "";
  const vendasNum = r.sold_quantity !== undefined && r.sold_quantity !== null ? Number(r.sold_quantity) : NaN;
  const vendas = Number.isFinite(vendasNum) && vendasNum >= 0 ? Math.round(vendasNum) : null;
  const avNum = r.reviews?.rating_average !== undefined && r.reviews?.rating_average !== null ? Number(r.reviews.rating_average) : NaN;
  const avaliacao = Number.isFinite(avNum) && avNum > 0 && avNum <= 5 ? Math.round(avNum * 10) / 10 : null;
  const varianteId = r.variation_id !== undefined && r.variation_id !== null && String(r.variation_id).trim()
    ? String(r.variation_id).trim()
    : undefined;
  return {
    id,
    varianteId,
    titulo: String(r.title || "").trim(),
    preco,
    precoAntigo,
    desconto,
    imagem,
    urlProduto: permalink,
    vendas,
    avaliacao,
  };
}

/**
 * Busca oficial por termos na API do Mercado Livre (GET /sites/MLB/search) via OAuth 2.0.
 * Nao faz scraping, nao tenta bypass de PolicyAgent e isola falhas por loja.
 */
export async function buscarProdutosMercadoLivre(
  palavras: string,
  opcoes: { pagina?: number; porPagina?: number } = {},
  cred = credenciaisMercadoLivre()
): Promise<ResultadoBuscaMercadoLivre> {
  const keyword = palavras.trim();
  if (!keyword) return { ok: false, motivo: "validacao", erro: "Informe um termo para a busca no Mercado Livre." };
  const pagina = opcoes.pagina ?? 1;
  const porPagina = opcoes.porPagina ?? 20;
  if (!Number.isInteger(pagina) || pagina < 1 || !Number.isInteger(porPagina) || porPagina < 1 || porPagina > 50) {
    return { ok: false, motivo: "validacao", erro: "Página e limite do Mercado Livre precisam ser inteiros válidos (1 a 50 por página)." };
  }
  if (!cred) {
    return {
      ok: false,
      motivo: "credenciais",
      erro: "Integração OAuth do Mercado Livre não configurada (Client ID, Client Secret e Refresh Token).",
    };
  }

  let token = "";
  try {
    token = await tokenML(cred);
  } catch (e) {
    const motivo = e instanceof Error && e.name === "TimeoutError" ? "tempo" : "rede";
    console.warn("[busca] Mercado Livre OAuth", { pagina, porPagina, motivo });
    return motivo === "tempo"
      ? { ok: false, motivo: "tempo", erro: "O Mercado Livre demorou demais para renovar o token OAuth." }
      : { ok: false, motivo: "rede", erro: "Não foi possível conectar ao OAuth do Mercado Livre." };
  }
  if (!token) {
    return {
      ok: false,
      motivo: "autenticacao",
      status: 401,
      erro: "Não foi possível obter um token OAuth válido do Mercado Livre. Reautorize o aplicativo.",
    };
  }

  const offset = (pagina - 1) * porPagina;
  const url = `${API}/sites/MLB/search?${new URLSearchParams({
    q: keyword,
    limit: String(porPagina),
    offset: String(offset),
  }).toString()}`;

  try {
    const res = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "User-Agent": "pega-oferta/1.4 (busca-oficial)",
      },
    });
    const dados = (await res.json().catch(() => null)) as {
      results?: Array<ResultadoItemML | null>;
      paging?: { total?: number; offset?: number; limit?: number };
      code?: string;
      blocked_by?: string;
      error?: string;
    } | null;

    if (res.status === 403) {
      const policy =
        dados?.blocked_by === "PolicyAgent" ||
        dados?.code === "PA_UNAUTHORIZED_RESULT_FROM_POLICIES" ||
        dados?.error === "forbidden";
      console.warn("[busca] Mercado Livre /sites/MLB/search", {
        pagina,
        porPagina,
        motivo: "policy_agent",
        status: 403,
        policy,
      });
      return {
        ok: false,
        motivo: "policy_agent",
        status: 403,
        erro: "O Mercado Livre bloqueou a busca oficial neste app (403 PolicyAgent). O Mercado Livre não oferece API pública de afiliados e restringe /sites/MLB/search a apps com permissão aprovada.",
      };
    }
    if (res.status === 401) {
      console.warn("[busca] Mercado Livre /sites/MLB/search", { pagina, porPagina, motivo: "autenticacao", status: 401 });
      return {
        ok: false,
        motivo: "autenticacao",
        status: 401,
        erro: "Token OAuth do Mercado Livre inválido ou expirado. Reautorize o aplicativo.",
      };
    }
    if (res.status === 429) {
      console.warn("[busca] Mercado Livre /sites/MLB/search", { pagina, porPagina, motivo: "cota", status: 429 });
      return {
        ok: false,
        motivo: "cota",
        status: 429,
        erro: "Limite de requisições da API do Mercado Livre atingido (429). Aguarde a próxima rodada.",
      };
    }
    if (!res.ok) {
      console.warn("[busca] Mercado Livre /sites/MLB/search", { pagina, porPagina, motivo: "http", status: res.status });
      return { ok: false, motivo: "http", status: res.status, erro: "A API oficial do Mercado Livre está indisponível para consultas." };
    }
    if (!dados || !Array.isArray(dados.results)) {
      console.warn("[busca] Mercado Livre /sites/MLB/search", { pagina, porPagina, motivo: "resposta", status: res.status });
      return { ok: false, motivo: "resposta", status: res.status, erro: "O Mercado Livre enviou uma resposta inesperada." };
    }

    const produtos = dados.results
      .map((item) => (item ? mapearResultadoML(item) : null))
      .filter((p): p is ProdutoMercadoLivre => Boolean(p));
    const total = Number(dados.paging?.total);
    const temMais = Number.isFinite(total) && total > 0 ? offset + dados.results.length < total : dados.results.length >= porPagina;
    return { ok: true, produtos, temMais };
  } catch (e) {
    const motivo = e instanceof Error && e.name === "TimeoutError" ? "tempo" : "rede";
    console.warn("[busca] Mercado Livre /sites/MLB/search", { pagina, porPagina, motivo });
    return motivo === "tempo"
      ? { ok: false, motivo: "tempo", erro: "O Mercado Livre demorou demais para responder." }
      : { ok: false, motivo: "rede", erro: "Não foi possível conectar à API do Mercado Livre." };
  }
}
