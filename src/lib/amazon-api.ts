import { getDb } from "./db";
import { tagValida } from "./afiliado";

/**
 * Amazon Creators API (Brasil — www.amazon.com.br).
 * Substitui a PA-API 5.0 (descontinuada em maio/2026).
 *
 * Politicas oficiais obrigatorias (Associates / Creators API License Agreement):
 * - OAuth 2.0 via Login with Amazon (LwA, versao 3.1 NA/BR: https://api.amazon.com/auth/o2/token).
 * - Exige conta Amazon Associados Brasil ativa com pelo menos 10 vendas qualificadas nos ultimos 30 dias
 *   e tag de associado valida (partnerTag, ex.: seucanal-20).
 * - Cota inicial: 1 req/s (TPS) e 8.640 req/dia (TPD); maximo de 10 itens por pagina.
 * - Proibido armazenar historico de precos (cache maximo de 24h) e proibido salvar imagens localmente.
 * - Link deve apontar direto para a Amazon com a tag do associado (sem encurtador/redirecionador proprio).
 */

const ENDPOINT_CATALOGO = "https://creatorsapi.amazon/catalog/v1/searchItems";
const MARKETPLACE_BR = "www.amazon.com.br";
const ESCOPO_CREATORS = "creatorsapi::default";

const ENDPOINTS_TOKEN: Record<string, string> = {
  "3.1": "https://api.amazon.com/auth/o2/token",
  "3.2": "https://api.amazon.co.uk/auth/o2/token",
  "3.3": "https://api.amazon.co.jp/auth/o2/token",
};

export const POLITICA_AMAZON = {
  permiteHistoricoPreco: false,
  permiteArmazenarImagemLocal: false,
  exigeLinkDireto: true,
  maxPorPagina: 10,
  maxPaginas: 10,
} as const;

export const REQUISITO_AMAZON =
  "Requer credenciais da Amazon Creators API (Credential ID e Secret), tag de Associado (-20) e conta Amazon Associados Brasil ativa com pelo menos 10 vendas qualificadas nos últimos 30 dias (a PA-API 5.0 foi descontinuada).";

export interface CredenciaisAmazon {
  credentialId: string;
  credentialSecret: string;
  version: "3.1" | "3.2" | "3.3";
}

export interface DisponibilidadeLoja {
  disponivel: boolean;
  motivo: string;
  requisito: string;
}

export interface ProdutoAmazon {
  asin: string;
  titulo: string;
  preco: number;
  precoAntigo: number | null;
  desconto: number | null;
  imagem: string;
  urlProduto: string;
  urlAfiliado: string;
  avaliacao: number | null;
  totalAvaliacoes: number | null;
}

export type ResultadoBuscaAmazon =
  | { ok: true; produtos: ProdutoAmazon[]; temMais: boolean }
  | { ok: false; motivo: "credenciais" | "permissao" | "cota" | "http" | "resposta" | "tempo" | "rede" | "validacao"; status?: number; erro: string };

type CacheToken = { chave: string; token: string; expiraEm: number };
let cacheToken: CacheToken | null = null;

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

function normalizarVersao(v: string): "3.1" | "3.2" | "3.3" {
  return v === "3.2" || v === "3.3" ? v : "3.1";
}

export function credenciaisAmazon(): CredenciaisAmazon | null {
  const idPainel = lerCfg("amazon_creators_credential_id");
  const secPainel = lerCfg("amazon_creators_credential_secret");
  if (idPainel && secPainel) {
    return {
      credentialId: idPainel,
      credentialSecret: secPainel,
      version: normalizarVersao(lerCfg("amazon_creators_version")),
    };
  }
  const envId = (process.env.AMAZON_CREATORS_CREDENTIAL_ID || "").trim();
  const envSec = (process.env.AMAZON_CREATORS_CREDENTIAL_SECRET || "").trim();
  if (!envId || !envSec) return null;
  return {
    credentialId: envId,
    credentialSecret: envSec,
    version: normalizarVersao((process.env.AMAZON_CREATORS_VERSION || "").trim()),
  };
}

