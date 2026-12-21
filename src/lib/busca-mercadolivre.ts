import { esperaCota } from "./espera-cota";
import { tokenML } from "./mercadolivre-api";

/**
 * Busca ativa no Mercado Livre (GET /sites/MLB/search). A API oficial usa OAuth com refresh token
 * (so authorization_code); sem as chaves nada sai daqui. Isolado das outras lojas: uma falha
 * aqui vira erro do ML e nao derruba AliExpress, Shopee nem Amazon.
 * Doc: https://developers.mercadolivre.com.br/en_us/items-and-searches
 */

export interface ProdutoMercadoLivre {
  id?: string;
  title?: string;
  price?: number;
  original_price?: number | null;
  thumbnail?: string;
  permalink?: string;
  sold_quantity?: number;
}

export type ResultadoLoja<P> =
  | { ok: true; produtos: P[]; temMais: boolean }
  | { ok: false; motivo: "sem_credencial" | "sem_acesso" | "cota" | "erro_api"; erro: string; cotaAte?: number };

export async function buscarProdutosMercadoLivre(
  termo: string,
  { pagina = 1, porPagina = 20 }: { pagina?: number; porPagina?: number } = {}
): Promise<ResultadoLoja<ProdutoMercadoLivre>> {
  let token = "";
  try {
    token = await tokenML();
  } catch {
    /* sem token: cai na mensagem de credencial */
  }
  if (!token) return { ok: false, motivo: "sem_credencial", erro: "Sem acesso à API do Mercado Livre: autorize o app e configure o token." };
  const limite = Math.min(Math.max(porPagina, 1), 50);
  const url = `https://api.mercadolibre.com/sites/MLB/search?${new URLSearchParams({
    q: termo, limit: String(limite), offset: String((pagina - 1) * limite),
  })}`;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 429) return { ok: false, motivo: "cota", erro: "O Mercado Livre atingiu o limite de consultas.", cotaAte: esperaCota(res) };
    if (res.status === 401 || res.status === 403) return { ok: false, motivo: "sem_acesso", erro: "O Mercado Livre recusou o acesso à busca." };
    if (!res.ok) return { ok: false, motivo: "erro_api", erro: "O Mercado Livre está indisponível para consultas." };
    const j = (await res.json().catch(() => null)) as { results?: ProdutoMercadoLivre[] } | null;
    if (!j || !Array.isArray(j.results)) return { ok: false, motivo: "erro_api", erro: "O Mercado Livre enviou uma resposta inesperada." };
    return { ok: true, produtos: j.results, temMais: j.results.length >= limite };
  } catch {
    return { ok: false, motivo: "erro_api", erro: "Não foi possível conectar ao Mercado Livre." };
  }
}
