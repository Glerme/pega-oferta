import { NextResponse } from "next/server";
import { conversasLigadas, totalNaoLidas } from "@/lib/conversas";
import { getConfigOperacao } from "@/lib/db";
import { getConfigAutomacao } from "@/lib/db-v4";
import { canaisLigados, lerWhatsapp } from "@/lib/estado-painel";
import { iaLigada } from "@/lib/ia/config";
import { quebraLigada } from "@/lib/quebra";

export const dynamic = "force-dynamic";

/** O que muda no menu com a pagina parada: WhatsApp ligado ou nao, canais em uso e recursos ligados. */
export async function GET() {
  const whatsapp = await lerWhatsapp();
  const chatLigado = conversasLigadas();
  return NextResponse.json({
    whatsapp,
    canais: canaisLigados(whatsapp.conectado),
    conversas: chatLigado ? totalNaoLidas() : 0,
    conversasLigadas: chatLigado,
    quebraLigada: quebraLigada(),
    iaLigada: iaLigada(),
    buscaAtiva: getConfigAutomacao().ativo,
    modoTeste: getConfigOperacao().modo_teste,
  });
}
