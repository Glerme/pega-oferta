/**
 * Post de feed do Instagram pelo Buffer (ENG-4): post de 1 produto ou carrossel (capa, 1 oferta por slide e CTA),
 * artes 1080x1350 do layout Achado e legenda pronta.
 * Mesmo caminho do story: respeita o modo teste, registra em envios e so gasta o ACHADO 0N se o Buffer aceitar.
 */
import sharp from "sharp";
import { gerarId, getConfigOperacao, getDb, type Marca, type Oferta } from "./db";
import { gerarArteAchado } from "./arte-achado";
import { lerTemas, modeloComIdentidade, numeroAchado } from "./arte-story";
import { diaBrasil, escolherTema } from "./arte-temas";
import { canaisFeedBuffer, PREFIXO_BUFFER, publicarFeedNoBuffer, type EnvioFeed } from "./buffer";
import { aplicarPalavrasBloqueadas } from "./filtro-oferta";
import { legendaCarrossel, legendaPost } from "./legenda-feed";
import { inicioDoDiaISO, motivoBloqueioLink, MSG_MODO_TESTE } from "./disparador";
import { destinoAfiliadoValido } from "./destino-link";
import { MOTIVOS_SEM_LINK } from "./motivos-link";
import { notaOferta } from "./nota-oferta";

/** Limite de legenda do Instagram. */
const MAX_LEGENDA = 2200;
export const TITULO_PADRAO = "ACHADOS DO DIA";
/** O Instagram aceita 10 imagens: capa + 8 ofertas + CTA, ou capa + 9 sem o CTA. */
export const MAX_COM_CTA = 8;
export const MAX_OFERTAS = 9;

/** Motivo para nao montar o carrossel com n ofertas, ou "". */
export function limiteCarrossel(n: number): string {
  if (n < 2) return "O carrossel leva de 2 a 9 ofertas. Com 1 oferta, use o post de 1 produto.";
  if (n > MAX_OFERTAS) return `O Instagram aceita até 10 imagens: tire ${n - MAX_OFERTAS} oferta(s) (no máximo 9, ou 8 com o slide final).`;
  return "";
}

export const tituloCapa = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, 40) || TITULO_PADRAO;

