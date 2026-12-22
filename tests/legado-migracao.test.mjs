import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-legado-"));
process.env.PEGA_DADOS_DIR = pasta;
await registrar();
const { getDb, migrarOfertasLegado } = await import("../src/lib/db.ts");

test("migração do legado de /ir: processos subindo juntos marcam uma só vez, sem falhar", async () => {
  const db = getDb();
  const agora = new Date().toISOString();
  for (let i = 0; i < 300; i++) {
    db.prepare(`INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, hash_dedup, criado_em)
      VALUES (?, 'm', 't', 'outra', 1, ?, ?, ?, ?)`).run(`o${i}`, `https://l${i}.pega.test/`, `https://l${i}.pega.test/`, `h${i}`, agora);
  }
  db.prepare("DELETE FROM ofertas_legado").run(); // banco "anterior à política"
  db.close();

  const filho = `
    import { registrar } from ${JSON.stringify(path.join(path.dirname(fileURLToPath(import.meta.url)), "carregador-tsx.mjs"))};
    await registrar();
    const { getDb } = await import(${JSON.stringify(path.resolve("src/lib/db.ts"))});
    getDb();
  `;
  const codigos = await Promise.all(Array.from({ length: 6 }, () => new Promise((resolve) => {
    const p = spawn(process.execPath, ["--experimental-strip-types", "--experimental-sqlite", "--input-type=module", "-e", filho], {
      env: { ...process.env, PEGA_DADOS_DIR: pasta }, stdio: "inherit",
    });
    p.on("exit", resolve);
  })));
  assert.deepEqual(codigos, [0, 0, 0, 0, 0, 0]);

  const verificar = new DatabaseSync(path.join(pasta, "pega-oferta.db"));
  assert.equal(verificar.prepare("SELECT COUNT(*) n FROM ofertas_legado WHERE oferta_id = '__migrado'").get().n, 1);
  assert.equal(verificar.prepare("SELECT COUNT(*) n FROM ofertas_legado WHERE oferta_id != '__migrado'").get().n, 300);
  // Uma oferta criada depois não vira legado em novas aberturas.
  verificar.prepare(`INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, hash_dedup, criado_em)
    VALUES ('nova', 'm', 't', 'outra', 1, 'https://n.pega.test/', 'https://n.pega.test/', 'hn', ?)`).run(new Date().toISOString());
  migrarOfertasLegado(verificar);
  assert.equal(verificar.prepare("SELECT COUNT(*) n FROM ofertas_legado WHERE oferta_id = 'nova'").get().n, 0);
  verificar.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});
