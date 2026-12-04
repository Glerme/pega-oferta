import fs from "node:fs";
import path from "node:path";
import { NOME_FOTO, pastaFotos, tipoDaFoto } from "@/lib/fotos";

export const dynamic = "force-dynamic";

/** Foto de oferta guardada em dados/fotos. Publica de proposito: o WhatsApp/Telegram precisam abrir sem login. */
export async function GET(_req: Request, context: { params: Promise<{ arquivo: string }> }) {
  const { arquivo } = await context.params;
  if (!NOME_FOTO.test(arquivo)) return new Response("Nao encontrada", { status: 404 });
  try {
    const dados = fs.readFileSync(path.join(pastaFotos(), arquivo));
    return new Response(new Uint8Array(dados), {
      headers: { "Content-Type": tipoDaFoto(arquivo), "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Nao encontrada", { status: 404 });
  }
}
