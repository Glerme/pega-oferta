import { NextResponse } from "next/server";
import { getDestino, getLandingAtiva, getLandingDb } from "@/lib/landing";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ canal: string }> }) {
  const { canal } = await params;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || req.url;
  const landing = getLandingAtiva();
  const fallback = new URL(landing ? "/lp" : "/vitrine", baseUrl);
  if (!landing || (canal !== "whatsapp" && canal !== "telegram")) return NextResponse.redirect(fallback, 302);
  const enabled = canal === "whatsapp" ? landing.whatsapp_ativo : landing.telegram_ativo;
  const target = getDestino(landing, canal);
  if (!enabled || !target) return NextResponse.redirect(fallback, 302);
  getLandingDb().prepare(`UPDATE landing_pages SET cliques_${canal} = cliques_${canal} + 1 WHERE id = ?`).run(landing.id);
  const destUrl = new URL(target, baseUrl);
  if (target.startsWith("/entrar/")) {
    const utmSource = new URL(req.url).searchParams.get("utm_source");
    if (utmSource) destUrl.searchParams.set("utm_source", utmSource.slice(0, 40));
  }
  return NextResponse.redirect(destUrl, 302);
}
