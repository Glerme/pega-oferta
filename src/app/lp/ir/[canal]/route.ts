import { NextResponse } from "next/server";
import { registrarCliqueLanding } from "@/lib/ad-analytics";
import { getDestino, getLandingAtiva } from "@/lib/landing";
import { dimensoesUtm, parametrosUtm, repassarUtms } from "@/lib/utm";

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
  const utms = parametrosUtm(new URL(req.url).searchParams);
  const destino = repassarUtms(new URL(target, baseUrl), utms);
  if (req.method === "GET") registrarCliqueLanding(landing.id, canal, dimensoesUtm(utms));
  return NextResponse.redirect(destino, { status: 302, headers: { "Cache-Control": "no-store" } });
}
