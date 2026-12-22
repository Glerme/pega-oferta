import { NextResponse } from "next/server";
import { getDb, type Oferta } from "@/lib/db";
import { destinoHistoricoValido } from "@/lib/destino-link";
import { limparUrlPlaceholder } from "@/lib/mensagem-oferta";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id) as
    | Oferta
    | undefined;

  const url = limparUrlPlaceholder(oferta?.url_afiliado || "");
  if (!oferta || !destinoHistoricoValido(url)) {
    return new NextResponse(null, { status: 302, headers: { Location: "/vitrine", "Cache-Control": "no-store" } });
  }

  db.prepare("UPDATE ofertas SET cliques = cliques + 1 WHERE id = ?").run(id);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}