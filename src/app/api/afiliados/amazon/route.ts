import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  buscarProdutosAmazon,
  disponibilidadeAmazon,
  salvarCredenciaisAmazon,
  statusAmazonApi,
} from "@/lib/amazon-api";

export const dynamic = "force-dynamic";

function tagAmazonPrincipal(): string {
  const row = getDb()
    .prepare("SELECT amazon_tag FROM marcas WHERE length(amazon_tag) > 0 ORDER BY criado_em ASC LIMIT 1")
    .get() as { amazon_tag: string } | undefined;
  return row?.amazon_tag || "";
}

export async function GET() {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const tag = tagAmazonPrincipal();
  return NextResponse.json({
    ...statusAmazonApi(),
    disponibilidade: disponibilidadeAmazon(tag),
  });
}

/** Salva Credential ID e Secret da Amazon Creators API e testa com 1 item (se houver tag valida). */
export async function PATCH(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as {
    credential_id?: unknown;
    secret?: unknown;
    version?: unknown;
  };
  const credentialId = typeof body.credential_id === "string" ? body.credential_id.slice(0, 128) : "";
  const secret = typeof body.secret === "string" ? body.secret.slice(0, 256) : undefined;
  const version = typeof body.version === "string" ? body.version.slice(0, 8) : undefined;
  salvarCredenciaisAmazon(credentialId, secret, version);

  const status = statusAmazonApi();
  const tag = tagAmazonPrincipal();
  const disponibilidade = disponibilidadeAmazon(tag);
  if (!status.configurado) return NextResponse.json({ ...status, disponibilidade, teste: null });
  if (!disponibilidade.disponivel) {
    return NextResponse.json({
      ...status,
      disponibilidade,
      teste: { ok: false, erro: disponibilidade.motivo },
    });
  }
  const r = await buscarProdutosAmazon("livro", { porPagina: 1, partnerTag: tag });
  return NextResponse.json({
    ...status,
    disponibilidade,
    teste: r.ok ? { ok: true, produtos: r.produtos.length } : r,
  });
}
