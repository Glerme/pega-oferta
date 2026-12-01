import { NextResponse } from "next/server";
import { campanhasCascata, getLandingDb, renderLanding, validarLink, type LandingPage } from "@/lib/landing";

export const dynamic = "force-dynamic";

export async function GET() {
  const pages = getLandingDb().prepare("SELECT * FROM landing_pages ORDER BY criado_em DESC").all() as LandingPage[];
  return NextResponse.json({ landings: pages.map((landing) => ({ ...landing, html_renderizado: renderLanding(landing.html, landing) })), campanhas: campanhasCascata() });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ erro: "JSON inválido." }, { status: 400 }); }
  if (typeof body.nome !== "string" || !body.nome.trim() || typeof body.html !== "string") return NextResponse.json({ erro: "Nome e HTML são obrigatórios." }, { status: 400 });
  if ((body.whatsapp_link && !validarLink(body.whatsapp_link, "whatsapp")) || (body.telegram_link && !validarLink(body.telegram_link, "telegram"))) return NextResponse.json({ erro: "Link inválido: use uma URL HTTP/HTTPS válida." }, { status: 400 });
  if (body.whatsapp_modo && body.whatsapp_modo !== "manual" && body.whatsapp_modo !== "cascata") return NextResponse.json({ erro: "Modo de WhatsApp inválido." }, { status: 400 });
  const now = new Date().toISOString();
  const id = `lp_${crypto.randomUUID()}`;
  const db = getLandingDb();
  db.prepare(`INSERT INTO landing_pages (id,nome,html,whatsapp_ativo,whatsapp_modo,whatsapp_link,cascata_slug,telegram_ativo,telegram_link,criado_em,atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, body.nome.trim().slice(0, 120), body.html, body.whatsapp_ativo ? 1 : 0,
    body.whatsapp_modo === "cascata" ? "cascata" : "manual", typeof body.whatsapp_link === "string" ? body.whatsapp_link : "",
    typeof body.cascata_slug === "string" ? body.cascata_slug : "", body.telegram_ativo ? 1 : 0,
    typeof body.telegram_link === "string" ? body.telegram_link : "", now, now);
  const landing = db.prepare("SELECT * FROM landing_pages WHERE id = ?").get(id) as LandingPage;
  return NextResponse.json({ landing, html_renderizado: renderLanding(landing.html, landing) }, { status: 201 });
}
