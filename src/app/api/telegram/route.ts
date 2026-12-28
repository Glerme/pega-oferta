import { NextResponse } from "next/server";
import { PREFIXO_TELEGRAM } from "@/lib/canais";
import { lerCorpo } from "@/lib/corpo";
import { getDb } from "@/lib/db";
import { adicionarGrupo, listarGrupos, removerGrupo } from "@/lib/grupos";
import { acharCanal, ErroTelegram, lerRegrasTelegram, ligarBot, listarBots, procurarCanais, salvarRegrasTelegram, tirarBot } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const estado = () => ({
  bots: listarBots(),
  regras: lerRegrasTelegram(),
  texto_whatsapp: (getDb().prepare("SELECT template_mensagem AS t FROM marcas ORDER BY criado_em LIMIT 1").get() as { t: string } | undefined)?.t || "",
});

export async function GET() {
  return NextResponse.json(estado());
}

export async function POST(req: Request) {
  const b = await lerCorpo<{ acao?: string; token?: string; bot?: string; canal?: string; regras?: unknown }>(req, "acao", "token", "bot", "canal");
  try {
    switch (b.acao) {
      case "ligar":
        await ligarBot(b.token || "");
        return NextResponse.json(estado());
      case "desligar":
        for (const g of listarGrupos("telegram")) if (g.instancia === b.bot) removerGrupo(g.jid);
        tirarBot(b.bot || "");
        return NextResponse.json(estado());
      case "procurar": {
        const ja = new Set(listarGrupos("telegram").map((g) => g.jid));
        return NextResponse.json({ canais: (await procurarCanais(b.bot || "")).filter((c) => !ja.has(`${PREFIXO_TELEGRAM}${c.id}`)) });
      }
      case "adicionar": {
        const c = await acharCanal(b.bot || "", b.canal || "");
        return NextResponse.json({ grupo: adicionarGrupo(`${PREFIXO_TELEGRAM}${c.id}`, c.nome, b.bot || "") });
      }
      case "regras":
        salvarRegrasTelegram(b.regras && typeof b.regras === "object" ? b.regras : {});
        return NextResponse.json(estado());
      default:
        return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof ErroTelegram) return NextResponse.json({ erro: e.message }, { status: 422 });
    throw e;
  }
}
