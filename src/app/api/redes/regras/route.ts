import { NextResponse } from "next/server";
import { NICHOS } from "@/lib/nichos";
import { LOJAS_OFICIAIS } from "@/lib/afiliado";
import { ehDestinoRede, listarGrupos } from "@/lib/grupos";
import { lerRegrasRedes, salvarRegrasRedes, validarRegras } from "@/lib/regras-redes";
import { aplicarRegrasEmTodos, previaDasRegras } from "@/lib/regras-redes-canais";

export const dynamic = "force-dynamic";

function estado() {
  const regras = lerRegrasRedes();
  return {
    regras,
    nichos: NICHOS.map((n) => ({ id: n.id, nome: n.nome })),
    lojas: LOJAS_OFICIAIS,
    canais: listarGrupos().filter((g) => ehDestinoRede(g.jid)).length,
    previa: previaDasRegras(regras),
  };
}

export async function GET() {
  return NextResponse.json(estado());
}

/** simular: previa com as regras da tela, sem salvar. salvar: guarda e refaz a fila de todos os canais. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { acao?: string; regras?: unknown };
  const r = validarRegras(body.regras);
  if ("erro" in r) return NextResponse.json({ erro: r.erro }, { status: 400 });
  if (body.acao === "simular") return NextResponse.json({ previa: previaDasRegras(r.regras) });
  if (body.acao !== "salvar") return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
  salvarRegrasRedes(r.regras);
  const canais = aplicarRegrasEmTodos(r.regras);
  return NextResponse.json({ ...estado(), aplicadas: canais });
}
