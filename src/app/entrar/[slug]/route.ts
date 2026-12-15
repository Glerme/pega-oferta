import { NextResponse } from "next/server";
import { registrarCliqueCascata } from "@/lib/ad-analytics";
import { getDbV3, type GrupoCascata } from "@/lib/db-v3";
import { dimensoesUtm, parametrosUtm, repassarUtms } from "@/lib/utm";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const db = getDbV3();
  const grupos = db
    .prepare(
      "SELECT * FROM grupos_cascata WHERE campanha_slug = ? AND ativo = 1 ORDER BY ordem ASC"
    )
    .all(slug) as unknown as GrupoCascata[];

  if (grupos.length === 0) {
    return NextResponse.redirect(new URL("/vitrine", req.url));
  }

  // Primeiro grupo abaixo do limite; se todos estiverem lotados, cai no ultimo
  const escolhido =
    grupos.find((g) => g.membros_atuais < g.limite_membros) ||
    grupos[grupos.length - 1]!;

  const utms = parametrosUtm(new URL(req.url).searchParams);
  const convite = repassarUtms(new URL(escolhido.link_convite), utms);
  if (req.method === "GET") registrarCliqueCascata(slug, escolhido.id, dimensoesUtm(utms));
  return NextResponse.redirect(convite, { status: 302, headers: { "Cache-Control": "no-store" } });
}