/** Motivo para recusar a legenda editada, ou "" se pode ir. */
export function conferirLegenda(texto: string): string {
  const t = texto.trim();
  if (!t) return "Escreva a legenda.";
  if (t.length > MAX_LEGENDA) return "A legenda passa de 2.200 caracteres, o limite do Instagram.";
  // Tambem link sem protocolo: "amzn.to/abc", "bit.ly/x"
  if (/https?:\/\/|www\.|\b[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\/\S/i.test(t)) return "Tire o link da legenda: no Instagram ele não é clicável. O post já manda para a bio.";
  if (/#[\p{L}\p{N}_]+/u.exec(t)?.[0].toLowerCase() !== "#publi") return "O #publi precisa ser a primeira hashtag (post de afiliado é publicidade).";
  return "";
}

/** Ofertas na ordem pedida. Sem imagem ou sem preco nao entra (a arte e a legenda dependem dos dois). */
export function ofertasDoFeed(ids: string[]): { ofertas: Oferta[] } | { erro: string } {
  const db = getDb();
  const ofertas = ids.map((id) => db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id) as Oferta | undefined);
  if (!ids.length || ofertas.some((o) => !o)) return { erro: "Oferta não encontrada." };
  const falha = (ofertas as Oferta[]).find((o) => !o.imagem_url?.trim() || !(o.preco > 0));
  if (falha) return { erro: `Oferta sem imagem ou sem preço não entra no feed: ${falha.titulo.slice(0, 60)}` };
  return { ofertas: ofertas as Oferta[] };
}

/** Motivo para a oferta não entrar no feed (mesma regra de link do envio), ou null. */
function bloqueioDeLinkNoFeed(o: Oferta): string | null {
  const marca = getDb().prepare("SELECT * FROM marcas WHERE id = ?").get(o.marca_id) as Marca | undefined;
  const motivo = motivoBloqueioLink(o, marca);
  // Oferta legado (já existia quando a regra entrou) segue publicável no feed como antes só quando o destino
  // não é reconhecido. Todo link reconhecido de loja sem a tag do dono (não só encurtador: amzn.to, meli.la, ML /sec),
  // e lista de outro perfil, é sempre barrado.
  if (!motivo || !MOTIVOS_SEM_LINK.includes(motivo) || destinoAfiliadoValido(o.url_afiliado)) return motivo;
  return getDb().prepare("SELECT 1 FROM ofertas_legado WHERE oferta_id = ? AND url = ?").get(o.id, o.url_afiliado) ? null : motivo;
}

function filtro() {
  const { palavras_bloqueadas, substituto_palavras } = getConfigOperacao();
  return (t: string) => aplicarPalavrasBloqueadas(t, palavras_bloqueadas, substituto_palavras);
}

/** Legenda sugerida (o dono edita antes de mandar; a Esteira usa sem edicao). */
export function legendaSugerida(ofertas: Oferta[], titulo = TITULO_PADRAO): string {
  const fixas = getConfigOperacao().hashtags_feed;
  return filtro()(ofertas.length === 1 ? legendaPost(ofertas[0], fixas) : legendaCarrossel(tituloCapa(titulo), ofertas, fixas));
}

/**
 * Slide i do carrossel em PNG: 0 e a capa, 1..N as ofertas e N+1 o CTA (so com ate 8 ofertas).
 * Com 1 oferta, i = 0 e o post de 1 produto (com o ACHADO 0N).
 */
export async function arteFeed(ofertas: Oferta[], i: number, opcoes: { tema: string; categoria: string; titulo: string }): Promise<Buffer> {
  const filtrar = filtro();
  const n = ofertas.length;
  const tema = escolherTema(lerTemas(), opcoes.tema);
  const base = { formato: "feed" as const, modelo: modeloComIdentidade(), tema, categoria: opcoes.categoria.slice(0, 24), numero: 1 };
  const limpa = (o: Oferta) => ({ ...o, titulo: filtrar(o.titulo), cupom: filtrar(o.cupom) });
  if (n === 1) return gerarArteAchado({ ...base, ofertas: [limpa(ofertas[0])], numero: numeroAchado(ofertas[0].id, false) });
  if (i === 0) return gerarArteAchado({ ...base, ofertas: [], capa: { titulo: filtrar(tituloCapa(opcoes.titulo)), total: n } });
  if (i <= n) return gerarArteAchado({ ...base, ofertas: [limpa(ofertas[i - 1])], carrossel: { indice: i, total: n } });
  return gerarArteAchado({ ...base, ofertas: [], cta: { total: n } });
}

/** Quantas imagens o post leva: 1, ou capa + ofertas + CTA (o CTA cai com 9). */
export const slidesDoFeed = (n: number) => (n === 1 ? 1 : n + 1 + (n <= MAX_COM_CTA ? 1 : 0));

/** Arte em JPEG para o Instagram (nao aceita PNG com transparencia). */
async function jpeg(png: Buffer, temaId: string): Promise<Buffer> {
  return sharp(png).flatten({ background: escolherTema(lerTemas(), temaId).paleta.fundo }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

/** Trava contra dois cliques seguidos virarem dois posts (mesma janela do story do grupo). */
const recentes = new Map<string, number>();

export async function mandarFeed(p: {
  ids: string[];
  canal_id: string;
  tema: string;
  categoria: string;
  legenda: string;
  envio: EnvioFeed;
  /** Titulo da capa do carrossel. */
  titulo?: string;
}): Promise<{ ok: boolean; simulado?: boolean; detalhe: string }> {
  const r = ofertasDoFeed(p.ids);
  if ("erro" in r) return { ok: false, detalhe: r.erro };
  const n = r.ofertas.length;
  if (n > 1 && limiteCarrossel(n)) return { ok: false, detalhe: limiteCarrossel(n) };
  const legenda = filtro()(p.legenda.trim());
  const motivo = conferirLegenda(legenda);
  if (motivo) return { ok: false, detalhe: motivo };

  // O feed não leva o link, mas a /bio leva: a mesma regra do envio vale (destino reconhecido e a sua tag; só oferta legado com destino não reconhecido é poupada).
  for (const x of r.ofertas) {
    const bloqueio = bloqueioDeLinkNoFeed(x);
    if (bloqueio) return { ok: false, detalhe: bloqueio };
  }

  const o = r.ofertas[0];
  const titulo = p.titulo || "";
  const destino = `${PREFIXO_BUFFER}${p.canal_id}`;
  // Aceito (ou simulado): uma linha por oferta, para todas aparecerem na /bio. Erro: so a primeira.
  // conexao_id "feed": a /bio aceita sem o canal estar na Esteira, e o limite da Esteira nao conta
  // publicar_em: quando o post sai no Instagram (a /bio so mostra depois disso)
  const registrar = (status: string, detalhe: string, publicarEm = "") => {
    const inserir = getDb().prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em, publicar_em) VALUES (?, ?, 'feed', 'buffer', ?, ?, ?, ?, ?, ?)"
    );
    const quando = new Date().toISOString();
    for (const x of status === "erro" ? [o] : r.ofertas) {
      inserir.run(gerarId("env"), x.id, destino, status, n > 1 ? `Carrossel com ${n} ofertas. ${detalhe}` : detalhe, legenda, quando, publicarEm);
    }
  };

  if (getConfigOperacao().modo_teste) {
    registrar("simulado", MSG_MODO_TESTE);
    return { ok: true, simulado: true, detalhe: "Modo teste: só simulado, nada foi ao Buffer." };
  }
  const chave = `${p.ids.join(",")}::${p.canal_id}`;
  if (Date.now() - (recentes.get(chave) || 0) < 8000) return { ok: false, detalhe: "Esse post acabou de ser enviado. Espere alguns segundos." };
  recentes.set(chave, Date.now());

  let res: { ok: boolean; detalhe: string; publicar_em?: string };
  try {
    const imagens: Buffer[] = [];
    for (let i = 0; i < slidesDoFeed(n); i++) imagens.push(await jpeg(await arteFeed(r.ofertas, i, { tema: p.tema, categoria: p.categoria, titulo }), p.tema));
    res = await publicarFeedNoBuffer(p.canal_id, imagens, legenda, p.envio);
  } catch (e) {
    res = { ok: false, detalhe: e instanceof Error ? e.message : "Falha ao gerar a arte." };
  }
  // So o post de 1 produto mostra o ACHADO 0N; o carrossel usa o contador 1/N
  if (res.ok && n === 1) numeroAchado(o.id, true);
  if (!res.ok) recentes.delete(chave);
  registrar(res.ok ? "enviado" : "erro", res.detalhe, res.publicar_em);
  return { ok: res.ok, detalhe: res.detalhe };
}

const CHAVE_RASCUNHO = "feed_rascunho_carrossel";
/** Quantas das melhores ofertas do dia entram no rascunho da Esteira. */
const OFERTAS_RASCUNHO = 5;

export interface RascunhoCarrossel {
  dia: string;
  ids: string[];
  titulo: string;
  status: "pendente" | "enviado" | "dispensado";
  detalhe: string;
}

function gravarRascunho(r: RascunhoCarrossel) {
  getDb()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(CHAVE_RASCUNHO, JSON.stringify(r));
}

/**
 * Rascunho de carrossel do dia para a Esteira: as melhores ofertas de hoje (nota da oferta), com foto e preco.
 * A Esteira nao posta feed sozinha: monta 1 rascunho por dia na primeira leitura e o dono aprova com um clique.
 * Com menos de 2 ofertas boas ainda nao monta (tenta de novo na proxima leitura).
 */
export function rascunhoDoDia(): RascunhoCarrossel | null {
  const db = getDb();
  const dia = diaBrasil();
  const linha = db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(CHAVE_RASCUNHO) as { valor: string } | undefined;
  try {
    const salvo = linha ? (JSON.parse(linha.valor) as RascunhoCarrossel) : null;
    if (salvo?.dia === dia) return salvo;
  } catch {
    /* rascunho estragado: monta outro */
  }
  const candidatas = db
    .prepare(
      "SELECT * FROM ofertas WHERE criado_em >= ? AND status != 'descartada' AND (imagem_url LIKE 'https://%' OR imagem_url LIKE '/fotos/%') AND preco > 0 ORDER BY criado_em DESC LIMIT 200"
    )
    .all(inicioDoDiaISO()) as unknown as Oferta[];
  // Oferta com destino bloqueado não entra no rascunho: o automático segue para a próxima.
  const melhores = candidatas
    .filter((o) => !bloqueioDeLinkNoFeed(o))
    .map((o) => ({ o, nota: notaOferta(o).nota }))
    .sort((a, b) => b.nota - a.nota)
    .slice(0, OFERTAS_RASCUNHO)
    .map((x) => x.o.id);
  if (melhores.length < 2) return null;
  const r: RascunhoCarrossel = { dia, ids: melhores, titulo: TITULO_PADRAO, status: "pendente", detalhe: "" };
  gravarRascunho(r);
  return r;
}

/** Um clique: manda o rascunho com o modelo da legenda (sem edicao), tema padrao e na fila do Buffer. */
export async function aprovarRascunho(canalId?: string): Promise<{ ok: boolean; simulado?: boolean; detalhe: string }> {
  const r = rascunhoDoDia();
  if (!r || r.status !== "pendente") return { ok: false, detalhe: "Não há rascunho de carrossel pendente hoje." };
  const ofertas = ofertasDoFeed(r.ids);
  if ("erro" in ofertas) return { ok: false, detalhe: ofertas.erro };
  // Sem canal escolhido: o primeiro Instagram que publica sozinho (o pessoal so por lembrete)
  const canais = getConfigOperacao().modo_teste ? [] : await canaisFeedBuffer();
  const canal = canalId || (canais.find((c) => !c.so_lembrete) || canais[0])?.id || "";
  if (!canal && !getConfigOperacao().modo_teste) return { ok: false, detalhe: "Conecte um Instagram no Buffer em Redes." };
  const res = await mandarFeed({
    ids: r.ids,
    canal_id: canal,
    tema: "",
    categoria: "",
    titulo: r.titulo,
    legenda: legendaSugerida(ofertas.ofertas, r.titulo),
    envio: { modo: "fila" },
  });
  // Modo teste so simula: o rascunho continua pendente para aprovar de verdade depois
  if (res.ok && !res.simulado) gravarRascunho({ ...r, status: "enviado", detalhe: res.detalhe });
  return res;
}

export function dispensarRascunho() {
  const r = rascunhoDoDia();
  if (r) gravarRascunho({ ...r, status: "dispensado" });
}
