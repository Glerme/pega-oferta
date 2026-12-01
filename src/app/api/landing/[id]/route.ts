import { NextResponse } from "next/server";
import { getLandingDb, validarLink, type LandingPage } from "@/lib/landing";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const landing = getLandingDb().prepare("SELECT * FROM landing_pages WHERE id = ?").get(id) as LandingPage | undefined;
  return landing ? NextResponse.json({ landing }) : NextResponse.json({ erro: "Landing não encontrada." }, { status: 404 });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ erro: "JSON inválido." }, { status: 400 }); }
  if (typeof body.nome === "string" && !body.nome.trim()) return NextResponse.json({ erro: "Nome não pode ficar vazio." }, { status: 400 });
  if ((body.whatsapp_link && (typeof body.whatsapp_link !== "string" || !validarLink(body.whatsapp_link, "whatsapp"))) || (body.telegram_link && (typeof body.telegram_link !== "string" || !validarLink(body.telegram_link, "telegram")))) return NextResponse.json({ erro: "Link inválido: use um link oficial do WhatsApp (chat.whatsapp.com / wa.me) ou Telegram (t.me)." }, { status: 400 });
  if (body.whatsapp_modo !== undefined && body.whatsapp_modo !== "manual" && body.whatsapp_modo !== "cascata") return NextResponse.json({ erro: "Modo de WhatsApp inválido." }, { status: 400 });
  const db = getLandingDb();
  const current = db.prepare("SELECT * FROM landing_pages WHERE id = ?").get(id) as LandingPage | undefined;
  if (!current) return NextResponse.json({ erro: "Landing não encontrada." }, { status: 404 });
  const updated: LandingPage = { ...current,
    nome: typeof body.nome === "string" ? body.nome.trim().slice(0, 120) : current.nome,
    html: typeof body.html === "string" ? body.html : current.html,
    whatsapp_ativo: typeof body.whatsapp_ativo === "boolean" ? Number(body.whatsapp_ativo) : current.whatsapp_ativo,
    whatsapp_modo: body.whatsapp_modo === "manual" || body.whatsapp_modo === "cascata" ? body.whatsapp_modo : current.whatsapp_modo,
    whatsapp_link: typeof body.whatsapp_link === "string" ? body.whatsapp_link : current.whatsapp_link,
    cascata_slug: typeof body.cascata_slug === "string" ? body.cascata_slug : current.cascata_slug,
    telegram_ativo: typeof body.telegram_ativo === "boolean" ? Number(body.telegram_ativo) : current.telegram_ativo,
    telegram_link: typeof body.telegram_link === "string" ? body.telegram_link : current.telegram_link,
    atualizado_em: new Date().toISOString(),
  };
  db.prepare(`UPDATE landing_pages SET nome=?,html=?,whatsapp_ativo=?,whatsapp_modo=?,whatsapp_link=?,cascata_slug=?,telegram_ativo=?,telegram_link=?,atualizado_em=? WHERE id=?`).run(
    updated.nome, updated.html, updated.whatsapp_ativo, updated.whatsapp_modo, updated.whatsapp_link, updated.cascata_slug, updated.telegram_ativo, updated.telegram_link, updated.atualizado_em, id);
  return NextResponse.json({ landing: updated });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const result = getLandingDb().prepare("DELETE FROM landing_pages WHERE id = ?").run(id);
  return Number(result.changes) ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "Landing não encontrada." }, { status: 404 });
}
