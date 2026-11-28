import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { z } from "zod";
import { NOMES_LOJAS, type LojaDetectada } from "@/lib/mensagem-oferta";

const urlHttp = z.string().url().refine((valor) => /^https?:\/\//i.test(valor), "URL deve usar http ou https.");

const atualizacaoOferta = z.object({
  status: z.string().min(1).optional(),
  titulo: z.string().trim().min(1, "Titulo nao pode ficar vazio.").optional(),
  preco: z.number().finite().min(0, "Preco deve ser maior ou igual a zero.").optional(),
  cupom: z.string().optional(),
  loja: z.enum(Object.keys(NOMES_LOJAS) as [LojaDetectada, ...LojaDetectada[]]).optional(),
  preco_antigo: z.number().finite().min(0).nullable().optional(),
  desconto_pct: z.number().int().min(0).max(100).nullable().optional(),
  url_afiliado: urlHttp.optional(),
  imagem_url: z.union([z.literal(""), urlHttp]).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  const existente = db.prepare("SELECT id FROM ofertas WHERE id = ?").get(id);
  if (!existente) {
    return NextResponse.json({ erro: "Oferta nao encontrada." }, { status: 404 });
  }
  const validacao = atualizacaoOferta.safeParse(await req.json().catch(() => null));
  if (!validacao.success) {
    return NextResponse.json({ erro: validacao.error.issues[0]?.message || "Dados invalidos." }, { status: 400 });
  }
  const campos = Object.entries(validacao.data).filter(([, valor]) => valor !== undefined);
  if (campos.length) {
    const set = campos.map(([campo]) => `${campo} = ?`).join(", ");
    db.prepare(`UPDATE ofertas SET ${set} WHERE id = ?`).run(...campos.map(([, valor]) => valor), id);
  }

  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id);
  return NextResponse.json({ oferta });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  db.prepare("DELETE FROM ofertas WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