/** O que a tela pode ver: nunca devolve a Secret nem o access_token. */
export function statusAmazonApi(): {
  configurado: boolean;
  credential_id: string;
  version: "3.1" | "3.2" | "3.3";
  origem: "painel" | "ambiente" | "";
} {
  const cred = credenciaisAmazon();
  const doPainel = Boolean(lerCfg("amazon_creators_credential_id") && lerCfg("amazon_creators_credential_secret"));
  return {
    configurado: Boolean(cred),
    credential_id: lerCfg("amazon_creators_credential_id") || (cred && !doPainel ? cred.credentialId : ""),
    version: cred?.version || "3.1",
    origem: cred ? (doPainel ? "painel" : "ambiente") : "",
  };
}

export function salvarCredenciaisAmazon(credentialId: string, credentialSecret?: string, version?: string) {
  const id = credentialId.trim();
  gravarCfg("amazon_creators_credential_id", id);
  if (credentialSecret !== undefined && credentialSecret.trim()) {
    gravarCfg("amazon_creators_credential_secret", credentialSecret.trim());
  }
  if (version !== undefined) {
    gravarCfg("amazon_creators_version", normalizarVersao(version.trim()));
  }
  if (!id) {
    gravarCfg("amazon_creators_credential_secret", "");
  }
  cacheToken = null;
}

export function limparCacheTokenAmazon() {
  cacheToken = null;
}

export function disponibilidadeAmazon(partnerTag?: string | null): DisponibilidadeLoja {
  const cred = credenciaisAmazon();
  const tag = tagValida(partnerTag);
  if (!cred && !tag) {
    return {
      disponivel: false,
      motivo: "Sem credenciais da Creators API e sem tag de Associado Amazon.",
      requisito: REQUISITO_AMAZON,
    };
  }
  if (!cred) {
    return {
      disponivel: false,
      motivo: "Credenciais da Amazon Creators API não configuradas.",
      requisito: REQUISITO_AMAZON,
    };
  }
  if (!tag) {
    return {
      disponivel: false,
      motivo: "Tag de Associado Amazon (-20) não configurada em Afiliados.",
      requisito: REQUISITO_AMAZON,
    };
  }
  return { disponivel: true, motivo: "", requisito: REQUISITO_AMAZON };
}

/** Monta link direto oficial da Amazon Brasil com a tag do associado (sem redirecionador proprio). */
export function linkDiretoAmazon(asin: string, partnerTag: string): string {
  const limpo = asin.trim().toUpperCase();
  const tag = tagValida(partnerTag);
  if (!/^[A-Z0-9]{10}$/.test(limpo) || !tag) return "";
  return `https://${MARKETPLACE_BR}/dp/${limpo}?tag=${encodeURIComponent(tag)}`;
}

async function obterTokenAmazon(
  cred: CredenciaisAmazon,
  tempoMs = 10_000
): Promise<{ ok: true; token: string } | { ok: false; motivo: "permissao" | "cota" | "http" | "resposta" | "tempo" | "rede"; status?: number; erro: string }> {
  const chave = `${cred.version}:${cred.credentialId}`;
  if (cacheToken && cacheToken.chave === chave && cacheToken.expiraEm > Date.now() + 60_000) {
    return { ok: true, token: cacheToken.token };
  }
  const urlToken = ENDPOINTS_TOKEN[cred.version] || ENDPOINTS_TOKEN["3.1"];
  try {
    const res = await fetch(urlToken, {
      method: "POST",
      signal: AbortSignal.timeout(tempoMs),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: cred.credentialId,
        client_secret: cred.credentialSecret,
        scope: ESCOPO_CREATORS,
      }).toString(),
    });
    const dados = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        motivo: "permissao",
        status: res.status,
        erro: "Amazon Creators API recusou a autenticação OAuth. Confira Credential ID, Credential Secret e elegibilidade da conta.",
      };
    }
    if (res.status === 429) {
      return {
        ok: false,
        motivo: "cota",
        status: 429,
        erro: "Limite de autenticação da Amazon atingido. Aguarde antes de tentar novamente.",
      };
    }
    if (!res.ok) {
      return { ok: false, motivo: "http", status: res.status, erro: "Amazon OAuth está indisponível no momento." };
    }
    const token = typeof dados?.access_token === "string" ? dados.access_token.trim() : "";
    if (!token) {
      return { ok: false, motivo: "resposta", status: res.status, erro: "Amazon OAuth retornou uma resposta inesperada." };
    }
    const expiraSeg = Number(dados?.expires_in);
    const validadeMs = (Number.isFinite(expiraSeg) && expiraSeg > 60 ? expiraSeg : 3600) * 1000;
    cacheToken = { chave, token, expiraEm: Date.now() + validadeMs };
    return { ok: true, token };
  } catch (e) {
    return e instanceof Error && e.name === "TimeoutError"
      ? { ok: false, motivo: "tempo", erro: "Amazon OAuth demorou demais para responder." }
      : { ok: false, motivo: "rede", erro: "Não foi possível conectar ao servidor OAuth da Amazon." };
  }
}

