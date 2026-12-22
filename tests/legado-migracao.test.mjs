import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-legado-"));
process.env.PEGA_DADOS_DIR = pasta;
await registrar();
const { migrarOfertasLegado } = await import("../src/lib/db.ts");

// Sem espera por bloqueio: uma conexão que encontra a outra escrevendo falha na hora, de forma determinística.
function banco(arquivo) {
  const d = new DatabaseSync(arquivo);
  d.exec("PRAGMA busy_timeout = 0; PRAGMA journal_mode = WAL;");
  return d;
}

// Logo depois que B lê a sentinela, o "outro processo" A tenta migrar: reproduz a intercalação da subida simultânea.
function aposChecagem(b, aoChecar) {
  return new Proxy(b, {
    get(alvo, prop) {
      const valor = Reflect.get(alvo, prop);
      if (prop !== "prepare") return typeof valor === "function" ? valor.bind(alvo) : valor;
      return (sql) => {
        const st = alvo.prepare(sql);
        if (!sql.includes("__migrado") || !/^\s*SELECT/i.test(sql)) return st;
        return { get: (...args) => { const r = st.get(...args); aoChecar(); return r; } };
      };
    },
  });
}

test("migração do legado de /ir: checagem e marcação serializadas; intercalar dois processos não falha nem duplica", () => {
  const arquivo = path.join(pasta, "corrida.db");
  const semente = banco(arquivo);
  semente.exec("CREATE TABLE ofertas (id TEXT PRIMARY KEY, url_afiliado TEXT)");
  for (let i = 0; i < 50; i++) semente.prepare("INSERT INTO ofertas VALUES (?, ?)").run(`o${i}`, `https://l${i}.example/`);
  semente.close();

  const a = banco(arquivo);
  const b = banco(arquivo);
  let tentativaA = "nao-rodou";
  const bComHook = aposChecagem(b, () => {
    if (tentativaA !== "nao-rodou") return;
    try { migrarOfertasLegado(a); tentativaA = "migrou"; } catch (e) { tentativaA = `bloqueado:${e.message}`; }
  });

  migrarOfertasLegado(bComHook); // sem serialização, o outro processo grava a sentinela antes e esta chamada lança UNIQUE
  assert.match(tentativaA, /^bloqueado/, "o outro processo não escreve enquanto a migração está em curso");
  migrarOfertasLegado(a); // depois do COMMIT de B: vê a sentinela e não faz nada

  const c = banco(arquivo);
  assert.equal(c.prepare("SELECT COUNT(*) n FROM ofertas_legado WHERE oferta_id = '__migrado'").get().n, 1);
  assert.equal(c.prepare("SELECT COUNT(*) n FROM ofertas_legado WHERE oferta_id != '__migrado'").get().n, 50);
  // Oferta criada depois nunca vira legado, mesmo com nova chamada.
  c.prepare("INSERT INTO ofertas VALUES ('nova', 'https://n.example/')").run();
  migrarOfertasLegado(c);
  assert.equal(c.prepare("SELECT COUNT(*) n FROM ofertas_legado WHERE oferta_id = 'nova'").get().n, 0);
  for (const d of [a, b, c]) d.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});
