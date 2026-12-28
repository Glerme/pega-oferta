import type { DatabaseSync } from "node:sqlite";
import { extrairHashDedup } from "./afiliado";

/** Oferta que so anda com o seu ok: tem duvida ou a loja nao deixou conferir. Usa q (quebra) e o (ofertas). */
export const ESPERA_VOCE = "q.veredito IN ('duvidosa', 'sem_conferir') AND q.passa = 0 AND q.decisao = '' AND o.status IN ('nova', 'aprovada')";

let pronta: DatabaseSync | null = null;

/** O produto de verdade: o mesmo item vindo de fontes diferentes tem a mesma chave. */
export function chaveDoProduto(o: { url_original: string; titulo: string; hash_dedup: string }): string {
  return /^https?:/i.test(o.url_original) ? extrairHashDedup(o.url_original, o.titulo) : o.hash_dedup;
}

/**
 * Sala de quebra: quando ligada pelo dono, toda oferta que entra passa por aqui antes da fila.
 * Por padrao nasce desligada ('desligado'), tanto em banco novo quanto na migracao: desligada,
 * o gatilho nao segura oferta, nao corrige preco e nao consulta as lojas.
 */
export function prepararQuebra(db: DatabaseSync) {
  if (pronta === db) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS quebra (
      oferta_id TEXT PRIMARY KEY,
      produto TEXT NOT NULL DEFAULT '',
      veredito TEXT NOT NULL DEFAULT '',
      passa INTEGER,
      decisao TEXT NOT NULL DEFAULT '',
      motivos TEXT NOT NULL DEFAULT '[]',
      caminho TEXT NOT NULL DEFAULT '[]',
      preco_anunciado REAL NOT NULL DEFAULT 0,
      preco_loja REAL NOT NULL DEFAULT 0,
      problema_link INTEGER NOT NULL DEFAULT 0,
      lida_em TEXT NOT NULL DEFAULT '',
      proxima_em TEXT NOT NULL DEFAULT '',
      tentativas INTEGER NOT NULL DEFAULT 0,
      ia TEXT NOT NULL DEFAULT '',
      titulo_visto INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_quebra_vez ON quebra(proxima_em) WHERE proxima_em != '';
    CREATE INDEX IF NOT EXISTS idx_quebra_produto ON quebra(produto);
    CREATE INDEX IF NOT EXISTS idx_quebra_veredito ON quebra(veredito, criado_em);
    CREATE INDEX IF NOT EXISTS idx_quebra_segura ON quebra(oferta_id) WHERE passa IS NOT 1;

    CREATE TABLE IF NOT EXISTS quebra_repetidas (
      oferta_id TEXT NOT NULL,
      origem TEXT NOT NULL,
      preco REAL NOT NULL DEFAULT 0,
      cupom TEXT NOT NULL DEFAULT '',
      em TEXT NOT NULL,
      PRIMARY KEY (oferta_id, origem)
    );
    -- O que a loja diz do produto. Uma vez por produto: a mesma oferta vinda de outra fonte aproveita
    CREATE TABLE IF NOT EXISTS fichas (
      produto TEXT PRIMARY KEY,
      dados TEXT NOT NULL,
      em TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS quebra_fontes (
      origem TEXT NOT NULL,
      dia TEXT NOT NULL,
      boa INTEGER NOT NULL DEFAULT 0,
      sem_conferir INTEGER NOT NULL DEFAULT 0,
      duvidosa INTEGER NOT NULL DEFAULT 0,
      lixo INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (origem, dia)
    );

    INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('quebra_rigor', 'desligado');

    DROP TRIGGER IF EXISTS oferta_entra_na_quebra;
    CREATE TRIGGER oferta_entra_na_quebra AFTER INSERT ON ofertas
      WHEN NEW.exemplo = 0
        AND COALESCE((SELECT valor FROM configuracoes WHERE chave = 'quebra_rigor'), 'desligado') != 'desligado'
      BEGIN
        INSERT OR IGNORE INTO quebra (oferta_id, passa, decisao, preco_anunciado, proxima_em, criado_em)
        VALUES (
          NEW.id,
          CASE WHEN NEW.fonte_id = 'fnt_manual' OR NEW.status IN ('aprovada', 'enviada') THEN 1 END,
          CASE WHEN NEW.fonte_id = 'fnt_manual' OR NEW.status IN ('aprovada', 'enviada') THEN 'liberada' ELSE '' END,
          NEW.preco,
          strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
          strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        );
      END;
    CREATE TRIGGER IF NOT EXISTS oferta_apagada_sai_da_quebra AFTER DELETE ON ofertas
      BEGIN
        DELETE FROM quebra WHERE oferta_id = OLD.id;
        DELETE FROM quebra_repetidas WHERE oferta_id = OLD.id;
      END;
  `);
  pronta = db;
  historicoPorProdutoUmaVez(db);
}

/** Pechinchou e Promobit guardavam o preco pelo numero do post, e o historico nunca juntava. Troca pela chave do produto. */
function historicoPorProdutoUmaVez(db: DatabaseSync) {
  const chave = "historico_por_produto_v1";
  if (db.prepare("SELECT 1 FROM configuracoes WHERE chave = ?").get(chave)) return;
  db.exec("BEGIN");
  try {
    const ofertas = db
      .prepare("SELECT DISTINCT hash_dedup, url_original, titulo FROM ofertas WHERE hash_dedup LIKE 'pechinchou:%' OR hash_dedup LIKE 'promobit:%'")
      .all() as Array<{ hash_dedup: string; url_original: string; titulo: string }>;
    const trocar = db.prepare("UPDATE historico_precos SET hash_dedup = ? WHERE hash_dedup = ?");
    for (const o of ofertas) trocar.run(chaveDoProduto(o), o.hash_dedup);
    db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES (?, 'true')").run(chave);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