interface AmazonListingV2 {
  isBuyBoxWinner?: boolean;
  price?: {
    money?: { amount?: number | string };
    savingBasis?: { money?: { amount?: number | string } };
    savings?: { percentage?: number | string };
  };
}

interface AmazonItemResposta {
  asin?: string;
  detailPageURL?: string;
  itemInfo?: { title?: { displayValue?: string } };
  images?: {
    primary?: {
      large?: { url?: string };
      medium?: { url?: string };
    };
  };
  offersV2?: { listings?: AmazonListingV2[] };
  customerReviews?: { starRating?: { value?: number | string }; count?: number | string };
}

function numeroPositivo(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function mapearItemAmazon(item: AmazonItemResposta, partnerTag: string): ProdutoAmazon | null {
  const asin = String(item.asin || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(asin)) return null;
  const titulo = String(item.itemInfo?.title?.displayValue || "").trim();
  const listings = Array.isArray(item.offersV2?.listings) ? item.offersV2.listings : [];
  const principal = listings.find((l) => l?.isBuyBoxWinner) || listings[0];
  const preco = numeroPositivo(principal?.price?.money?.amount);
  const basis = numeroPositivo(principal?.price?.savingBasis?.money?.amount);
  const precoAntigo = basis > preco && preco > 0 ? basis : null;
  const pctInformado = numeroPositivo(principal?.price?.savings?.percentage);
  const desconto =
    pctInformado > 0
      ? Math.min(99, Math.round(pctInformado))
      : precoAntigo && preco > 0
        ? Math.min(99, Math.round(((precoAntigo - preco) / precoAntigo) * 100))
        : null;
  const imagemBruta = item.images?.primary?.large?.url || item.images?.primary?.medium?.url || "";
  const imagem = /^https:\/\//i.test(imagemBruta) ? imagemBruta : "";
  const urlProduto = `https://${MARKETPLACE_BR}/dp/${asin}`;
  const urlAfiliado = linkDiretoAmazon(asin, partnerTag);
  const avaliacaoNum = Number(item.customerReviews?.starRating?.value);
  const avaliacao = Number.isFinite(avaliacaoNum) && avaliacaoNum > 0 && avaliacaoNum <= 5 ? avaliacaoNum : null;
  const totalAv = Number(item.customerReviews?.count);
  const totalAvaliacoes = Number.isFinite(totalAv) && totalAv >= 0 ? Math.round(totalAv) : null;
  return {
    asin,
    titulo,
    preco,
    precoAntigo,
    desconto,
    imagem,
    urlProduto,
    urlAfiliado,
    avaliacao,
    totalAvaliacoes,
  };
}

/**
 * Busca oficial por palavras-chave na Amazon Creators API (Brasil).
 * - Nunca persiste precos em historico_precos (politica Amazon).
 * - Sempre usa link direto amazon.com.br/dp/<ASIN>?tag=<partnerTag>.
 */
export async function buscarProdutosAmazon(
  palavras: string,
  opcoes: { pagina?: number; porPagina?: number; partnerTag?: string } = {},
  cred = credenciaisAmazon()
): Promise<ResultadoBuscaAmazon> {
  const keyword = palavras.trim();
  if (!keyword) return { ok: false, motivo: "validacao", erro: "Informe um termo para a busca na Amazon." };
  const partnerTag = tagValida(opcoes.partnerTag);
  if (!cred || !partnerTag) {
    return { ok: false, motivo: "credenciais", erro: disponibilidadeAmazon(partnerTag).motivo };
  }
  const pagina = opcoes.pagina ?? 1;
  const porPaginaSolicitado = opcoes.porPagina ?? POLITICA_AMAZON.maxPorPagina;
  if (!Number.isInteger(pagina) || pagina < 1 || pagina > POLITICA_AMAZON.maxPaginas) {
    return { ok: false, motivo: "validacao", erro: "A página da Amazon precisa ser um inteiro entre 1 e 10." };
  }
  const itemCount = Math.min(POLITICA_AMAZON.maxPorPagina, Math.max(1, Math.round(porPaginaSolicitado)));

  const auth = await obterTokenAmazon(cred);
  if (!auth.ok) {
    console.warn("[busca] Amazon Creators OAuth", { pagina, itemCount, motivo: auth.motivo, status: auth.status });
    return auth;
  }

  try {
    const res = await fetch(ENDPOINT_CATALOGO, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Bearer ${auth.token}`,
        "Content-Type": "application/json",
        "x-marketplace": MARKETPLACE_BR,
      },
      body: JSON.stringify({
        keywords: keyword,
        partnerTag,
        marketplace: MARKETPLACE_BR,
        itemCount,
        itemPage: pagina,
        resources: [
          "itemInfo.title",
          "images.primary.large",
          "images.primary.medium",
          "offersV2.listings.price",
          "offersV2.listings.availability",
          "customerReviews.starRating",
          "customerReviews.count",
        ],
      }),
    });

    const dados = (await res.json().catch(() => null)) as {
      itemsResult?: { items?: AmazonItemResposta[]; totalResultCount?: number };
      searchResult?: { items?: AmazonItemResposta[]; totalResultCount?: number };
      errors?: Array<{ code?: string }>;
    } | null;

    if (res.status === 401 || res.status === 403) {
      cacheToken = null;
      const codigo = dados?.errors?.[0]?.code;
      console.warn("[busca] Amazon Creators searchItems", { pagina, itemCount, motivo: "permissao", status: res.status, codigo });
      return {
        ok: false,
        motivo: "permissao",
        status: res.status,
        erro: "Amazon Creators API recusou a consulta. Confira se a conta Amazon Associados Brasil está ativa e mantém pelo menos 10 vendas qualificadas nos últimos 30 dias.",
      };
    }
    if (res.status === 429) {
      console.warn("[busca] Amazon Creators searchItems", { pagina, itemCount, motivo: "cota", status: 429 });
      return {
        ok: false,
        motivo: "cota",
        status: 429,
        erro: "Limite de cota da Amazon Creators API atingido (cota inicial: 1 req/s e 8.640/dia). Aguarde a próxima rodada.",
      };
    }
    if (!res.ok) {
      console.warn("[busca] Amazon Creators searchItems", { pagina, itemCount, motivo: "http", status: res.status });
      return { ok: false, motivo: "http", status: res.status, erro: "A Amazon Creators API está indisponível para consultas." };
    }

    const bloco = dados?.itemsResult || dados?.searchResult;
    if (!bloco || !Array.isArray(bloco.items)) {
      console.warn("[busca] Amazon Creators searchItems", { pagina, itemCount, motivo: "resposta", status: res.status });
      return { ok: false, motivo: "resposta", status: res.status, erro: "A Amazon Creators API enviou uma resposta inesperada." };
    }

    const produtos = bloco.items
      .map((item) => (item ? mapearItemAmazon(item, partnerTag) : null))
      .filter((p): p is ProdutoAmazon => Boolean(p));
    const total = Number(bloco.totalResultCount);
    const temMais =
      pagina < POLITICA_AMAZON.maxPaginas &&
      (Number.isFinite(total) && total > 0 ? pagina * itemCount < total : bloco.items.length >= itemCount);

    return { ok: true, produtos, temMais };
  } catch (e) {
    const motivo = e instanceof Error && e.name === "TimeoutError" ? "tempo" : "rede";
    console.warn("[busca] Amazon Creators searchItems", { pagina, itemCount, motivo });
    return motivo === "tempo"
      ? { ok: false, motivo: "tempo", erro: "A Amazon Creators API demorou demais para responder." }
      : { ok: false, motivo: "rede", erro: "Não foi possível conectar à Amazon Creators API." };
  }
}
