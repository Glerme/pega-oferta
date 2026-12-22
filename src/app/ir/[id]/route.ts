import { NextResponse } from "next/server";
import { getDb, type Oferta } from "@/lib/db";
import { destinoAfiliadoValido, destinoHistoricoValido } from "@/lib/destino-link";
import { listaDeOutroPerfil } from "@/lib/afiliado";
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
  // Oferta nova ou com destino trocado: só lojas e afiliados reconhecidos. O legado é a marca da migração.
  const legado = oferta && db.prepare("SELECT 1 FROM ofertas_legado WHERE oferta_id = ? AND url = ?").get(id, oferta.url_afiliado);
  // Lista de outro perfil do ML que nunca foi enviada: não leva ao canal dele. Link já publicado (com envio) segue.
  const marca = oferta && (db.prepare("SELECT mercadolivre_tag FROM marcas WHERE id = ?").get(oferta.marca_id) as { mercadolivre_tag: string } | undefined);
  const nuncaEnviada = !db.prepare("SELECT 1 FROM envios WHERE oferta_id = ? AND status = 'enviado' LIMIT 1").get(id);
  if (!oferta || !(destinoAfiliadoValido(url) || (legado && destinoHistoricoValido(url))) || (nuncaEnviada && listaDeOutroPerfil(url, marca?.mercadolivre_tag))) {
    return new NextResponse(null, { status: 302, headers: { Location: "/vitrine", "Cache-Control": "no-store" } });
  }

  db.prepare("UPDATE ofertas SET cliques = cliques + 1 WHERE id = ?").run(id);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}