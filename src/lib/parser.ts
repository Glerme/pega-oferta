import {
  converterLinkAfiliado,
  detectarLoja,
  desencurtarUrl,
  extrairHashDedup,
  formatarMoeda,
  NOMES_LOJAS,
  type LojaDetectada,
} from "./afiliado";
import type { Marca } from "./db";
import { extrairMetadadosUrl } from "./scraper-og";
import { finalizarLinkAfiliado } from "./shopee-api";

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

function parseNumeroBR(str: string): number {
  const limpo = str.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : 0;
}

export function extrairPrecos(texto: string): {
  preco: number;
  precoAntigo: number | null;
  descontoPct: number | null;
} {
  const regex = /R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/gi;
  const encontrados = new Set<number>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(texto)) !== null) {
    const val = parseNumeroBR(match[1]);
    if (val > 0) encontrados.add(val);
  }

  const textoSemUrls = texto.replace(/https?:\/\/[^\s<>()]+/gi, " ");
  const regexSemSimbolo = /\b(?:por\s+(?:apenas\s+)?|de\s+)((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?)(?!\d|[.,]\d|%)/gi;
  while ((match = regexSemSimbolo.exec(textoSemUrls)) !== null) {
    const prefixo = textoSemUrls.slice(Math.max(0, match.index - 80), match.index);
    const sufixo = textoSemUrls.slice(regexSemSimbolo.lastIndex);
    const ehDePor = /^de\s+$/i.test(prefixo.slice(-3)) && /^\s+por\b/i.test(sufixo);
    if (/^de\s+/i.test(match[0]) && !ehDePor) continue;
    const inteiro = !match[1].includes(",");
    const palavrasPagamento = /^(?:\s*(?:[.,;!)]|no\s+pix\b|[àa]\s+vista\b|no\s+boleto\b|no\s+cart(?:ã|a)o\b|em\s+at(?:é|e)\b|ou\b))/i.test(sufixo);
    // Inteiro sem separador só é preço quando a frase sinaliza forma de pagamento.
    if (inteiro && !match[1].includes(".") && !palavrasPagamento) continue;
    if (/^\s*(?:x\b|unidades?\b|meses?\b|kg\b|g\b|%|BTU\b)/i.test(sufixo)) continue;
    const val = parseNumeroBR(match[1]);
    if (val > 0) encontrados.add(val);
  }

  const valores = [...encontrados];
  if (valores.length === 0) {
    return { preco: 0, precoAntigo: null, descontoPct: null };
  }

  if (valores.length === 1) {
    return { preco: valores[0], precoAntigo: null, descontoPct: null };
  }

  // Se houver "de R$ X por R$ Y", o maior normalmente e o antigo e o menor o atual
  const sorted = valores.sort((a, b) => a - b);
  const preco = sorted[0];
  const precoAntigo = sorted[sorted.length - 1];
  const descontoPct =
    precoAntigo > preco
      ? Math.round(((precoAntigo - preco) / precoAntigo) * 100)
      : null;

  return {
    preco,
    precoAntigo: precoAntigo > preco ? precoAntigo : null,
    descontoPct,
  };
}

