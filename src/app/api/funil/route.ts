import { NextResponse } from "next/server";
import { canalValido } from "@/lib/canais";
import { abrirNotas, fichaDa } from "@/lib/curadoria";
import { expirarOfertasAntigas, getDb, type Oferta } from "@/lib/db";
import { destinosDaOferta, lerFunil } from "@/lib/funil";
import { saidasDaOferta } from "@/lib/ofertas-tela";
import { responderSeMudou } from "@/lib/versao";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const oferta = q.get("oferta");
  if (oferta) {
    const linha = getDb().prepare("SELECT * FROM ofertas WHERE id = ?").get(oferta) as Oferta | undefined;
    if (!linha) return NextResponse.json({ erro: "Oferta não encontrada." }, { status: 404 });
    return NextResponse.json({ oferta: linha, destinos: destinosDaOferta(oferta), saidas: saidasDaOferta(oferta), nota: abrirNotas()(linha), ficha: fichaDa(oferta) });
  }
  expirarOfertasAntigas();
  const texto = (k: string) => (q.get(k) || "").trim() || undefined;
  return responderSeMudou(req, () =>
    lerFunil({ canal: canalValido(q.get("canal")), dias: q.get("dias") === "7" ? 7 : 1, jid: texto("destino"), loja: texto("loja"), nicho: texto("nicho"), busca: texto("q") })
  );
}
