import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  buscarProdutosMercadoLivre,
  disponibilidadeMercadoLivre,
  salvarCredenciaisMercadoLivre,
  statusMercadoLivreApi,
} from "@/lib/mercadolivre-api";

export const dynamic = "force-dynamic";

function tagMlPrincipal(): string {
  const row = getDb()
    .prepare("SELECT mercadolivre_tag FROM marcas WHERE length(mercadolivre_tag) > 0 ORDER BY criado_em ASC LIMIT 1")
    .get() as { mercadolivre_tag: string } | undefined;
  return row?.mercadolivre_tag || "";
}

export async function GET() {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const tag = tagMlPrincipal();
  return NextResponse.json({
    ...statusMercadoLivreApi(),
    disponibilidade: disponibilidadeMercadoLivre(tag),
  });
}

/** Salva credenciais OAuth do Mercado Livre e testa /sites/MLB/search com 1 item (sem mascarar 403 PolicyAgent). */
export async function PATCH(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as {
    client_id?: unknown;
    client_secret?: unknown;
    refresh_token?: unknown;
  };
  const clientId = typeof body.client_id === "string" ? body.client_id.slice(0, 128) : "";
  const clientSecret = typeof body.client_secret === "string" ? body.client_secret.slice(0, 256) : undefined;
  const refreshToken = typeof body.refresh_token === "string" ? body.refresh_token.slice(0, 256) : undefined;
  salvarCredenciaisMercadoLivre(clientId, clientSecret, refreshToken);

  const status = statusMercadoLivreApi();
  const tag = tagMlPrincipal();
  const disponibilidade = disponibilidadeMercadoLivre(tag);
  if (!status.configurado) return NextResponse.json({ ...status, disponibilidade, teste: null });
  const r = await buscarProdutosMercadoLivre("pokemon", { porPagina: 1 });
  return NextResponse.json({
    ...status,
    disponibilidade,
    teste: r.ok ? { ok: true, produtos: r.produtos.length } : r,
  });
}
