import { getDb } from "./db";
import type { Canal } from "./canais";
import { inicioDoDiaISO } from "./disparador";

// O que a pessoa mandou segurar. Vale para o que sai sozinho: o botao de enviar continua mandando.

export interface Pausa {
  /** "tudo", "canal:telegram", "loja:shopee" ou "grupo:<jid>". */
  alvo: string;
  nome: string;
  /** "" = ate soltar. */
  ate: string;
}

let pronta: unknown = null;
function banco() {
  const db = getDb();
  if (pronta !== db) {
    db.exec("CREATE TABLE IF NOT EXISTS pausas (alvo TEXT PRIMARY KEY, nome TEXT NOT NULL, ate TEXT NOT NULL DEFAULT '')");
    pronta = db;
  }
  return db;
}

export function listarPausas(): Pausa[] {
  return (banco().prepare("SELECT * FROM pausas WHERE ate = '' OR ate > ? ORDER BY alvo != 'tudo', nome").all(new Date().toISOString()) as unknown as Pausa[]).map((p) => ({ ...p }));
}

export function segurar(alvo: string, nome: string, prazo: "hoje" | "" | number) {
  const ate = prazo === "hoje" ? Date.parse(inicioDoDiaISO()) + 86_400_000 : prazo ? Date.now() + prazo * 3600_000 : 0;
  banco()
    .prepare("INSERT INTO pausas (alvo, nome, ate) VALUES (?, ?, ?) ON CONFLICT(alvo) DO UPDATE SET nome = excluded.nome, ate = excluded.ate")
    .run(alvo, nome, ate ? new Date(ate).toISOString() : "");
}

/** Soltar "tudo" solta tambem o que estava segurado por canal, por loja e por grupo. */
export function soltar(alvo: string): boolean {
  const antes = listarPausas().some((p) => alvo === "tudo" || p.alvo === alvo);
  if (alvo === "tudo") banco().exec("DELETE FROM pausas");
  else banco().prepare("DELETE FROM pausas WHERE alvo = ?").run(alvo);
  return antes;
}

export function oQueEstaSeguro(): { tudo: boolean; canais: Set<Canal>; lojas: string[]; grupos: Set<string> } {
  const alvos = listarPausas().map((p) => p.alvo);
  const de = (tipo: string) => alvos.filter((a) => a.startsWith(tipo)).map((a) => a.slice(tipo.length));
  return { tudo: alvos.includes("tudo"), canais: new Set(de("canal:") as Canal[]), lojas: de("loja:"), grupos: new Set(de("grupo:")) };
}
