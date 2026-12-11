import { NextResponse } from "next/server";
import { dispararOferta, dispararOfertaEmGrupos } from "@/lib/disparador";
import { lerTemas } from "@/lib/arte-story";
import { escolherTema } from "@/lib/arte-temas";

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
    /** Story do Instagram pelo Buffer: com adesivo de link (lembrete no celular). */
    lembrete?: boolean;
    /** Envio pelo modal de Arte: a mesma arte da previa (Achado com esse tema e categoria). */
    tema?: string;
    categoria?: string;
  };

  // Disparo direto para grupos escolhidos do WhatsApp (com foto do produto).
  // Clique manual: o usuario decidiu na hora, entao nao passa pelas travas.
  if ((body.destinos || []).some((d) => d.trim())) {
    const r = await dispararOfertaEmGrupos(id, body.destinos || [], {
      instancia: body.instancia,
      mensagemCustom: body.mensagem_custom,
      ignorarTravas: true,
      lembrete: body.lembrete === true,
      achado:
        typeof body.tema === "string"
          ? { tema: escolherTema(lerTemas(), body.tema), categoria: typeof body.categoria === "string" ? body.categoria.trim() : "" }
          : undefined,
    });
    if (!r) {
      return NextResponse.json({ ok: false, erro: "Oferta nao encontrada." }, { status: 404 });
    }
    return NextResponse.json(r);
  }

  const resultado = await dispararOferta(id, Boolean(body.ignorar_travas));
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 422 });
}
