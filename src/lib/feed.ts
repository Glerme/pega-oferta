/**
 * Post de feed do Instagram pelo Buffer (ENG-4): arte 1080x1350 do layout Achado e legenda pronta.
 * Mesmo caminho do story: respeita o modo teste, registra em envios e so gasta o ACHADO 0N se o Buffer aceitar.
 */
import sharp from "sharp";
import { gerarId, getConfigOperacao, getDb, type Oferta } from "./db";
import { gerarArteAchado } from "./arte-achado";
import { lerTemas, modeloComIdentidade, numeroAchado } from "./arte-story";
import { escolherTema } from "./arte-temas";
import { PREFIXO_BUFFER, publicarFeedNoBuffer, type EnvioFeed } from "./buffer";
import { aplicarPalavrasBloqueadas } from "./filtro-oferta";
import { legendaPost } from "./legenda-feed";
import { MSG_MODO_TESTE } from "./disparador";

/** Limite de legenda do Instagram. */
const MAX_LEGENDA = 2200;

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

function filtro() {
  const { palavras_bloqueadas, substituto_palavras } = getConfigOperacao();
  return (t: string) => aplicarPalavrasBloqueadas(t, palavras_bloqueadas, substituto_palavras);
}

/** Legenda sugerida (o dono edita antes de mandar). */
export function legendaSugerida(ofertas: Oferta[]): string {
  const filtrar = filtro();
  const o = ofertas[0];
  return filtrar(legendaPost(o, getConfigOperacao().hashtags_feed));
}

/** Arte do post de 1 produto em JPEG (o Instagram nao aceita PNG com transparencia). */
async function artePost(o: Oferta, temaId: string, categoria: string): Promise<Buffer> {
  const filtrar = filtro();
  const tema = escolherTema(lerTemas(), temaId);
  const png = await gerarArteAchado({
    ofertas: [{ ...o, titulo: filtrar(o.titulo), cupom: filtrar(o.cupom) }],
    formato: "feed",
    modelo: modeloComIdentidade(),
    tema,
    categoria: categoria.slice(0, 24),
    numero: numeroAchado(o.id, false),
  });
  return sharp(png).flatten({ background: tema.paleta.fundo }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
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
}): Promise<{ ok: boolean; simulado?: boolean; detalhe: string }> {
  const r = ofertasDoFeed(p.ids);
  if ("erro" in r) return { ok: false, detalhe: r.erro };
  if (r.ofertas.length !== 1) return { ok: false, detalhe: "O post de feed leva 1 oferta." };
  const legenda = filtro()(p.legenda.trim());
  const motivo = conferirLegenda(legenda);
  if (motivo) return { ok: false, detalhe: motivo };

  const o = r.ofertas[0];
  const destino = `${PREFIXO_BUFFER}${p.canal_id}`;
  const registrar = (status: string, detalhe: string) =>
    getDb()
      .prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'buffer', ?, ?, ?, ?, ?)"
      )
      .run(gerarId("env"), o.id, destino, status, detalhe, legenda, new Date().toISOString());

  if (getConfigOperacao().modo_teste) {
    registrar("simulado", MSG_MODO_TESTE);
    return { ok: true, simulado: true, detalhe: "Modo teste: só simulado, nada foi ao Buffer." };
  }
  const chave = `${p.ids.join(",")}::${p.canal_id}`;
  if (Date.now() - (recentes.get(chave) || 0) < 8000) return { ok: false, detalhe: "Esse post acabou de ser enviado. Espere alguns segundos." };
  recentes.set(chave, Date.now());

  let res: { ok: boolean; detalhe: string };
  try {
    res = await publicarFeedNoBuffer(p.canal_id, [await artePost(o, p.tema, p.categoria)], legenda, p.envio);
  } catch (e) {
    res = { ok: false, detalhe: e instanceof Error ? e.message : "Falha ao gerar a arte." };
  }
  if (res.ok) numeroAchado(o.id, true);
  else recentes.delete(chave);
  registrar(res.ok ? "enviado" : "erro", res.detalhe);
  return res;
}
