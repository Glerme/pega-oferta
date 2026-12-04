import crypto from "node:crypto";
import { gerarId, getDb } from "./db";
import { COOKIE_NOME, usuarioPorCookie } from "./auth";
import { ehChamadaInterna, iguaisSemVazarTempo } from "./segredo-interno";

export interface ApiTokenRow {
  id: string;
  nome: string;
  token: string;
  prefixo: string;
  escopos: string;
  ultimo_uso: string | null;
  criado_em: string;
  ativo: number;
}

let inicializado = false;

export function getDbTokens() {
  const db = getDb();
  if (!inicializado) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS api_tokens (
        id TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        prefixo TEXT NOT NULL,
        escopos TEXT NOT NULL DEFAULT 'ofertas,cupons,disparar,grupos',
        ultimo_uso TEXT,
        criado_em TEXT NOT NULL,
        ativo INTEGER NOT NULL DEFAULT 1
      );
    `);
    inicializado = true;
  }
  return db;
}

export function criarTokenApi(nome: string, escopos = "ofertas,cupons,disparar,grupos"): ApiTokenRow {
  const db = getDbTokens();
  const id = gerarId("tok");
  const segredo = crypto.randomBytes(24).toString("hex");
  const token = `po_live_${segredo}`;
  const prefixo = `${token.slice(0, 14)}...${token.slice(-4)}`;
  const criadoEm = new Date().toISOString();

  db.prepare(
    `INSERT INTO api_tokens (id, nome, token, prefixo, escopos, ultimo_uso, criado_em, ativo)
     VALUES (?, ?, ?, ?, ?, NULL, ?, 1)`
  ).run(id, nome.trim() || "Token API", token, prefixo, escopos, criadoEm);

  return {
    id,
    nome: nome.trim() || "Token API",
    token,
    prefixo,
    escopos,
    ultimo_uso: null,
    criado_em: criadoEm,
    ativo: 1,
  };
}

export function listarTokensApi(): Array<Omit<ApiTokenRow, "token"> & { token_preview: string }> {
  const db = getDbTokens();
  const rows = db
    .prepare("SELECT id, nome, prefixo, escopos, ultimo_uso, criado_em, ativo FROM api_tokens WHERE ativo = 1 ORDER BY criado_em DESC")
    .all() as unknown as Array<Omit<ApiTokenRow, "token">>;
  return rows.map((r) => ({ ...r, token_preview: r.prefixo }));
}

export function revogarTokenApi(id: string): boolean {
  const db = getDbTokens();
  const res = db.prepare("DELETE FROM api_tokens WHERE id = ?").run(id);
  return res.changes > 0;
}

/** Le um cookie do cabecalho Cookie de um pedido. */
export function lerCookie(headers: Headers, nome: string): string | null {
  const bruto = headers.get("cookie") || "";
  for (const parte of bruto.split(";")) {
    const i = parte.indexOf("=");
    if (i === -1) continue;
    if (parte.slice(0, i).trim() === nome) {
      try {
        return decodeURIComponent(parte.slice(i + 1).trim());
      } catch {
        return parte.slice(i + 1).trim();
      }
    }
  }
  return null;
}

/** Token enviado em Authorization: Bearer ... ou x-api-key. */
export function tokenDoPedido(headers: Headers): string {
  const auth = (headers.get("authorization") || "").trim();
  const xKey = (headers.get("x-api-key") || "").trim();
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return bearer || xKey;
}

/** O token de API (ou a PEGA_OFERTA_API_KEY) e valido? Retorna o nome de quem usou, ou null. */
export function validarTokenApi(candidato: string): string | null {
  if (!candidato) return null;
  const envKey = (process.env.PEGA_OFERTA_API_KEY || "").trim();
  if (envKey && iguaisSemVazarTempo(candidato, envKey)) return "env";

  const db = getDbTokens();
  const row = db
    .prepare("SELECT id, nome FROM api_tokens WHERE token = ? AND ativo = 1 LIMIT 1")
    .get(candidato) as { id: string; nome: string } | undefined;
  if (!row) return null;
  db.prepare("UPDATE api_tokens SET ultimo_uso = ? WHERE id = ?").run(new Date().toISOString(), row.id);
  return row.nome;
}

/**
 * Autentica a /api/v1. Vale: token de API, PEGA_OFERTA_API_KEY, sessao do painel
 * ou o segredo interno (servico do WhatsApp e coletor). Sem nada disso, nega.
 */
export function autenticarApiV1(req: Request): { ok: boolean; origem?: string } {
  if (ehChamadaInterna(req.headers)) return { ok: true, origem: "interno" };

  const nome = validarTokenApi(tokenDoPedido(req.headers));
  if (nome) return { ok: true, origem: nome };

  if (usuarioPorCookie(lerCookie(req.headers, COOKIE_NOME))) return { ok: true, origem: "painel" };

  return { ok: false };
}
