import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const POR_PAGINA = 25;
const STATUS = ["enviado", "simulado", "erro", "bloqueado"];

/** Historico dos posts nas outras redes, paginado, com busca e filtro por status e canal. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const pagina = Math.max(1, Math.floor(Number(p.get("pagina")) || 1));
  const filtros = ["e.canal = 'buffer'"];
  const args: string[] = [];
  const status = p.get("status") || "";
  if (STATUS.includes(status)) {
    filtros.push("e.status = ?");
    args.push(status);
  }
  const canais = (p.get("canais") || "").split(",").filter((c) => /^[A-Za-z0-9_-]{1,64}$/.test(c));
  if (canais.length) {
    filtros.push(`e.destino IN (${canais.map(() => "?").join(",")})`);
    args.push(...canais.map((c) => `buffer:${c}`));
  }
  const busca = (p.get("busca") || "").trim().slice(0, 80);
  if (busca) {
    filtros.push("o.titulo LIKE ? ESCAPE '\\'");
    args.push(`%${busca.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  }
  const onde = filtros.join(" AND ");
  const db = getDb();
  const de = "FROM envios e LEFT JOIN ofertas o ON o.id = e.oferta_id";

  const total = (db.prepare(`SELECT COUNT(*) AS n ${de} WHERE ${onde}`).get(...args) as { n: number }).n;
  const itens = db
    .prepare(
      `SELECT e.id, e.destino, e.status, e.detalhe, e.criado_em,
              COALESCE(o.titulo, CASE e.oferta_id WHEN 'story_grupo' THEN 'Story do grupo' ELSE '' END) AS titulo, COALESCE(o.imagem_url, '') AS imagem_url,
              COALESCE(o.preco, 0) AS preco, COALESCE(o.loja, '') AS loja
       ${de} WHERE ${onde} ORDER BY e.criado_em DESC LIMIT ? OFFSET ?`
    )
    .all(...args, POR_PAGINA, (pagina - 1) * POR_PAGINA);
  // Contagem por status com os outros filtros, para os numeros nas abas de status
  const semStatus = filtros.filter((f) => f !== "e.status = ?").join(" AND ");
  const argsSemStatus = STATUS.includes(status) ? args.filter((_, i) => i !== 0) : args;
  const porStatus = Object.fromEntries(
    (db.prepare(`SELECT e.status, COUNT(*) AS n ${de} WHERE ${semStatus} GROUP BY e.status`).all(...argsSemStatus) as Array<{ status: string; n: number }>).map(
      (r) => [r.status, r.n]
    )
  );
  return NextResponse.json({ itens, total, pagina, paginas: Math.max(1, Math.ceil(total / POR_PAGINA)), por_status: porStatus });
}
