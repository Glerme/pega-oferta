import { NextResponse } from "next/server";
import { renderLanding, type LandingPage } from "@/lib/landing";

export const dynamic = "force-dynamic";

// Prévia de HTML não salvo: renderiza com dados reais da conta, sem gravar nada.
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ erro: "JSON inválido." }, { status: 400 }); }
  if (typeof body.html !== "string") return NextResponse.json({ erro: "HTML é obrigatório." }, { status: 400 });
  const page = { whatsapp_ativo: body.whatsapp_ativo ? 1 : 0, telegram_ativo: body.telegram_ativo ? 1 : 0 } as LandingPage;
  // Na prévia os botões não podem bater em /lp/ir (contaria clique e redirecionaria o iframe).
  const html = renderLanding(body.html, page).replaceAll("/lp/ir/", "#");
  return NextResponse.json({ html });
}
