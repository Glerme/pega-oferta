import { NextResponse } from "next/server";
import { getLandingDb } from "@/lib/landing";

export const dynamic = "force-dynamic";
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getLandingDb();
  if (!db.prepare("SELECT 1 FROM landing_pages WHERE id = ?").get(id)) return NextResponse.json({ erro: "Landing não encontrada." }, { status: 404 });
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE landing_pages SET ativa = 0").run();
    db.prepare("UPDATE landing_pages SET ativa = 1, atualizado_em = ? WHERE id = ?").run(new Date().toISOString(), id);
    db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); throw error; }
  return NextResponse.json({ ok: true, id });
}
