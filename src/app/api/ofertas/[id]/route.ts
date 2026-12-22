import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { z } from "zod";
import { NOMES_LOJAS, type LojaDetectada } from "@/lib/mensagem-oferta";
import { reavaliarSemFoto } from "@/lib/grupos";
import { temFoto } from "@/lib/disparador";
import { destinoAfiliadoValido } from "@/lib/destino-link";

const urlHttp = (campo: string, genero = "inválido") => z.string({
  invalid_type_error: `${campo} deve ser um texto.`,
}).url(`${campo} ${genero}.`).refine((valor) => /^https?:\/\//i.test(valor), `${campo} deve usar http ou https.`);

const atualizacaoOferta = z.object({
  status: z.enum(["nova", "aprovada", "enviada", "descartada"], { errorMap: () => ({ message: "Status inválido." }) }).optional(),
  titulo: z.string({ invalid_type_error: "Título deve ser um texto." }).trim().min(1, "Título não pode ficar vazio.").optional(),
  preco: z.number({ invalid_type_error: "Preço deve ser um número." }).finite("Preço deve ser um número finito.").min(0, "Preço deve ser maior ou igual a zero.").optional(),
  cupom: z.string({ invalid_type_error: "Cupom deve ser um texto." }).optional(),
  loja: z.enum(Object.keys(NOMES_LOJAS) as [LojaDetectada, ...LojaDetectada[]], {
    errorMap: (issue) => ({ message: issue.code === "invalid_type" ? "Loja deve ser um texto." : "Loja inválida." }),
  }).optional(),
  preco_antigo: z.number({ invalid_type_error: "Preço antigo deve ser um número." }).finite("Preço antigo deve ser um número finito.").min(0, "Preço antigo deve ser maior ou igual a zero.").nullable().optional(),
  desconto_pct: z.number({ invalid_type_error: "Desconto deve ser um número inteiro de 0 a 100." }).int("Desconto deve ser um número inteiro de 0 a 100.").min(0, "Desconto deve ser um número inteiro de 0 a 100.").max(100, "Desconto deve ser um número inteiro de 0 a 100.").nullable().optional(),
  url_afiliado: urlHttp("Link de afiliado").optional(),
  imagem_url: z.union([z.literal(""), urlHttp("Imagem", "inválida")], {
    errorMap: () => ({ message: "Imagem deve ser uma URL http ou https válida." }),
  }).optional(),
}, { invalid_type_error: "JSON inválido: envie um objeto." });

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  const existente = db.prepare("SELECT id, url_afiliado FROM ofertas WHERE id = ?").get(id) as { id: string; url_afiliado: string } | undefined;
  if (!existente) {
    return NextResponse.json({ erro: "Oferta nao encontrada." }, { status: 404 });
  }
  const validacao = atualizacaoOferta.safeParse(await req.json().catch(() => null));
  if (!validacao.success) {
    return NextResponse.json({ erro: validacao.error.issues[0]?.message || "Dados invalidos." }, { status: 400 });
  }
  const novoDestino = validacao.data.url_afiliado;
  if (novoDestino !== undefined && novoDestino !== existente.url_afiliado && !destinoAfiliadoValido(novoDestino)) {
    return NextResponse.json({ erro: "Link de afiliado deve ser de uma loja ou afiliado reconhecido." }, { status: 400 });
  }
  const campos = Object.entries(validacao.data).filter(([, valor]) => valor !== undefined);
  if (campos.length) {
    const set = campos.map(([campo]) => `${campo} = ?`).join(", ");
    db.prepare(`UPDATE ofertas SET ${set} WHERE id = ?`).run(...campos.map(([, valor]) => valor), id);
    if (novoDestino !== undefined && novoDestino !== existente.url_afiliado) db.prepare("DELETE FROM ofertas_legado WHERE oferta_id = ?").run(id);
    if (temFoto(validacao.data.imagem_url)) reavaliarSemFoto(id);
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
