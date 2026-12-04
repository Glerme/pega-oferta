import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { dispararOferta, dispararOfertaEmGrupos, emModoTeste, MSG_MODO_TESTE } from "@/lib/disparador";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

export async function POST(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json(
      { erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." },
      { status: 401 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    oferta_id?: string;
    destinos?: string[];
    instancia?: string;
    texto?: string;
    imagem_url?: string;
    ignorar_travas?: boolean;
  };

  // Caso 1: disparo livre de texto/imagem para um ou mais grupos via API/OpenBot
  if (!body.oferta_id && body.texto?.trim() && Array.isArray(body.destinos) && body.destinos.length > 0) {
    if (emModoTeste()) {
      return NextResponse.json({
        ok: true,
        simulado: true,
        detalhe: MSG_MODO_TESTE,
        resultados: body.destinos.map((destino) => ({ destino, ok: true, simulado: true })),
      });
    }
    const resultados = [];
    for (const destino of body.destinos) {
      const r = await fetch(`${WA_URL}/enviar`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
        body: JSON.stringify({
          destino,
          texto: body.texto.trim(),
          ...(body.instancia ? { instancia: body.instancia } : {}),
          ...(body.imagem_url ? { imagem_url: body.imagem_url } : {}),
        }),
      }).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : { ok: false, erro: "WhatsApp offline" };
      resultados.push({ destino, ok: Boolean(r?.ok && d.ok), ...d });
    }
    return NextResponse.json({
      ok: resultados.some((x) => x.ok),
      resultados,
    });
  }

  // Caso 2: disparar uma oferta existente por ID
  if (!body.oferta_id) {
    return NextResponse.json(
      { erro: "Informe oferta_id ou (texto + destinos)." },
      { status: 400 }
    );
  }

  // Oferta pra grupos escolhidos: mesmo caminho do painel (confere link e tag, respeita o modo
  // teste e as travas; ignorar_travas: true passa por cima das travas, como o clique manual).
  if (Array.isArray(body.destinos) && body.destinos.length > 0) {
    const r = await dispararOfertaEmGrupos(body.oferta_id, body.destinos, {
      instancia: body.instancia,
      ignorarTravas: Boolean(body.ignorar_travas),
    });
    if (!r) return NextResponse.json({ erro: "Oferta nao encontrada." }, { status: 404 });
    return NextResponse.json(r);
  }

  const res = await dispararOferta(body.oferta_id, Boolean(body.ignorar_travas));
  return NextResponse.json(res, { status: res.ok ? 200 : 422 });
}
