import { NextResponse } from "next/server";
import { getDbV3, type Cupom } from "@/lib/db-v3";

// Rota publica (vitrine): cada visitante conta uma vez por cupom por dia, senao 3 cliques da
// mesma pessoa expiravam qualquer cupom.
const jaReportou = new Map<string, number>();
const UM_DIA = 24 * 3600 * 1000;

/**
 * IP de quem reporta, do jeito que nao da para inventar: o Cloudflare reescreve o
 * cf-connecting-ip e o proxy (Nginx/Caddy) poe o IP real no FIM do x-forwarded-for.
 * O primeiro item do x-forwarded-for vem do proprio visitante, entao nunca e usado.
 * O navegador (user-agent) tambem nao entra: trocar de navegador nao vira outra pessoa.
 */
function quemReporta(req: Request): string {
  return (
    (req.headers.get("cf-connecting-ip") || "").trim() ||
    (req.headers.get("x-forwarded-for") || "").split(",").pop()?.trim() ||
    (req.headers.get("x-real-ip") || "").trim() ||
    "sem-ip"
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const chave = `${id}::${quemReporta(req)}`;
  const agora = Date.now();
  if (jaReportou.size > 20000) {
    for (const [k, t] of jaReportou) if (agora - t > UM_DIA) jaReportou.delete(k);
    if (jaReportou.size > 20000) jaReportou.clear();
  }
  const db = getDbV3();
  const cupom = db.prepare("SELECT * FROM cupons WHERE id = ?").get(id) as Cupom | undefined;
  // Cupom inexistente nao ocupa lugar na memoria de quem ja reportou
  if (!cupom) return NextResponse.json({ erro: "Cupom nao encontrado." }, { status: 404 });
  if (agora - (jaReportou.get(chave) || 0) < UM_DIA) {
    return NextResponse.json({ ok: true, ja_reportado: true });
  }
  jaReportou.set(chave, agora);

  const novosReportes = (cupom.reportes_expirado || 0) + 1;
  const novoStatus = novosReportes >= 3 ? "expirado" : novosReportes >= 2 ? "acabando" : cupom.status;

  db.prepare("UPDATE cupons SET reportes_expirado = ?, status = ? WHERE id = ?").run(
    novosReportes,
    novoStatus,
    id
  );

  const atualizado = db.prepare("SELECT * FROM cupons WHERE id = ?").get(id);
  return NextResponse.json({ cupom: atualizado });
}