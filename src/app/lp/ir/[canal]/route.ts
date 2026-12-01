import { NextResponse } from "next/server";
import { getDestino, getLandingAtiva, getLandingDb, type LandingPage } from "@/lib/landing";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ canal: string }> }) {
  const { canal } = await params;
  const landing = getLandingAtiva();
  const fallback = new URL(landing ? "/lp" : "/vitrine", req.url);
  if (!landing || (canal !== "whatsapp" && canal !== "telegram")) return NextResponse.redirect(fallback, 302);
  const enabled = canal === "whatsapp" ? landing.whatsapp_ativo : landing.telegram_ativo;
  const target = getDestino(landing, canal);
  if (!enabled || !target) return NextResponse.redirect(fallback, 302);
  getLandingDb().prepare(`UPDATE landing_pages SET cliques_${canal} = cliques_${canal} + 1 WHERE id = ?`).run(landing.id);
  return NextResponse.redirect(new URL(target, req.url), 302);
}
