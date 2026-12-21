import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "busca-rank-migracao-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados, WHATSAPP_URL: "http://wa.invalid" });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

test("prioridade antiga (sem grupo) passa a valer so para o grupo da fonte da oferta", async () => {
  const { getDb } = await import("../src/lib/db.ts");
  const db = getDb();
  const marca = db.prepare("SELECT id FROM marcas LIMIT 1").get().id;
  const agora = new Date().toISOString();
  const oferta = (id, fonte) => db.prepare(
    `INSERT INTO ofertas (id, marca_id, fonte_id, titulo, loja, preco, url_original, url_afiliado, hash_dedup, status, cliques, exemplo, criado_em)
     VALUES (?, ?, ?, 't', 'aliexpress', 10, 'https://x.test/p', 'https://x.test/a', ?, 'nova', 0, 0, ?)`
  ).run(id, marca, fonte, `aliexpress:${id}`, agora);
  oferta("ofr_a", "fnt_a");
  oferta("ofr_sem_busca", "fnt_nenhuma");
  db.exec(`
    CREATE TABLE buscas_termos (jid TEXT PRIMARY KEY, fonte_id TEXT NOT NULL);
    INSERT INTO buscas_termos VALUES ('grupo-a@g.us', 'fnt_a'), ('grupo-b@g.us', 'fnt_b');
    CREATE TABLE oferta_busca_rank (oferta_id TEXT PRIMARY KEY, prioridade INTEGER NOT NULL DEFAULT 0, motivo TEXT NOT NULL DEFAULT '',
      queda REAL NOT NULL DEFAULT 0, desconto REAL NOT NULL DEFAULT 0, vendas REAL NOT NULL DEFAULT 0, avaliacao REAL NOT NULL DEFAULT 0,
      termo TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL);
    INSERT INTO oferta_busca_rank (oferta_id, prioridade, motivo, criado_em) VALUES ('ofr_a', 3, 'Preço-alvo de R$ 40,00 atingido (R$ 40,00)', '${agora}'), ('ofr_sem_busca', 2, 'x', '${agora}');
  `);

  const { getDbV3 } = await import("../src/lib/db-v3.ts");
  getDbV3();
  const cols = db.prepare("PRAGMA table_info(oferta_busca_rank)").all().map((c) => c.name);
  assert.ok(cols.includes("jid"));
  assert.deepEqual(
    db.prepare("SELECT jid, oferta_id, prioridade, motivo FROM oferta_busca_rank").all().map((r) => ({ ...r })),
    [{ jid: "grupo-a@g.us", oferta_id: "ofr_a", prioridade: 3, motivo: "Preço-alvo de R$ 40,00 atingido (R$ 40,00)" }],
    "so o grupo dono da busca fica com a prioridade; sem dono, descarta",
  );
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'oferta_busca_rank_antiga'").get(), undefined);
});
