import { gerarId } from "./db";
import { fetchSeguro } from "./rede-segura";
import { getDbV3 } from "./db-v3";
import { detectarLoja, USER_AGENT_MERCADOLIVRE } from "./afiliado";
import { buscarImagemShopee } from "./shopee-api";
import { buscarProdutoML } from "./mercadolivre-api";

export interface MetadadosProduto {
  imagemUrl: string;
  tituloPagina: string;
  precoAtual: number;
  precoAntigo: number;
}

function parseNumeroPreco(raw: string): number {
  const limpo = raw.trim().replace(/[^\d.,]/g, "");
  if (!limpo) return 0;
  // Se tem virgula como decimal (BR: 1.299,90)
  if (/,\d{1,2}$/.test(limpo)) {
    const n = Number(limpo.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(limpo.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function normalizarTitulo(titulo: string): string {
  return titulo.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/^Oferta:\s*/i, "")
    .replace(/\s*\|\s*Amazon.*$/i, "").replace(/\s*\|\s*Mercado Livre.*$/i, "")
    .replace(/\s*\|\s*Shopee.*$/i, "").replace(/\s*[-|]\s*R\$\s*[\d.,]+\s*$/i, "").trim();
}

function tituloGenerico(titulo: string): boolean {
  return /^(?:amazon(?:\.com(?:\.br)?|\.com\.mx)?|mercado livre|mercado libre|shopee|aliexpress|robot check|captcha)$/i.test(titulo);
}

export async function extrairMetadadosUrl(urlStr: string): Promise<MetadadosProduto> {
  const meta = await extrairMetadadosHtml(urlStr);
  if (!meta.imagemUrl) meta.imagemUrl = await buscarImagemShopee(urlStr);
  // Pagina do ML barrada pelo anti-robo: foto e titulo pela API oficial, pelo ID MLB do link
  if ((!meta.imagemUrl || !meta.tituloPagina) && detectarLoja(urlStr) === "mercadolivre") {
    const ml = await buscarProdutoML(urlStr);
    meta.imagemUrl ||= ml.imagemUrl;
    meta.tituloPagina ||= ml.titulo;
  }
  return meta;
}

async function extrairMetadadosHtml(urlStr: string): Promise<MetadadosProduto> {
  if (!urlStr || !/^https?:\/\//i.test(urlStr)) {
    return { imagemUrl: "", tituloPagina: "", precoAtual: 0, precoAntigo: 0 };
  }

  try {
    const fetchHtml = (url: string, userAgent: string) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      return fetchSeguro(url, {
        redirect: "follow" as const,
        signal: controller.signal,
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "pt-BR,pt;q=0.9",
        },
      }).finally(() => clearTimeout(timer));
    };
    const uaNavegador = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
    const loja = detectarLoja(urlStr);
    const uaInicial = loja === "amazon" ? "Twitterbot/1.0" : loja === "mercadolivre" ? USER_AGENT_MERCADOLIVRE : uaNavegador;
    let res = await fetchHtml(urlStr, uaInicial);
    if (res.url.includes("/gz/account-verification") && detectarLoja(res.url) === "mercadolivre") {
      try {
        const go = new URL(res.url).searchParams.get("go");
        if (go && detectarLoja(go) === "mercadolivre" && /^https:\/\//i.test(go)) {
          res = await fetchHtml(go, USER_AGENT_MERCADOLIVRE);
        }
      } catch { /* mantém a resposta original */ }
    }
    if (res.url.includes("/gz/account-verification") && detectarLoja(res.url) === "mercadolivre") {
      return { imagemUrl: "", tituloPagina: "", precoAtual: 0, precoAntigo: 0 };
    }

    if (!res.ok) return { imagemUrl: "", tituloPagina: "", precoAtual: 0, precoAntigo: 0 };
    let html = (await res.text()).slice(0, 180_000);
    const tituloBruto = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
      ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1]
      ?? html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? "";
    const tituloNormalizado = normalizarTitulo(tituloBruto);
    const reImagem = /(?:property=["']og:image|name=["']twitter:image|id=["']landingImage)/i;
    const temImagem = reImagem.test(html);
    const uaRetry = uaInicial === "Twitterbot/1.0" ? "WhatsApp/2.23.20.0 A" : "Twitterbot/1.0";
    // Amazon serve ao Twitterbot uma página sem og:image e com a foto além do corte de 180KB: sem imagem, tenta o outro UA.
    if ((tituloGenerico(tituloNormalizado) || !temImagem) && uaRetry !== uaInicial) {
      try {
        const urlFinal = res.url;
        const retry = await fetchSeguro(urlFinal, {
          redirect: "manual",
          signal: AbortSignal.timeout(5000),
          headers: { "User-Agent": uaRetry, Accept: "text/html,application/xhtml+xml", "Accept-Language": "pt-BR,pt;q=0.9" },
        });
        if (retry.ok && new URL(retry.url).host === new URL(urlFinal).host) {
          const htmlRetry = (await retry.text()).slice(0, 180_000);
          if (tituloGenerico(tituloNormalizado) || reImagem.test(htmlRetry)) html = htmlRetry;
        }
      } catch { /* mantém o HTML da primeira resposta */ }
    }

    // 1. Foto (og:image / twitter:image / landingImage / JSON-LD)
    const imgPatterns = [
      /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
      /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
      /<img[^>]+id=["']landingImage["'][^>]+src=["']([^"']+)["']/i,
      /"image"\s*:\s*"(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i,
    ];

    let imagemUrl = "";
    for (const r of imgPatterns) {
      const m = html.match(r);
      if (m && m[1] && /^https?:\/\//i.test(m[1])) {
        imagemUrl = m[1].replace(/&amp;/g, "&");
        break;
      }
    }

    // 2. Titulo (og:title / <title>)
    const titlePatterns = [
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
      /<title[^>]*>([^<]+)<\/title>/i,
    ];

    let tituloPagina = "";
    for (const r of titlePatterns) {
      const m = html.match(r);
      if (m && m[1]) {
        tituloPagina = normalizarTitulo(m[1]);
        break;
      }
    }
    if (tituloGenerico(tituloPagina)) {
      imagemUrl = "";
      tituloPagina = "";
    }

    // 3. Preco atual (meta product:price:amount / JSON-LD / itemprop)
    const pricePatterns = [
      /<meta[^>]+property=["']product:price:amount["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']product:price:amount["']/i,
      /<meta[^>]+itemprop=["']price["'][^>]+content=["']([^"']+)["']/i,
      /"(?:lowPrice|price)"\s*:\s*"?(\d+(?:[.,]\d{1,2})?)"?/i,
      /R\$\s*([\d.]+,\d{2})/i,
    ];

    let precoAtual = 0;
    for (const r of pricePatterns) {
      const m = html.match(r);
      if (m && m[1]) {
        const val = parseNumeroPreco(m[1]);
        if (val >= 5 && val <= 100_000) {
          precoAtual = val;
          break;
        }
      }
    }

    let precoAntigo = 0;
    const oldMatch = html.match(/"(?:highPrice|originalPrice|listPrice)"\s*:\s*"?(\d+(?:[.,]\d{1,2})?)"?/i);
    if (oldMatch && oldMatch[1]) {
      const val = parseNumeroPreco(oldMatch[1]);
      if (val > precoAtual && val <= 150_000) precoAntigo = val;
    }

    return { imagemUrl, tituloPagina, precoAtual, precoAntigo };
  } catch {
    return { imagemUrl: "", tituloPagina: "", precoAtual: 0, precoAntigo: 0 };
  }
}

export function registrarCupomAutomatico(
  codigo: string,
  loja: string,
  tituloOferta: string
) {
  const limpo = codigo.trim().toUpperCase();
  if (!limpo || limpo.length < 4) return;
  const db = getDbV3();

  const existe = db
    .prepare("SELECT id FROM cupons WHERE codigo = ? AND loja = ? LIMIT 1")
    .get(limpo, loja) as { id: string } | undefined;

  if (existe) {
    db.prepare("UPDATE cupons SET status = 'ativo', reportes_expirado = 0 WHERE id = ?").run(
      existe.id
    );
    return;
  }

  db.prepare(`
    INSERT INTO cupons (id, codigo, loja, descricao, valor_minimo, status, reportes_expirado, validade, criado_em)
    VALUES (?, ?, ?, ?, 0, 'ativo', 0, '', ?)
  `).run(
    gerarId("cup"),
    limpo,
    loja || "outra",
    tituloOferta.slice(0, 120),
    new Date().toISOString()
  );
}
