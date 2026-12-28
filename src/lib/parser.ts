import {
  converterLinkAfiliado,
  ehListaSocialML,
  detectarLoja,
  expandirLink,
  extrairHashDedup,
  chegouNaLoja,
  type LojaDetectada,
} from "./afiliado";
import { extrasMensagemOferta, formatarMensagemOferta, limparTituloOferta } from "./mensagem-oferta";
export { formatarMensagemOferta, formatarMoeda, limparTituloOferta, limparUrlPlaceholder, NOMES_LOJAS } from "./mensagem-oferta";
export type { LojaDetectada } from "./mensagem-oferta";
import type { Marca } from "./db";
import { extrairMetadadosUrl } from "./scraper-og";
import { finalizarLinkAfiliado } from "./shopee-api";
import { extrairPrecos } from "./preco";

export { extrairPrecos };

export interface OfertaParseada {
  titulo: string;
  nome_produto: string;
  loja: LojaDetectada;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string;
  convertido: boolean;
  hash_dedup: string;
  preview_mensagem: string;
}

async function resolverProdutoSocial(urlStr: string): Promise<{ url: string; valido: boolean; imagemUrl: string; tituloPagina: string }> {
  const vazio = (url: string, valido: boolean) => ({ url, valido, imagemUrl: "", tituloPagina: "" });
  let url: URL;
  try { url = new URL(urlStr); } catch { return vazio(urlStr, false); }
  const hostPermitido = (u: URL) => /(^|\.)mercadolivre\.com\.br$/i.test(u.hostname);
  if (!/^\/social\//i.test(url.pathname)) return vazio(urlStr, true);
  if (!hostPermitido(url)) return vazio(urlStr, false);
  // Lista social nao vira produto: segue como lista (do dono recebe a tag dele; de outro perfil fica retida).
  if (ehListaSocialML(urlStr)) {
    for (const p of [...url.searchParams.keys()]) if (p.startsWith("matt_")) url.searchParams.delete(p);
    return vazio(url.toString(), false);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), 8000);
    let atual = url;
    let res: Response;
    for (let hop = 0; ; hop++) {
      if (!hostPermitido(atual)) throw new Error("redirect nao permitido");
      res = await fetch(atual, {
        redirect: "manual", signal: controller.signal,
        headers: {
          "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (![301, 302, 303, 307, 308].includes(res.status)) break;
      const location = res.headers.get("location");
      if (!location || hop >= 5) throw new Error("redirect invalido");
      atual = new URL(location, atual);
    }
    if (!res.ok) throw new Error("pagina indisponivel");
    const reader = res.body?.getReader();
    if (!reader) throw new Error("corpo indisponivel");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) { await reader.cancel(); throw new Error("corpo excede limite"); }
      chunks.push(value);
    }
    const html = new TextDecoder().decode(Buffer.concat(chunks));
    const og = html.match(/<meta\b(?=[^>]*\bproperty=["']og:title["'])(?=[^>]*\bcontent=["']([^"']+)["'])[^>]*>/i)?.[1]
      || html.match(/<meta\b(?=[^>]*\bcontent=["']([^"']+)["'])(?=[^>]*\bproperty=["']og:title["'])[^>]*>/i)?.[1] || "";
    const decodificar = (valor: string) => valor.replace(/&(?:amp|quot|apos|lt|gt);|&#(?:x[\da-f]+|\d+);/gi, (entidade) => {
      const nome = entidade.toLowerCase();
      if (nome === "&amp;") return "&";
      if (nome === "&quot;") return '"';
      if (nome === "&apos;") return "'";
      if (nome === "&lt;") return "<";
      if (nome === "&gt;") return ">";
      const codigo = nome.startsWith("&#x") ? Number.parseInt(nome.slice(3, -1), 16) : Number.parseInt(nome.slice(2, -1), 10);
      return Number.isInteger(codigo) && codigo >= 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : entidade;
    });
    const tituloOriginal = decodificar(og).replace(/\s*[-|]\s*R\$\s*[\d.,]+\s*$/, "").trim();
    const imagemRaw = html.match(/<meta\b(?=[^>]*\bproperty=["']og:image["'])(?=[^>]*\bcontent=["']([^"']+)["'])[^>]*>/i)?.[1]
      || html.match(/<meta\b(?=[^>]*\bcontent=["']([^"']+)["'])(?=[^>]*\bproperty=["']og:image["'])[^>]*>/i)?.[1] || "";
    const imagemUrl = decodificar(imagemRaw);
    const titulo = tituloOriginal.toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const melidata = html.match(/"trigger"\s*:\s*\{[^}]*\}/i)?.[0] || "";
    const ids = [...melidata.matchAll(/"(?:product_id|item_id)"\s*:\s*"(MLB-?\d+)"/gi)].map((m) => m[1].replace(/-/g, "").toLowerCase());
    const links = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi)];
    const produtos = links.map((m) => {
      const href = m[1].replace(/&amp;/g, "&");
      let alvo: URL;
      try { alvo = new URL(href, atual); } catch { return null; }
      if (!/(^|\.)mercadolivre\.com\.br$/i.test(alvo.hostname) || !/(?:^|\/)p\/MLB\d+|(?:^|\/)up\/MLBU\d+|(?:^|\/)MLB-?\d+-.+-_JM$/i.test(alvo.pathname)) return null;
      const contexto = html.slice(Math.max(0, (m.index || 0) - 1800), (m.index || 0) + m[0].length + 300);
      const destaque = /c_id=["']?\/home\/card-featured\/element|reco_item_pos=["']?0/i.test(contexto);
      const id = (alvo.pathname.match(/(?:^|\/)(?:p\/)?(MLB-?\d+)|(?:^|\/)up\/(MLBU\d+)/i)?.slice(1).find(Boolean) || "").replace(/-/g, "").toLowerCase();
      const idMatch = ids.indexOf(id);
      return { alvo, destaque, idMatch };
    }).filter((x): x is { alvo: URL; destaque: boolean; idMatch: number } => Boolean(x));
    if (ids.length && !produtos.some((p) => p.idMatch >= 0)) throw new Error("produto do destaque nao encontrado");
    const escolhido = produtos.find((p) => p.idMatch >= 0) || produtos.find((p) => p.destaque) || produtos[0];
    if (!escolhido || !titulo) throw new Error("produto nao identificado");
    const caminho = escolhido.alvo.pathname;
    const slug = caminho.match(/^\/(.+?)\/(?:p\/MLB|up\/MLBU)/i)?.[1]
      || caminho.match(/^\/MLB-?\d+-(.+)-_JM$/i)?.[1]
      || "";
    const tokens = slug.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((t) => t.length > 2);
    const correspondentes = tokens.filter((t) => titulo.includes(t)).length;
    if (tokens.length < 3 || correspondentes / tokens.length < 0.6) throw new Error("titulo nao corresponde ao produto");
    escolhido.alvo.search = "";
    escolhido.alvo.hash = "";
    return { url: escolhido.alvo.toString(), valido: true, imagemUrl: /^https?:\/\//i.test(imagemUrl) ? imagemUrl : "", tituloPagina: tituloOriginal };
  } catch {
    for (const p of [...url.searchParams.keys()]) if (p.startsWith("matt_")) url.searchParams.delete(p);
    return vazio(url.toString(), false);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Palavras que aparecem depois de "cupom"/"codigo" e nunca sao o codigo. */
const NAO_E_CUPOM = new Set([
  "DE", "DO", "DA", "POR", "PARA", "COM", "LINK", "LOJA", "OFERTA", "GRATIS", "ABAIXO", "ACIMA", "AQUI",
  "AGORA", "HOJE", "NO", "NA", "EXCLUSIVO", "EXCLUSIVA", "PROMOCIONAL", "DESCONTO", "DISPONIVEL", "VALIDO",
  "ATIVO", "APLICADO", "AUTOMATICO", "CARRINHO", "SITE", "APP", "PAGINA", "PRODUTO", "FRETE", "CUPOM",
  "CUPONS", "CODIGO", "NOVO", "NOVA", "SECRETO", "SECRETA", "ESPECIAL", "MELI", "SHOPEE", "AMAZON",
]);

/**
 * O texto capturado tem cara de codigo de cupom? Codigo de verdade e escrito em maiusculas ou tem
 * numero (MELI20, VALE10). "use o cupom abaixo" nao vira o cupom ABAIXO.
 */
export function pareceCodigoCupom(bruto: string): boolean {
  const c = (bruto || "").trim();
  if (c.length < 4 || c.length > 22) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(c)) return false;
  if (NAO_E_CUPOM.has(c.toUpperCase())) return false;
  return /\d/.test(c) || c === c.toUpperCase();
}

export function extrairCupom(texto: string): string {
  const semUrls = texto.replace(/https?:\/\/\S+/gi, " ");
  const padroes = [
    /\b(?:cupom|c[oó]digo|use\s+o\s+cupom|aplicar)\s*[:\-]?\s*[`"'*]?([A-Za-z0-9_-]{4,22})[`"'*]?/gi,
    /🏷️?\s*(?:cupom:?\s*)?[`*]?([A-Z0-9]{5,18})\b/g,
  ];
  for (const r of padroes) {
    for (const m of semUrls.matchAll(r)) {
      if (m[1] && pareceCodigoCupom(m[1])) return m[1].toUpperCase();
    }
  }
  // Falou de cupom e tem um codigo em maiusculas com numero na mensagem (ex.: "codigo promocional VALE10")
  if (/\b(?:cupom|c[oó]digo)\b/i.test(semUrls)) {
    const m = semUrls.match(/\b([A-Z]{2,}\d+[A-Z0-9]*)\b/);
    if (m && pareceCodigoCupom(m[1])) return m[1];
  }
  return "";
}

/** Links que nunca sao da oferta: convite de grupo, rede social, etc. */
const HOST_NAO_E_OFERTA =
  /(^|\.)(chat\.whatsapp\.com|wa\.me|whatsapp\.com|t\.me|telegram\.me|instagram\.com|facebook\.com|fb\.me|youtube\.com|youtu\.be|tiktok\.com|twitter\.com|x\.com|linktr\.ee|discord\.gg)$/i;

function limparFimDoLink(u: string): string {
  return u.replace(/[.,;:!?*_~'"”’)\]]+$/, "");
}

/** Todos os links da mensagem, na ordem, sem convite de grupo/rede social. Aceita link sem "https://". */
export function extrairUrls(texto: string): string[] {
  const achados: Array<{ pos: number; url: string }> = [];
  for (const m of texto.matchAll(/https?:\/\/[^\s<>()]+/gi)) {
    achados.push({ pos: m.index ?? 0, url: limparFimDoLink(m[0]) });
  }
  // Grupo de WhatsApp costuma mandar o link sem "https://" (ex.: amzn.to/xyz, link.amazon/abc, meli.la/abc)
  const semEsquema =
    /(?:^|[\s(*_~])((?:[a-z0-9-]+\.)*(?:amzn\.[a-z]{2,3}|a\.co|[a-z0-9-]+\.amazon|amazon\.com(?:\.br)?|meli\.la|mercadoli[vb]re\.com(?:\.br)?|shopee\.com\.br|shope\.ee|shp\.ee|aliexpress\.com|bit\.ly|tinyurl\.com|cutt\.ly|tidd\.ly)\/[^\s<>()]+)/gi;
  for (const m of texto.matchAll(semEsquema)) {
    if (/https?:\/\/$/i.test(texto.slice(0, (m.index ?? 0) + m[0].indexOf(m[1])))) continue;
    achados.push({ pos: m.index ?? 0, url: `https://${limparFimDoLink(m[1])}` });
  }
  const vistos = new Set<string>();
  return achados
    .sort((a, b) => a.pos - b.pos)
    .map((a) => a.url)
    .filter((u) => {
      let host = "";
      try {
        host = new URL(u).hostname;
      } catch {
        return false;
      }
      if (HOST_NAO_E_OFERTA.test(host) || vistos.has(u)) return false;
      vistos.add(u);
      return true;
    });
}

export function extrairUrl(texto: string): string {
  return extrairUrls(texto)[0] || "";
}

/**
 * Abre os links da mensagem (ate 4) e fica com o primeiro que chega numa loja oficial. Mensagem do
 * AliExpress costuma trazer "Link APP" (moedas) e "Link PC" (produto): o link que resolve numa pagina
 * /item/ ganha do que so tem productIds, em qualquer ordem e sem olhar o rotulo. Se apontarem para
 * produtos diferentes, vale o /item/ e o outro link e descartado (nunca mistura os dois).
 */
export async function urlDaLojaNaMensagem(texto: string): Promise<{ encontrada: string; expandida: string }> {
  const urls = extrairUrls(texto).slice(0, 4);
  let primeiro = { encontrada: urls[0] || "", expandida: "" };
  let moedas: { encontrada: string; expandida: string } | null = null;
  for (const u of urls) {
    const { url: exp, porMoedas } = await expandirLink(u);
    if (!primeiro.expandida) primeiro = { encontrada: u, expandida: exp };
    if (!chegouNaLoja(exp)) continue;
    if (!porMoedas) return { encontrada: u, expandida: exp };
    moedas ||= { encontrada: u, expandida: exp };
  }
  return moedas || primeiro;
}

function tituloCandidatoProduto(linha: string): boolean {
  return !/^(?:de\s+r\$|de\s+\d[\d.,]*\s+por\b|por\s+r\$|r\$|por\b|cupom|aplique\b|use\s+o\s+cupom|compre\b|link\b|loja\b|frete\b)/i.test(linha);
}

export function extrairTitulo(texto: string): string {
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => limparTituloOferta(l.replace(/https?:\/\/\S+/gi, "")))
    .filter((l) => l.length >= 6);

  const candidata =
    linhas.find(tituloCandidatoProduto) ||
    linhas[0] ||
    "Oferta sem titulo";

  // Remove trechos de preco colados no fim da linha
  const limpa = candidata
    .replace(/\s*(?:de\s+)?R\$\s*[\d.,]+.*$/i, "")
    .replace(/\s*cupom\s*:?.*$/i, "")
    .trim();

  const finalStr = limpa.length >= 4 ? limpa : candidata;
  // Se estiver tudo em caixa alta, normaliza capitalizacao
  if (finalStr === finalStr.toUpperCase() && finalStr.length > 10) {
    return finalStr.charAt(0).toUpperCase() + finalStr.slice(1).toLowerCase();
  }
  return finalStr.slice(0, 140);
}

export async function parsearTextoOferta(
  textoBruto: string,
  marca: Marca,
  /** Mensagem copiada de grupo/canal: so aceita foto da pagina do produto (nunca logo ou banner da loja). */
  exigirFotoDaLoja = false
): Promise<OfertaParseada> {
  const { encontrada: urlEncontrada, expandida: urlDesencurtada } = await urlDaLojaNaMensagem(textoBruto);
  const social = urlDesencurtada ? await resolverProdutoSocial(urlDesencurtada) : { url: "", valido: true, imagemUrl: "", tituloPagina: "" };
  const urlExpandida = social.url;
  const metadadosProduto = urlExpandida && social.valido ? await extrairMetadadosUrl(urlExpandida, exigirFotoDaLoja) : { imagemUrl: "", tituloPagina: "" };
  let origemSocial = false;
  try { origemSocial = /^\/social\//i.test(new URL(urlDesencurtada).pathname); } catch { /* URL ja sera tratada como invalida pelo resolver */ }
  const meta = {
    imagemUrl: metadadosProduto.imagemUrl || (origemSocial && social.valido ? social.imagemUrl : ""),
    tituloPagina: metadadosProduto.tituloPagina || (origemSocial && social.valido ? social.tituloPagina : ""),
  };
  const { preco, precoAntigo, descontoPct } = extrairPrecos(textoBruto);
  const cupom = extrairCupom(textoBruto);
  const tituloExtraido = extrairTitulo(textoBruto);
  const titulo = tituloExtraido === "Oferta sem titulo" && meta.tituloPagina ? meta.tituloPagina.slice(0, 140) : tituloExtraido;
  const linhas = textoBruto.split(/\r?\n/).map((linha) => limparTituloOferta(linha.replace(/https?:\/\/\S+/gi, "")));
  const indiceTitulo = linhas.findIndex((linha) => linha.length >= 6 && tituloCandidatoProduto(linha));
  const primeiraLinha = indiceTitulo >= 0 ? linhas.slice(indiceTitulo + 1).find((linha) => linha.length > 0) : "";
  const linhaProduto = primeiraLinha && tituloCandidatoProduto(primeiraLinha) ? primeiraLinha : "";
  const nome_produto = (limparTituloOferta(meta.tituloPagina) || linhaProduto || "").slice(0, 140);

  const conv = urlExpandida && (social.valido || ehListaSocialML(urlExpandida))
    ? await finalizarLinkAfiliado(converterLinkAfiliado(urlExpandida, marca), urlExpandida)
    : urlExpandida ? { urlAfiliado: urlExpandida, loja: detectarLoja(urlExpandida), convertido: false }
    : { urlAfiliado: "", loja: "outra" as LojaDetectada, convertido: false };

  const hashDedup = extrairHashDedup(urlExpandida || titulo, titulo);

  const preview = formatarMensagemOferta(
    {
      titulo,
      nome_produto,
      loja: conv.loja,
      preco,
      preco_antigo: precoAntigo,
      desconto_pct: descontoPct,
      cupom,
      url_afiliado: conv.urlAfiliado || urlEncontrada,
    imagem_url: meta.imagemUrl,
      url_original: urlExpandida || urlEncontrada,
      texto_original: textoBruto,
    },
    marca.template_mensagem,
    extrasMensagemOferta(marca)
  );

  return {
    titulo,
    nome_produto,
    loja: conv.loja,
    preco,
    preco_antigo: precoAntigo,
    desconto_pct: descontoPct,
    cupom,
    url_original: urlExpandida || urlEncontrada,
    url_afiliado: conv.urlAfiliado || urlEncontrada,
    imagem_url: meta.imagemUrl,
    convertido: conv.convertido,
    hash_dedup: hashDedup,
    preview_mensagem: preview,
  };
}