export function extrairCupom(texto: string): string {
  const padroes = [
    /\b(?:cupom|código|codigo|use\s+o\s+cupom|aplicar)\s*[:\-]?\s*[`"']?([A-Z0-9]{4,20})[`"']?/i,
    /🏷️?\s*([A-Z0-9]{5,18})\b/,
  ];
  for (const r of padroes) {
    const m = texto.match(r);
    if (m && m[1] && !/^(DE|POR|PARA|COM|LINK|LOJA|OFERTA|GRATIS)$/i.test(m[1])) {
      return m[1].toUpperCase();
    }
  }
  return "";
}

export function extrairUrl(texto: string): string {
  const m = texto.match(/https?:\/\/[^\s<>()]+/i);
  return m ? m[0].replace(/[.,;!?]+$/, "") : "";
}

export function limparTituloOferta(raw: string): string {
  return (raw || "")
    .replace(/[\uFE0F\u200D]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[*_~`]/g, "")
    .replace(/^[\s•\-–—|\]>]+|[\s•\-–—|\[]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tituloCandidatoProduto(linha: string): boolean {
  return !/^(?:de\s+r\$|por\s+r\$|r\$|por\b|de\b|cupom|use\s+o\s+cupom|compre\b|link\b|loja\b)/i.test(linha);
}

function limparUrlPlaceholder(urlStr: string): string {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    const placeholders = new Set([
      "suatag-20",
      "sua_tag_ml",
      "an_seu_id_shopee",
      "seu_id_shopee",
      "seu_id_aliexpress",
      "seu_id_awin",
      "pegaoferta-20",
    ]);
    for (const [k, v] of Array.from(u.searchParams.entries())) {
      if (placeholders.has(v.toLowerCase())) {
        u.searchParams.delete(k);
      }
    }
    return u.toString();
  } catch {
    return urlStr;
  }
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

export function formatarMensagemOferta(
  oferta: {
    titulo: string;
    nome_produto?: string;
    loja: string;
    preco: number;
    preco_antigo: number | null;
    desconto_pct: number | null;
    cupom: string;
    url_afiliado: string;
    imagem_url: string;
  },
  template: string,
  extras?: { marca?: string; vitrine?: string }
): string {
  const nomeLoja =
    NOMES_LOJAS[(oferta.loja as LojaDetectada) || "outra"] || oferta.loja;

  const temAntigo = Boolean(
    oferta.preco > 0 && oferta.preco_antigo && oferta.preco_antigo > oferta.preco
  );
  const economiaVal = temAntigo && oferta.preco_antigo ? oferta.preco_antigo - oferta.preco : 0;
  const economiaFmt = economiaVal > 0 ? formatarMoeda(economiaVal) : "";
  const parcelasFmt =
    oferta.preco >= 100 ? `10x de ${formatarMoeda(oferta.preco / 10)} sem juros` : "";

  let blocoPreco = "";
  if (temAntigo && oferta.preco_antigo) {
    const desc = oferta.desconto_pct ? ` (-${oferta.desconto_pct}%)` : "";
    blocoPreco = `De ~${formatarMoeda(oferta.preco_antigo)}~ por *${formatarMoeda(
      oferta.preco
    )}*${desc}`;
  } else if (oferta.preco > 0) {
    blocoPreco = `Por *${formatarMoeda(oferta.preco)}*`;
  }

  const blocoCupom = oferta.cupom ? `🏷️ Cupom: \`${oferta.cupom}\`` : "";
  const tituloLimpo = limparTituloOferta(oferta.titulo) || oferta.titulo;
  const nomeProdutoLimpo = limparTituloOferta(oferta.nome_produto || "") || tituloLimpo;
  const linkLimpo = limparUrlPlaceholder(oferta.url_afiliado);

  const mapa: Record<string, string> = {
    "{{titulo}}": tituloLimpo,
    "{{nome_produto}}": nomeProdutoLimpo,
    "{{preco}}": oferta.preco > 0 ? formatarMoeda(oferta.preco) : "",
    "{{preco_antigo}}": temAntigo && oferta.preco_antigo ? formatarMoeda(oferta.preco_antigo) : "",
    "{{desconto}}": oferta.desconto_pct ? `${oferta.desconto_pct}%` : "",
    "{{economia}}": economiaFmt,
    "{{parcelas}}": parcelasFmt,
    "{{cupom}}": oferta.cupom || "",
    "{{loja}}": nomeLoja,
    "{{link}}": linkLimpo,
    "{{bloco_preco}}": blocoPreco,
    "{{bloco_cupom}}": blocoCupom,
    "{{marca}}": extras?.marca || "",
    "{{vitrine}}": extras?.vitrine || "",
  };

  // Processa linha por linha: se uma linha continha variaveis opcionais que ficaram vazias, remove a linha inteira para nao deixar lixo visual
  const linhas = template.split(/\r?\n/);
  const saida: string[] = [];
  for (const linha of linhas) {
    const varsNaLinha = linha.match(/\{\{[a-z_]+\}\}/g) || [];
    let substituida = linha;
    for (const [k, v] of Object.entries(mapa)) {
      substituida = substituida.replaceAll(k, v);
    }
    if (varsNaLinha.length > 0) {
      const algumaPreenchida = varsNaLinha.some((v) => Boolean(mapa[v]));
      if (!algumaPreenchida) continue;
    }
    saida.push(substituida.replace(/[ \t]+$/g, ""));
  }

  return saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function parsearTextoOferta(
  textoBruto: string,
  marca: Marca
): Promise<OfertaParseada> {
  const urlEncontrada = extrairUrl(textoBruto);
  const urlDesencurtada = urlEncontrada ? await desencurtarUrl(urlEncontrada) : "";
  const social = urlDesencurtada ? await resolverProdutoSocial(urlDesencurtada) : { url: "", valido: true, imagemUrl: "", tituloPagina: "" };
  const urlExpandida = social.url;
  const metadadosProduto = urlExpandida && social.valido ? await extrairMetadadosUrl(urlExpandida) : { imagemUrl: "", tituloPagina: "" };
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
  const linhaProduto = indiceTitulo >= 0 ? linhas.slice(indiceTitulo + 1).find((linha) =>
    linha.length >= 6 && !/https?:\/\//i.test(linha) && tituloCandidatoProduto(linha)
  ) : "";
  const nome_produto = (limparTituloOferta(meta.tituloPagina) || linhaProduto || "").slice(0, 140);

  const conv = urlExpandida && social.valido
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
    },
    marca.template_mensagem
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
