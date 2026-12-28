import { NextResponse } from "next/server";
import { canalValido } from "@/lib/canais";
import { lerCorpo } from "@/lib/corpo";
import { getDb } from "@/lib/db";
import { decidirNosCanais } from "@/lib/ofertas-tela";

export const dynamic = "force-dynamic";

/** Manda, poe na fila ou tira a oferta de um canal inteiro. Sem canal, vale para os tres. */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const b = await lerCorpo<{ acao?: string; canal?: string }>(req, "acao", "canal");
  if (b.acao !== "mandar" && b.acao !== "fila" && b.acao !== "tirar") return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
  const canal = canalValido(b.canal);
  if (b.canal && !canal) return NextResponse.json({ erro: "Canal inválido." }, { status: 400 });
  if (!getDb().prepare("SELECT 1 FROM ofertas WHERE id = ?").get(id)) return NextResponse.json({ erro: "Essa oferta não existe mais." }, { status: 404 });
  return NextResponse.json(await decidirNosCanais(id, b.acao, canal));
}
