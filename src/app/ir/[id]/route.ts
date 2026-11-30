import { NextResponse } from "next/server";
import { getDb, type Oferta } from "@/lib/db";
import { limparUrlPlaceholder } from "@/lib/mensagem-oferta";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id) as
    | Oferta
    | undefined;

  if (!oferta || !oferta.url_afiliado) {
    // Atras do proxy, req.url vem com o host interno (localhost:3000); usa a URL publica.
    return NextResponse.redirect(new URL("/vitrine", process.env.NEXT_PUBLIC_APP_URL || req.url));
  }

  db.prepare("UPDATE ofertas SET cliques = cliques + 1 WHERE id = ?").run(id);
  return NextResponse.redirect(limparUrlPlaceholder(oferta.url_afiliado), { status: 302 });
}