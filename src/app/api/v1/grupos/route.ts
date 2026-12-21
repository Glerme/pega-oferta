import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { listarCategoriasGrupo, listarGrupos } from "@/lib/grupos";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

export async function GET(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json(
      { erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." },
      { status: 401 }
    );
  }
  const filtros = {
    grupos_configurados: listarGrupos().map(({
      jid, nome, instancia, nichos, palavras_incluir, palavras_excluir, categorias_ids, exige_tema_pokemon,
      lojas, desconto_min, preco_min, preco_max,
    }) => ({
      jid, nome, instancia, nichos, palavras_incluir, palavras_excluir, categorias_ids, exige_tema_pokemon,
      lojas, desconto_min, preco_min, preco_max,
    })),
    categorias_personalizadas: listarCategoriasGrupo(),
  };
  try {
    const [stRes, grRes] = await Promise.all([
      fetch(`${WA_URL}/status`, { cache: "no-store", headers: cabecalhosWhatsapp() }),
      fetch(`${WA_URL}/grupos?instancia=todas`, { cache: "no-store", headers: cabecalhosWhatsapp() }),
    ]);
    const st = stRes.ok ? await stRes.json() : { instancias: [] };
    const gr = grRes.ok ? await grRes.json() : { grupos: [] };
    return NextResponse.json({
      instancias: st.instancias || [],
      grupos: gr.grupos || [],
      ...filtros,
    });
  } catch {
    return NextResponse.json({ erro: "Servico WhatsApp offline.", instancias: [], grupos: [], ...filtros }, { status: 503 });
  }
}
