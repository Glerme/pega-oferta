import { ehVitrineML, linkDeLojaOficial } from "./afiliado";

function urlLoja(valor: string): URL | null {
  try {
    const url = new URL(valor);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

/** Os destinos públicos saem para a loja ou para os intermediários afiliados já usados no histórico. */
export function destinoAfiliadoValido(valor: string): boolean {
  const url = urlLoja(valor);
  if (!url) return false;
  const { hostname, pathname, searchParams } = url;
  if (hostname === "s.click.aliexpress.com" && pathname === "/deep_link.htm") {
    const produto = urlLoja(searchParams.get("dl_target_url") || "");
    return Boolean(produto && /(^|\.)aliexpress\.(com|us|ru)$/.test(produto.hostname) &&
      produto.hostname !== "s.click.aliexpress.com");
  }
  if (linkDeLojaOficial(url.href)) return true;
  return /^(?:amzn\.to|amzn\.com|a\.co|shope\.ee|shp\.ee|meli\.la|(?:www\.)?awin1\.com|tidd\.ly)$/.test(hostname) ||
    (/^(?:www\.)?mercadolivre\.com\.br$/.test(hostname) && /^\/sec\//.test(pathname)) ||
    ehVitrineML(url.href); // links ja publicados com /social/ continuam redirecionando
}
