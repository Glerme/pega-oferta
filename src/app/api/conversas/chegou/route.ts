import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { receberMensagem, receberMudanca, receberPresenca, type EventoZap } from "@/lib/conversas";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { atenderQuemChamou } from "@/lib/responder-sozinho";
import { atenderDono, ehDoDono } from "@/lib/zap-dono";

export const dynamic = "force-dynamic";

/** Resumo e comandos so para o numero de quem manda no painel. O resto e atendido como qualquer pessoa. */
async function atender(e: EventoZap) {
  const dono = ehDoDono(e);
  if (dono && (await atenderDono(e))) return;
  await atenderQuemChamou(e, dono);
}

/** So o servico local do WhatsApp entra aqui: nem quem esta logado pode inventar mensagem. */
export async function POST(req: Request) {
  if (!ehChamadaInterna(req.headers)) return NextResponse.json({ erro: "Só o serviço do WhatsApp." }, { status: 403 });
  const e = await lerCorpo<EventoZap>(req);
  if (e.evento === "presenca") receberPresenca(e);
  else if (e.evento === "mudou" || e.evento === "arquivo") receberMudanca(e);
  else if (e.evento === "mensagem") {
    // Conversa com voce mesmo nao entra na lista. A do seu outro numero entra, com a resposta do comando junto
    const guardada = e.eu ? {} : receberMensagem(e);
    atender(e).catch((erro) => console.error("[resposta]", erro instanceof Error ? erro.message : erro));
    return NextResponse.json(guardada);
  }
  return NextResponse.json({});
}
