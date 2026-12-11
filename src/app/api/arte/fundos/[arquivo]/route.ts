import fs from "node:fs";
import path from "node:path";
import { pastaArtes, tipoDaFoto } from "@/lib/fotos";
import { RE_ARQUIVO_ARTE } from "@/lib/arte-temas";

export const dynamic = "force-dynamic";

/** Miniatura da arte de fundo para o painel (a /api exige login). */
export async function GET(_req: Request, context: { params: Promise<{ arquivo: string }> }) {
  const { arquivo } = await context.params;
  if (!RE_ARQUIVO_ARTE.test(arquivo)) return new Response("Nao encontrada", { status: 404 });
  try {
    const dados = fs.readFileSync(path.join(pastaArtes(), arquivo));
    return new Response(new Uint8Array(dados), {
      headers: { "Content-Type": tipoDaFoto(arquivo), "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Nao encontrada", { status: 404 });
  }
}
