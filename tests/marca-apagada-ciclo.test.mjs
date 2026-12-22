// ENG-31: oferta aprovada de marca apagada não trava o ciclo das conexões antigas nem ocupa as vagas dele.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-marca-apagada-"));
Object.assign(process.env, { PEGA_DADOS_DIR: pasta, PEGA_OFERTA_API_KEY: "" });
await registrar();

// Nada sai de verdade: qualquer chamada de rede quebra o teste ou simula falha
let rede = (url) => assert.fail(`Rede inesperada: ${url}`);
globalThis.fetch = async (url) => rede(url);

const { getDb, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { salvarConfigAutomacao } = await import("../src/lib/db-v4.ts");
const { executarCicloAutomacao } = await import("../src/lib/automacao.ts");
const { GET } = await import("../src/app/api/ofertas/route.ts");
const { MSG_MARCA_APAGADA, avisoCurto } = await import("../src/lib/motivos-link.ts");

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
const motivos = async () => Object.fromEntries((await (await GET(new Request("http://x/api/ofertas"))).json()).ofertas.map((o) => [o.id, o.motivo_retencao]));

beforeEach(() => {
  rede = (url) => assert.fail(`Rede inesperada: ${url}`);
  db.exec("DELETE FROM envios; DELETE FROM ofertas; DELETE FROM conexoes; DELETE FROM marcas");
  db.prepare("INSERT INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em) VALUES ('viva', 'Viva', 'viva', 'exemplo-20', '{{titulo}}', ?)").run(iso(0));
  db.prepare("INSERT INTO conexoes (id, marca_id, tipo, nome, destino, ativa, criado_em) VALUES ('c1', 'viva', 'webhook', 'Hook', 'http://hook.invalid', 1, ?)").run(iso(0));
  salvarConfigAutomacao({ ativo: true, coletar_rss: false, checar_monitores: false, disparar_aprovadas: true });
  salvarConfigOperacao({ modo_teste: true, horario_inicio: "00:00", horario_fim: "00:00", limite_diario: 1000, intervalo_segundos: 0, intervalo_max_segundos: 0 });
});

test("aprovada de marca apagada não trava a próxima: ela sai e a órfã fica visível com o motivo", async () => {
  oferta("orfa", "apagada", 2000);
  oferta("valida", "viva", 1000);
  const r = await executarCicloAutomacao(true);
  assert.equal(r.envios_feitos, 1);
  assert.equal(status("valida"), "enviada");
  assert.equal(status("orfa"), "nova"); // não apaga nada: volta para revisão
  assert.equal((await motivos()).orfa, avisoCurto(MSG_MARCA_APAGADA));
  assert.match(MSG_MARCA_APAGADA, /marca/i);
});

test("órfãs em quantidade não ocupam as 20 vagas do ciclo nem escondem as válidas", async () => {
  for (let i = 0; i < 25; i++) oferta(`orfa${i}`, "apagada", 10_000 + i);
  for (let i = 0; i < 4; i++) oferta(`ok${i}`, "viva", 1000 - i);
  const r = await executarCicloAutomacao(true);
  assert.equal(r.envios_feitos, 3);
  assert.deepEqual([0, 1, 2, 3].map((i) => status(`ok${i}`)), ["enviada", "enviada", "enviada", "aprovada"]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ofertas WHERE status = 'aprovada' AND marca_id = 'apagada'").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ofertas WHERE marca_id = 'apagada'").get().n, 25); // nenhuma oferta apagada
});

test("falha passageira de envio segue como antes: oferta continua aprovada e o ciclo para", async () => {
  salvarConfigOperacao({ modo_teste: false });
  rede = () => { throw new Error("rede fora"); };
  oferta("a", "viva", 2000);
  oferta("b", "viva", 1000);
  const r = await executarCicloAutomacao(true);
  assert.equal(r.envios_feitos, 0);
  assert.equal(status("a"), "aprovada");
  assert.equal(status("b"), "aprovada");
});
