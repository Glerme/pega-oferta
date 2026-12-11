import { NextResponse } from "next/server";
import { getConfigOperacao, getDb, type Oferta } from "@/lib/db";
import { canaisFeedBuffer, lerEnvioFeed } from "@/lib/buffer";
import { aprovarRascunho, dispensarRascunho, legendaSugerida, limiteCarrossel, mandarFeed, ofertasDoFeed, rascunhoDoDia } from "@/lib/feed";

export const dynamic = "force-dynamic";

const lerIds = (v: unknown) =>
  (typeof v === "string" ? v.split(",") : Array.isArray(v) ? v.map(String) : []).map((s) => s.trim()).filter(Boolean).slice(0, 20);

/** Rascunho de carrossel do dia (Esteira), com o resumo das ofertas para o cartao. */
function rascunho() {
  const r = rascunhoDoDia();
  if (!r) return null;
  const db = getDb();
  const ofertas = r.ids
    .map((id) => db.prepare("SELECT id, titulo, preco, imagem_url, loja FROM ofertas WHERE id = ?").get(id) as Pick<Oferta, "id" | "titulo" | "preco" | "imagem_url" | "loja"> | undefined)
    .filter(Boolean);
  return { ...r, ofertas };
}

/**
 * GET ?ids=a,b&titulo=: legenda sugerida (post de 1 produto ou carrossel) e canais do Instagram.
 * GET ?rascunho=1: o rascunho de carrossel do dia da Esteira.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.has("rascunho")) return NextResponse.json({ rascunho: rascunho(), modo_teste: getConfigOperacao().modo_teste });
  const ids = lerIds(q.get("ids"));
  const r = ofertasDoFeed(ids);
  const limite = ids.length > 1 ? limiteCarrossel(ids.length) : "";
  let canais: Awaited<ReturnType<typeof canaisFeedBuffer>> = [];
  let erro_canais = "";
  try {
    canais = await canaisFeedBuffer();
  } catch (e) {
    erro_canais = e instanceof Error ? e.message : "Não deu para listar os canais do Buffer.";
  }
  return NextResponse.json({
    legenda: "erro" in r ? "" : legendaSugerida(r.ofertas, q.get("titulo") || undefined),
    erro: "erro" in r ? r.erro : limite,
    canais: canais.map((c) => ({ id: c.id, nome: c.nome, so_lembrete: c.so_lembrete })),
    erro_canais,
    modo_teste: getConfigOperacao().modo_teste,
  });
}

/**
 * Manda o post de feed ao Buffer: { ids, canal_id, tema, categoria, titulo, legenda, envio: { modo, quando } }.
 * { acao: "aprovar_rascunho" | "dispensar_rascunho" }: rascunho do dia da Esteira.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (b.acao === "aprovar_rascunho") {
    const r = await aprovarRascunho(typeof b.canal_id === "string" ? b.canal_id : undefined);
    return NextResponse.json({ ...r, rascunho: rascunho() }, { status: r.ok ? 200 : 400 });
  }
  if (b.acao === "dispensar_rascunho") {
    dispensarRascunho();
    return NextResponse.json({ ok: true, rascunho: rascunho() });
  }
  const envio = lerEnvioFeed(b.envio);
  if ("erro" in envio) return NextResponse.json({ ok: false, detalhe: envio.erro }, { status: 400 });
  const texto = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
  const r = await mandarFeed({
    ids: lerIds(b.ids),
    canal_id: texto("canal_id"),
    tema: texto("tema"),
    categoria: texto("categoria").trim(),
    titulo: texto("titulo"),
    legenda: texto("legenda"),
    envio,
  });
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
