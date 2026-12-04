import { NextResponse } from "next/server";
import {
  TERMOS_VERSAO,
  definirFontesTerceiros,
  fontesTerceirosLiberadas,
  registrarAceiteTermos,
  termosAceitos,
} from "@/lib/termos";

export const dynamic = "force-dynamic";

// Login exigido pelo middleware (toda a /api).
export async function GET() {
  return NextResponse.json({
    versao: TERMOS_VERSAO,
    aceitos: termosAceitos(),
    fontes_terceiros: fontesTerceirosLiberadas(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    acao?: "aceitar" | "fontes_terceiros";
    liberar?: boolean;
    ciente?: boolean;
  };

  if (body.acao === "aceitar") {
    registrarAceiteTermos();
    return NextResponse.json({ ok: true, aceitos: true });
  }

  if (body.acao === "fontes_terceiros") {
    // Ligar exige a confirmacao explicita de que a pessoa assume a responsabilidade
    if (body.liberar && body.ciente !== true) {
      return NextResponse.json(
        { erro: "Confirme que você é responsável por respeitar os termos desses sites." },
        { status: 400 }
      );
    }
    definirFontesTerceiros(Boolean(body.liberar));
    return NextResponse.json({ ok: true, fontes_terceiros: fontesTerceirosLiberadas() });
  }

  return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
}
