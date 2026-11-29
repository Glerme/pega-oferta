import { NextResponse } from "next/server";
import { dispararOferta, dispararOfertaEmGrupos } from "@/lib/disparador";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    ignorar_travas?: boolean;
    destinos?: string[];
    instancia?: string;
    mensagem_custom?: string;
  };

  // Disparo direto para grupos escolhidos do WhatsApp (com foto do produto).
  // Clique manual: o usuario decidiu na hora, entao nao passa pelas travas.
  if ((body.destinos || []).some((d) => d.trim())) {
    const r = await dispararOfertaEmGrupos(id, body.destinos || [], {
      instancia: body.instancia,
      mensagemCustom: body.mensagem_custom,
      ignorarTravas: true,
    });
    if (!r) {
      return NextResponse.json({ ok: false, erro: "Oferta nao encontrada." }, { status: 404 });
    }
    return NextResponse.json(r);
  }

  const resultado = await dispararOferta(id, Boolean(body.ignorar_travas));
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 422 });
}
