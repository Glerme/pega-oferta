import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { criarTokenApi, listarTokensApi, nivelValido, revogarTokenApi } from "@/lib/api-tokens";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ tokens: listarTokensApi() });
}

export async function POST(req: Request) {
  const body = await lerCorpo<{ nome?: string; nivel?: string }>(req, "nome", "nivel");
  const criado = criarTokenApi((body.nome || "").trim().slice(0, 60) || "Agente", nivelValido(body.nivel) ?? "ler");
  return NextResponse.json({ ok: true, token: criado }, { status: 201 });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ erro: "id obrigatorio." }, { status: 400 });
  }
  const ok = revogarTokenApi(id);
  return NextResponse.json({ ok });
}
