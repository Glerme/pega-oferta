import { salvarArteBase64 } from "@/lib/fotos";

export const dynamic = "force-dynamic";

/** Recebe a arte de fundo de um tema (base64) e devolve o nome do arquivo em dados/artes. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { imagem?: unknown };
  const arquivo = typeof body.imagem === "string" ? salvarArteBase64(body.imagem) : "";
  if (!arquivo) return Response.json({ erro: "Envie uma imagem PNG, JPG ou WebP de até 8 MB." }, { status: 400 });
  return Response.json({ arquivo });
}
