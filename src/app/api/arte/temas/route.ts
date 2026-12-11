import { lerTemas, salvarTemas } from "@/lib/arte-story";
import { PALETAS_PRONTAS, validarTemas } from "@/lib/arte-temas";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ ...lerTemas(), paletas: PALETAS_PRONTAS });
}

/** Troca a lista inteira de temas (a tela sempre manda tudo). */
export async function PUT(req: Request) {
  const r = validarTemas(await req.json().catch(() => null));
  if ("erro" in r) return Response.json({ erro: r.erro }, { status: 400 });
  salvarTemas(r.temas);
  return Response.json(r.temas);
}
