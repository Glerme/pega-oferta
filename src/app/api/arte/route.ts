import { getConfigOperacao, getDb, type Oferta } from "@/lib/db";
import { aplicarPalavrasBloqueadas } from "@/lib/filtro-oferta";
import { lerTemas, modeloComIdentidade, numeroAchado } from "@/lib/arte-story";
import { gerarArteAchado } from "@/lib/arte-achado";
import { escolherTema } from "@/lib/arte-temas";
import { arteFeed, limiteCarrossel, ofertasDoFeed, slidesDoFeed } from "@/lib/feed";

export const dynamic = "force-dynamic";

/**
 * PNG da arte "Achado" de 1 oferta (story ou feed) ou de 3 ofertas (feed "3 achados de hoje").
 * GET ?ids=a,b,c &formato=story|feed &tema=<id> &categoria=<texto> &sticker=1: previa, nao grava nada.
 * sticker=1: story de 1 oferta com a area do adesivo de link (modo lembrete).
 * GET ?ids=a,b,... &slide=<n> &titulo=<texto> &tema &categoria: previa do slide n do carrossel (0 capa, depois ofertas e CTA).
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  return q.has("slide") ? slideCarrossel(q) : arte(q, false);
}

async function slideCarrossel(q: URLSearchParams) {
  const ids = (q.get("ids") || "").split(",").map((s) => s.trim()).filter(Boolean);
  const limite = limiteCarrossel(ids.length);
  if (limite) return Response.json({ erro: limite }, { status: 400 });
  const r = ofertasDoFeed(ids);
  if ("erro" in r) return Response.json({ erro: r.erro }, { status: 400 });
  const i = Math.floor(Number(q.get("slide")));
  if (!(i >= 0 && i < slidesDoFeed(ids.length))) return Response.json({ erro: "Slide inválido." }, { status: 400 });
  try {
    const png = await arteFeed(r.ofertas, i, { tema: q.get("tema") || "", categoria: q.get("categoria") || "", titulo: q.get("titulo") || "" });
    return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ erro: e instanceof Error ? e.message : "Falha ao gerar a arte." }, { status: 500 });
  }
}

/** Download: mesmo corpo do GET em JSON; sai como anexo e reserva o numero do achado (POST, para um link de fora nao gastar numero). */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const q = new URLSearchParams();
  for (const k of ["ids", "formato", "tema", "categoria", "sticker"]) if (typeof b[k] === "string") q.set(k, b[k] as string);
  return arte(q, true);
}

async function arte(q: URLSearchParams, baixar: boolean) {
  const ids = (q.get("ids") || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (ids.length !== 1 && ids.length !== 3) return Response.json({ erro: "Escolha 1 ou 3 ofertas." }, { status: 400 });
  const db = getDb();
  const ofertas = ids.map((id) => db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id) as Oferta | undefined);
  if (ofertas.some((o) => !o)) return Response.json({ erro: "Oferta não encontrada." }, { status: 404 });

  const formato = q.get("formato") === "feed" ? "feed" : "story";
  // Mesmo filtro do envio ao Buffer: a arte baixada e a publicada ficam iguais
  const { palavras_bloqueadas, substituto_palavras } = getConfigOperacao();
  const filtrar = (t: string) => aplicarPalavrasBloqueadas(t, palavras_bloqueadas, substituto_palavras);
  try {
    const png = await gerarArteAchado({
      ofertas: (ofertas as Oferta[]).map((o) => ({ ...o, titulo: filtrar(o.titulo), cupom: filtrar(o.cupom) })),
      formato,
      modelo: modeloComIdentidade(),
      tema: escolherTema(lerTemas(), q.get("tema")),
      categoria: (q.get("categoria") || "").slice(0, 24),
      numero: ids.length === 1 ? numeroAchado(ids[0], baixar) : 1,
      sticker: q.get("sticker") === "1",
    });
    const nome = ids.length === 3 ? "3-achados.png" : `achado-${formato}-${ids[0].slice(0, 8)}.png`;
    return new Response(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        ...(baixar ? { "Content-Disposition": `attachment; filename="${nome}"` } : {}),
      },
    });
  } catch (e) {
    return Response.json({ erro: e instanceof Error ? e.message : "Falha ao gerar a arte." }, { status: 500 });
  }
}
