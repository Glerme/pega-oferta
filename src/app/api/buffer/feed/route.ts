import { NextResponse } from "next/server";
import { getConfigOperacao } from "@/lib/db";
import { canaisFeedBuffer, lerEnvioFeed } from "@/lib/buffer";
import { legendaSugerida, mandarFeed, ofertasDoFeed } from "@/lib/feed";

export const dynamic = "force-dynamic";

const lerIds = (v: unknown) =>
  (typeof v === "string" ? v.split(",") : Array.isArray(v) ? v.map(String) : []).map((s) => s.trim()).filter(Boolean).slice(0, 20);

/** GET ?ids=a: legenda sugerida e canais do Instagram para o post de feed. */
export async function GET(req: Request) {
  const r = ofertasDoFeed(lerIds(new URL(req.url).searchParams.get("ids")));
  let canais: Awaited<ReturnType<typeof canaisFeedBuffer>> = [];
  let erro_canais = "";
  try {
    canais = await canaisFeedBuffer();
  } catch (e) {
    erro_canais = e instanceof Error ? e.message : "Não deu para listar os canais do Buffer.";
  }
  return NextResponse.json({
    legenda: "erro" in r ? "" : legendaSugerida(r.ofertas),
    erro: "erro" in r ? r.erro : "",
    canais: canais.map((c) => ({ id: c.id, nome: c.nome, so_lembrete: c.so_lembrete })),
    erro_canais,
    modo_teste: getConfigOperacao().modo_teste,
  });
}

/** Manda o post de feed ao Buffer: { ids, canal_id, tema, categoria, legenda, envio: { modo, quando } }. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const envio = lerEnvioFeed(b.envio);
  if ("erro" in envio) return NextResponse.json({ ok: false, detalhe: envio.erro }, { status: 400 });
  const texto = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
  const r = await mandarFeed({
    ids: lerIds(b.ids),
    canal_id: texto("canal_id"),
    tema: texto("tema"),
    categoria: texto("categoria").trim(),
    legenda: texto("legenda"),
    envio,
  });
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
