import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { buscarProdutosAliExpress, salvarCredenciaisAliExpress, statusAliExpressApi } from "@/lib/aliexpress-api";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  return NextResponse.json(statusAliExpressApi());
}

/** Salva App Key e Secret e ja testa com uma busca de 1 produto. */
export async function PATCH(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { app_key?: unknown; secret?: unknown };
  const appKey = typeof body.app_key === "string" ? body.app_key.slice(0, 64) : "";
  const secret = typeof body.secret === "string" ? body.secret.slice(0, 128) : undefined;
  salvarCredenciaisAliExpress(appKey, secret);
  const status = statusAliExpressApi();
  if (!status.configurado) return NextResponse.json({ ...status, teste: null });
  const r = await buscarProdutosAliExpress("pokemon", { porPagina: 1 });
  return NextResponse.json({ ...status, teste: r.ok ? { ok: true, produtos: r.produtos.length } : r });
}
