import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "./db";

const PROCESSO = randomUUID().slice(0, 8);

/** Quanto o banco ja mudou: por outra conexao (data_version) e por esta (total_changes). */
function contadores(): [number, number] {
  const db = getDb();
  const fora = (db.prepare("PRAGMA data_version").get() as { data_version: number }).data_version;
  const daqui = (db.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
  return [fora, daqui];
}

export function versaoDoBanco(): string {
  return contadores().join(".");
}

/**
 * As telas perguntam de novo a cada poucos segundos. Se o banco nao mudou desde a ultima resposta, devolve 304
 * sem refazer a conta. O minuto entra na etiqueta porque os periodos ("ultimos 7 dias", "ultima hora") andam.
 * `memoria`: versao do que a tela mostra e nao esta no banco (quem esta digitando).
 */
export function responderSeMudou(req: Request, montar: () => unknown, memoria: string | number = 0): Response {
  const minuto = Math.floor(Date.now() / 60_000);
  const etiqueta = ([fora, daqui]: [number, number]) => `W/"${PROCESSO}.${fora}.${daqui}.${minuto}.${memoria}"`;
  const antes = contadores();
  const cabecalhos = { "Cache-Control": "private, no-cache" };
  if (req.headers.get("if-none-match") === etiqueta(antes)) {
    return new Response(null, { status: 304, headers: { ...cabecalhos, ETag: etiqueta(antes) } });
  }
  const corpo = montar();
  // Montar pode gravar (triagem). O que outra conexao gravou no meio fica para a proxima pergunta
  return NextResponse.json(corpo, { headers: { ...cabecalhos, ETag: etiqueta([antes[0], contadores()[1]]) } });
}
