import { NextResponse } from "next/server";
import { z } from "zod";
import { JID_GRUPO_WHATSAPP, lerAnalytics, registrarMembership } from "@/lib/ad-analytics";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { ehChamadaInterna } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";

const eventoGrupo = z.object({
  group_jid: z.string().regex(JID_GRUPO_WHATSAPP),
  acao: z.enum(["add", "remove"]),
  quantidade: z.number().int().min(1).max(2000),
}).strict();

export function GET(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json(
      { erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." },
      { status: 401 }
    );
  }
  return NextResponse.json(lerAnalytics(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!ehChamadaInterna(req.headers)) {
    return NextResponse.json({ erro: "Chamada interna obrigatoria." }, { status: 403 });
  }
  const evento = eventoGrupo.safeParse(await req.json().catch(() => null));
  if (!evento.success) {
    return NextResponse.json({ erro: "Evento de grupo invalido." }, { status: 400 });
  }
  const { group_jid, acao, quantidade } = evento.data;
  registrarMembership(group_jid, acao, quantidade);
  return new Response(null, { status: 204 });
}
