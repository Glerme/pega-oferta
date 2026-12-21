import { getDb } from "./db";
import { tagValida } from "./afiliado";
import { esperaCota } from "./espera-cota";
import type { ResultadoLoja } from "./busca-mercadolivre";

/**
 * Busca ativa na Amazon Brasil pela Creators API (a PA-API 5 foi desligada). OAuth 2.0
 * client_credentials; sem SDK em zip, so HTTP documentado. Conta Associates com vendas qualificadas
 * e credencial gerada na Associates Central: sem isso a loja fica indisponivel.
 * Docs: https://affiliate-program.amazon.com/creatorsapi/docs/en-us/get-started/using-curl
 *       https://affiliate-program.amazon.com/creatorsapi/docs/en-us/api-reference/operations/search-items
 * Env: AMAZON_CREATORS_CLIENT_ID, AMAZON_CREATORS_CLIENT_SECRET e a tag (AMAZON_CREATORS_PARTNER_TAG ou a da marca).
 */

const MARKETPLACE = "www.amazon.com.br";
// Brasil fica na regiao NA (credencial v3.1)
const TOKEN_URL = "https://api.amazon.com/auth/o2/token";
const API_URL = "https://creatorsapi.amazon/catalog/v1/searchItems";
export const ITENS_POR_PAGINA_AMAZON = 10;

export interface ProdutoAmazon {
  asin?: string;
  detailPageURL?: string;
  images?: { primary?: { large?: { url?: string }; medium?: { url?: string } } };
  itemInfo?: { title?: { displayValue?: string } };
  offersV2?: {
    listings?: Array<{
      price?: {
        money?: { amount?: number };
        savingBasis?: { money?: { amount?: number } };
        savings?: { percentage?: number };
      };
    }>;
  };
}

function tagParceiro(): string {
  const env = tagValida(process.env.AMAZON_CREATORS_PARTNER_TAG);
  if (env) return env;
  const m = getDb().prepare("SELECT amazon_tag FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as { amazon_tag?: string } | undefined;
  return tagValida(m?.amazon_tag);
}

export function credenciaisAmazon(): { id: string; secret: string; tag: string } | null {
  const id = (process.env.AMAZON_CREATORS_CLIENT_ID || "").trim();
  const secret = (process.env.AMAZON_CREATORS_CLIENT_SECRET || "").trim();
  const tag = tagParceiro();
  return id && secret && tag ? { id, secret, tag } : null;
}

let token: { valor: string; expira: number } | null = null;

async function tokenAmazon(cred: { id: string; secret: string }): Promise<string> {
  if (token && token.expira > Date.now() + 60_000) return token.valor;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials", client_id: cred.id, client_secret: cred.secret, scope: "creatorsapi::default" }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw Object.assign(new Error("token"), { status: res.status, res });
  const j = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!j.access_token) throw Object.assign(new Error("token"), { status: 502 });
  token = { valor: j.access_token, expira: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return token.valor;
}

export async function buscarProdutosAmazon(
  termo: string,
  { pagina = 1 }: { pagina?: number } = {}
): Promise<ResultadoLoja<ProdutoAmazon>> {
  const cred = credenciaisAmazon();
  if (!cred) return { ok: false, motivo: "sem_credencial", erro: "Sem credenciais da Creators API da Amazon." };
  try {
    const bearer = await tokenAmazon(cred);
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json", "x-marketplace": MARKETPLACE },
      body: JSON.stringify({
        keywords: termo,
        partnerTag: cred.tag,
        marketplace: MARKETPLACE,
        itemCount: ITENS_POR_PAGINA_AMAZON,
        itemPage: pagina,
        resources: ["images.primary.large", "itemInfo.title", "offersV2.listings.price"],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429) return { ok: false, motivo: "cota", erro: "A Amazon atingiu o limite de consultas.", cotaAte: esperaCota(res) };
    if (res.status === 401 || res.status === 403) {
      token = null;
      return { ok: false, motivo: "sem_acesso", erro: "A Amazon recusou o acesso à Creators API." };
    }
    if (!res.ok) return { ok: false, motivo: "erro_api", erro: "A Amazon está indisponível para consultas." };
    const j = (await res.json().catch(() => null)) as { searchResult?: { items?: ProdutoAmazon[] } } | null;
    const itens = j?.searchResult?.items;
    if (!Array.isArray(itens)) return { ok: false, motivo: "erro_api", erro: "A Amazon enviou uma resposta inesperada." };
    return { ok: true, produtos: itens, temMais: itens.length >= ITENS_POR_PAGINA_AMAZON };
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 429) return { ok: false, motivo: "cota", erro: "A Amazon atingiu o limite de consultas.", cotaAte: esperaCota((e as { res: Response }).res) };
    if (status === 400 || status === 401 || status === 403) return { ok: false, motivo: "sem_acesso", erro: "A Amazon recusou as credenciais da Creators API." };
    return { ok: false, motivo: "erro_api", erro: "Não foi possível consultar a Amazon." };
  }
}
