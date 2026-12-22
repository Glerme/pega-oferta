// ENG-32: aprovada de marca existente sem conexão ativa não trava o ciclo das conexões antigas nem ocupa as vagas dele.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-sem-conexao-"));
Object.assign(process.env, { PEGA_DADOS_DIR: pasta, PEGA_OFERTA_API_KEY: "" });
await registrar();

// Rede simulada: o webhook responde 200; nada sai de verdade
let chamadas = [];
globalThis.fetch = async (url) => {
  chamadas.push(String(url));
  return new Response("ok", { status: 200 });
};

const { getDb, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { salvarConfigAutomacao } = await import("../src/lib/db-v4.ts");
const { executarCicloAutomacao } = await import("../src/lib/automacao.ts");

const db = getDb();
after(() => { db.close(); fs.rmSync(pasta, { recursive: true, force: true }); });

const agora = Date.now();
const iso = (deslocamentoMs) => new Date(agora + deslocamentoMs).toISOString();
let seq = 0;
/** Mais novas primeiro no ciclo: deslocamento maior = mais cedo na ordem. */
function oferta(id, marca, deslocamentoMs, status = "aprovada") {
  const url = `https://www.amazon.com.br/dp/B00000${++seq}?tag=exemplo-20`;
  db.prepare(`INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em)
    VALUES (?, ?, ?, 'amazon', 80, ?, ?, 'https://img.pega.test/p.jpg', ?, ?, ?)`).run(id, marca, `Oferta ${id}`, url, url, id, status, iso(deslocamentoMs));
}
const status = (id) => db.prepare("SELECT status FROM ofertas WHERE id = ?").get(id).status;
const marca = (id) => db.prepare("INSERT INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em) VALUES (?, ?, ?, 'exemplo-20', '{{titulo}}', ?)").run(id, id, id, iso(0));

beforeEach(() => {
  chamadas = [];
  db.exec("DELETE FROM envios; DELETE FROM ofertas; DELETE FROM conexoes; DELETE FROM marcas");
  marca("viva");
  marca("sem");
  marca("nenhuma");
  db.prepare("INSERT INTO conexoes (id, marca_id, tipo, nome, destino, endpoint, ativa, criado_em) VALUES ('c1', 'viva', 'webhook', 'Hook', 'x', 'https://8.8.8.8/hook', 1, ?)").run(iso(0));
  db.prepare("INSERT INTO conexoes (id, marca_id, tipo, nome, destino, endpoint, ativa, criado_em) VALUES ('c2', 'sem', 'webhook', 'Hook2', 'x', 'https://8.8.4.4/hook', 0, ?)").run(iso(0));
  salvarConfigAutomacao({ ativo: true, coletar_rss: false, checar_monitores: false, disparar_aprovadas: true });
  salvarConfigOperacao({ modo_teste: false, horario_inicio: "00:00", horario_fim: "00:00", limite_diario: 1000, intervalo_segundos: 0, intervalo_max_segundos: 0 });
});

test("marca sem conexão ativa na frente não segura a de outra marca, e continua aprovada", async () => {
  oferta("sem1", "sem", 2000);
  oferta("viva1", "viva", 1000);
  const r = await executarCicloAutomacao(true);
  assert.equal(r.envios_feitos, 1);
  assert.equal(status("viva1"), "enviada");
  assert.equal(status("sem1"), "aprovada");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM envios WHERE oferta_id = 'sem1'").get().n, 0);
});

test("marca sem conexão nenhuma também é pulada e continua aprovada", async () => {
  oferta("nenhuma1", "nenhuma", 2000);
  oferta("viva1", "viva", 1000);
  const r = await executarCicloAutomacao(true);
  assert.equal(r.envios_feitos, 1);
  assert.equal(status("viva1"), "enviada");
  assert.equal(status("nenhuma1"), "aprovada");
});

test("mais de 20 sem conexão na frente não ocupam as vagas do corte", async () => {
  for (let i = 0; i < 25; i++) oferta(`sem${i}`, "sem", 10_000 + i);
  for (let i = 0; i < 4; i++) oferta(`ok${i}`, "viva", 1000 - i);
  const r = await executarCicloAutomacao(true);
  assert.equal(r.envios_feitos, 3);
  assert.deepEqual([0, 1, 2, 3].map((i) => status(`ok${i}`)), ["enviada", "enviada", "enviada", "aprovada"]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ofertas WHERE status = 'aprovada' AND marca_id = 'sem'").get().n, 25);
});

test("quando a conexão volta, a oferta aprovada sai normalmente", async () => {
  oferta("sem1", "sem", 2000);
  oferta("viva1", "viva", 1000);
  await executarCicloAutomacao(true);
  assert.equal(status("sem1"), "aprovada");
  db.prepare("UPDATE conexoes SET ativa = 1 WHERE id = 'c2'").run();
  const r = await executarCicloAutomacao(true);
  assert.equal(r.envios_feitos, 1);
  assert.equal(status("sem1"), "enviada");
});

test("falha passageira com conexão ativa segue como antes: continua aprovada e o ciclo para", async () => {
  globalThis.fetch = async () => { throw new Error("rede fora"); };
  oferta("a", "viva", 2000);
  oferta("b", "viva", 1000);
  const r = await executarCicloAutomacao(true);
  globalThis.fetch = async (url) => { chamadas.push(String(url)); return new Response("ok", { status: 200 }); };
  assert.equal(r.envios_feitos, 0);
  assert.equal(status("a"), "aprovada");
  assert.equal(status("b"), "aprovada");
});

test("modo teste não muda: marca sem conexão é simulada como antes", async () => {
  salvarConfigOperacao({ modo_teste: true });
  oferta("sem1", "sem", 2000);
  const r = await executarCicloAutomacao(true);
  assert.equal(r.envios_feitos, 1);
  assert.equal(status("sem1"), "enviada");
});
