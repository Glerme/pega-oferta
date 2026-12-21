import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "travas-revezamento-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados, PEGA_OFERTA_API_KEY: "", WHATSAPP_URL: "http://wa.invalid" });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

// Nada sai de verdade: modo teste ligado e qualquer chamada de rede derruba o teste
globalThis.fetch = async (url) => assert.fail(`Rede inesperada: ${url}`);

const { getDb, getConfigOperacao, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { checarTravas, dispararOfertaEmGrupos, sortearIntervalo } = await import("../src/lib/disparador.ts");
const { getDbGrupos, enviarDoGrupo, rodadaDeEnvios } = await import("../src/lib/grupos.ts");

const db = getDb();
getDbGrupos();
const marca = db.prepare("SELECT id FROM marcas LIMIT 1").get().id;
db.prepare("UPDATE marcas SET amazon_tag = 'minha-20'").run();

const segAtras = (s) => new Date(Date.now() - s * 1000).toISOString();
const cfgBase = { modo_teste: true, horario_inicio: "00:00", horario_fim: "00:00", limite_diario: 1000, revezar_grupos: false };
const oferta = db.prepare(`
  INSERT INTO ofertas (id, marca_id, titulo, loja, url_original, url_afiliado, preco, desconto_pct, imagem_url, hash_dedup, criado_em)
  VALUES (?, ?, ?, 'amazon', '', ?, 100, 35, 'https://m.media-amazon.com/images/I/foto.jpg', ?, ?)
`);
let seq = 0;
/** Oferta nova na fila; semTag = link de outro afiliado (descartada no envio). */
function inserir(semTag = false) {
  const id = `of${++seq}`;
  oferta.run(id, marca, `Produto ${id}`, `https://www.amazon.com.br/dp/B0000000${seq}?tag=${semTag ? "outro-20" : "minha-20"}`, id, segAtras(-seq / 1000));
  return id;
}
const grupo = db.prepare(
  "INSERT INTO grupos_auto (jid, nome, modo, desconto_min, intervalo_envio_min, por_ciclo, criado_em) VALUES (?, ?, 'auto', 0, 0, 1, ?)"
);
const status = (jid, id) => db.prepare("SELECT status FROM grupo_esteira WHERE jid = ? AND oferta_id = ?").get(jid, id)?.status;
const ultimoEnvio = (jid) => db.prepare("SELECT ultimo_envio FROM grupos_auto WHERE jid = ?").get(jid).ultimo_envio;
const enviosPor = (destino) =>
  db.prepare("SELECT COUNT(*) AS n FROM envios WHERE destino = ? AND status = 'simulado'").get(destino).n;
const registrarEnvio = (s) =>
  db.prepare("INSERT INTO envios (id, oferta_id, canal, destino, status, criado_em) VALUES (?, 'x', 'whatsapp_baileys', 'x', 'enviado', ?)")
    .run(`env${++seq}`, segAtras(s));

beforeEach(() => {
  db.exec("DELETE FROM envios; DELETE FROM grupo_esteira; DELETE FROM grupos_auto; DELETE FROM ofertas; DELETE FROM configuracoes WHERE chave IN ('intervalo_max_segundos', 'intervalo_sorteado')");
  salvarConfigOperacao({ ...cfgBase, intervalo_segundos: 0, intervalo_max_segundos: 0 });
});

test("migração: sem máximo salvo, o intervalo fixo de 120s continua igual", () => {
  db.prepare("UPDATE configuracoes SET valor = '120' WHERE chave = 'intervalo_segundos'").run();
  db.prepare("DELETE FROM configuracoes WHERE chave = 'intervalo_max_segundos'").run();
  const cfg = getConfigOperacao();
  assert.equal(cfg.intervalo_segundos, 120);
  assert.equal(cfg.intervalo_max_segundos, 120);
  assert.equal(cfg.revezar_grupos, false);
  registrarEnvio(60);
  assert.match(checarTravas("a", "msg").detalhe, /^Intervalo de 120s entre envios: faltam (59|60)s\.$/);
  db.exec("DELETE FROM envios");
  registrarEnvio(121);
  assert.equal(checarTravas("a", "msg"), null);
  const atualizado = salvarConfigOperacao({ intervalo_segundos: 0 });
  assert.equal(atualizado.intervalo_max_segundos, 0);
});

test("salvar: máximo menor que o mínimo vira o mínimo; valores fora da faixa são limitados", () => {
  let cfg = salvarConfigOperacao({ intervalo_segundos: 90, intervalo_max_segundos: 30 });
  assert.deepEqual([cfg.intervalo_segundos, cfg.intervalo_max_segundos], [90, 90]);
  cfg = salvarConfigOperacao({ intervalo_segundos: -5, intervalo_max_segundos: 999_999 });
  assert.deepEqual([cfg.intervalo_segundos, cfg.intervalo_max_segundos], [0, 86_400]);
  cfg = salvarConfigOperacao({ intervalo_segundos: 30, intervalo_max_segundos: 60, revezar_grupos: true });
  assert.deepEqual(getConfigOperacao().intervalo_max_segundos, 60);
  assert.equal(getConfigOperacao().revezar_grupos, true);
});

test("sorteio fica dentro da faixa e é estável entre as voltas do relógio", (t) => {
  assert.equal(sortearIntervalo(30, 60, () => 0), 30);
  assert.equal(sortearIntervalo(30, 60, () => 0.99999), 60);
  t.mock.timers.enable({ apis: ["Date"] });
  const sorteio = t.mock.method(Math, "random", () => 0);
  salvarConfigOperacao({ intervalo_segundos: 30, intervalo_max_segundos: 60 });
  registrarEnvio(1);
  const intervalo = () => Number(/^Intervalo de (\d+)s/.exec(checarTravas("a", "msg").detalhe)[1]);
  assert.equal(intervalo(), 30);
  t.mock.timers.tick(20_000);
  assert.equal(intervalo(), 30);
  assert.equal(sorteio.mock.callCount(), 1);

  // Um novo envio com o mesmo timestamp também precisa de um novo sorteio.
  sorteio.mock.mockImplementation(() => 0.99999);
  registrarEnvio(21);
  assert.equal(intervalo(), 60);
  assert.equal(sorteio.mock.callCount(), 2);
  t.mock.timers.tick(39_000);
  assert.equal(checarTravas("a", "msg"), null);
});

test("o primeiro envio do lote agenda a liberação antes de tentar o segundo grupo", async (t) => {
  t.mock.method(Math, "random", () => 0.99999);
  salvarConfigOperacao({ intervalo_segundos: 30, intervalo_max_segundos: 60 });
  grupo.run("a", "Geral", segAtras(20));
  grupo.run("b", "Outro", segAtras(10));
  const id = inserir();
  const r = await dispararOfertaEmGrupos(id, ["a", "b"]);
  assert.equal(r.enviados, 1);
  assert.match(r.resultados[1].erro, /^Intervalo entre envios:/);
  const { criado_em } = db.prepare("SELECT criado_em FROM envios WHERE destino = 'a'").get();
  const { valor } = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'intervalo_sorteado'").get();
  assert.equal(JSON.parse(valor).liberaEm, Date.parse(criado_em) + 60_000);
});

test("oferta descartada não gasta a vez: tenta a próxima da fila na mesma rodada", async () => {
  grupo.run("g", "Grupo", segAtras(10));
  const boa = inserir();
  const semTag1 = inserir(true);
  const semTag2 = inserir(true); // mais nova: tentada primeiro
  const r = await enviarDoGrupo("g");
  assert.equal(r.enviadas, 1);
  assert.equal(status("g", semTag2), "descartada");
  assert.equal(status("g", semTag1), "descartada");
  assert.equal(status("g", boa), "enviada");
  assert.notEqual(ultimoEnvio("g"), "");
});

test("só descartes até o teto: não gasta a vez; fila acabou: gasta", async () => {
  grupo.run("g", "Grupo", segAtras(10));
  const ids = Array.from({ length: 15 }, () => inserir(true));
  let r = await enviarDoGrupo("g");
  assert.equal(r.enviadas, 0);
  assert.equal(ids.filter((id) => status("g", id) === "descartada").length, 11);
  assert.equal(ultimoEnvio("g"), "");
  r = await enviarDoGrupo("g");
  assert.equal(r.enviadas, 0);
  assert.ok(ids.every((id) => status("g", id) === "descartada"));
  assert.notEqual(ultimoEnvio("g"), "");
});

test("barrado pelo intervalo: não atualiza ultimo_envio e a oferta fica na fila", async () => {
  salvarConfigOperacao({ intervalo_segundos: 120, intervalo_max_segundos: 120 });
  grupo.run("g", "Grupo", segAtras(10));
  const semTag = inserir(true);
  const boa = inserir();
  registrarEnvio(5);
  const r = await enviarDoGrupo("g");
  assert.equal(r.enviadas, 0);
  assert.match(r.detalhe, /^Intervalo de 120s/);
  assert.equal(status("g", boa), "fila");
  assert.equal(status("g", semTag), "fila");
  assert.equal(ultimoEnvio("g"), "");
});

test("limite diário respeitado mesmo pulando descartes e com vários por ciclo", async () => {
  salvarConfigOperacao({ limite_diario: 2 });
  grupo.run("g", "Grupo", segAtras(10));
  db.prepare("UPDATE grupos_auto SET por_ciclo = 5").run();
  for (let i = 0; i < 6; i++) inserir(i % 2 === 0);
  const r = await enviarDoGrupo("g");
  assert.equal(r.enviadas, 2);
  assert.match(r.detalhe, /Limite diario de 2/);
  assert.equal(enviosPor("g"), 2);
  assert.notEqual(ultimoEnvio("g"), "");
  const antes = ultimoEnvio("g");
  assert.equal((await enviarDoGrupo("g")).enviadas, 0);
  assert.equal(ultimoEnvio("g"), antes);
});

/** Uma rodada por "vez": entre rodadas o tempo anda 1h (vence o intervalo global e o de cada grupo, mantendo a ordem). */
async function rodadas(n) {
  const quem = [];
  for (let i = 0; i < n; i++) {
    db.prepare("UPDATE envios SET criado_em = ?").run(segAtras(3600));
    for (const { jid, ultimo_envio } of db.prepare("SELECT jid, ultimo_envio FROM grupos_auto WHERE ultimo_envio != ''").all()) {
      db.prepare("UPDATE grupos_auto SET ultimo_envio = ? WHERE jid = ?").run(new Date(Date.parse(ultimo_envio) - 3600_000).toISOString(), jid);
    }
    const antes = ["a", "b", "c"].map(enviosPor);
    await rodadaDeEnvios();
    const depois = ["a", "b", "c"].map(enviosPor);
    quem.push(["a", "b", "c"].filter((_, k) => depois[k] > antes[k]).join(""));
  }
  return quem;
}

function tresGrupos() {
  salvarConfigOperacao({ intervalo_segundos: 60, intervalo_max_segundos: 60 });
  grupo.run("a", "Geral", segAtras(300));
  grupo.run("b", "Grama Alta", segAtras(200));
  grupo.run("c", "Automotivos", segAtras(100));
  for (let i = 0; i < 6; i++) inserir();
}

test("revezar desligado: o grupo mais antigo pega todas as vagas (comportamento de hoje)", async () => {
  tresGrupos();
  assert.deepEqual(await rodadas(3), ["a", "a", "a"]);
});

test("revezar ligado: quem está há mais tempo sem enviar tem a vez", async () => {
  tresGrupos();
  salvarConfigOperacao({ revezar_grupos: true });
  assert.deepEqual(await rodadas(6), ["a", "b", "c", "a", "b", "c"]);
});
