import { NextResponse } from "next/server";
import { getDb, getConfigOperacao } from "@/lib/db";
import { inicioDoDiaISO } from "@/lib/disparador";

export async function GET() {
  const db = getDb();
  const envios = db
    .prepare(`
      SELECT e.*, o.titulo as oferta_titulo, o.loja as oferta_loja, o.preco as oferta_preco
      FROM envios e
      LEFT JOIN ofertas o ON o.id = e.oferta_id
      ORDER BY e.criado_em DESC
      LIMIT 100
    `)
    .all();

  const hoje = db
    .prepare(
      "SELECT COUNT(*) as total FROM envios WHERE status IN ('enviado', 'simulado') AND criado_em >= ? AND oferta_id != 'story_grupo' AND conexao_id IS NOT 'feed'"
    )
    .get(inicioDoDiaISO()) as { total: number };

  return NextResponse.json({
    envios,
    envios_hoje: hoje.total,
    config: getConfigOperacao(),
  });
}
