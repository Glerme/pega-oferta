// Rode com: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-cupom-reportar-"));
process.env.PEGA_DADOS_DIR = pasta;
after(() => {
  getDbV3().close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

await registrar();
const { getDbV3 } = await import("../src/lib/db-v3.ts");
const { POST } = await import("../src/app/api/cupons/[id]/reportar/route.ts");

function criarCupom(id) {
  getDbV3()
    .prepare(
      "INSERT INTO cupons (id, codigo, loja, descricao, valor_minimo, status, reportes_expirado, validade, criado_em) VALUES (?, ?, 'amazon', 'Teste', 0, 'ativo', 0, '', ?)"
    )
    .run(id, `COD${id}`, new Date().toISOString());
}

const reportar = (id, headers = {}) =>
  POST(new Request(`https://ofertas.pega.test/api/cupons/${id}/reportar`, { method: "POST", headers }), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  delete process.env.PEGA_CONFIAR_PROXY;
  getDbV3().prepare("DELETE FROM cupons").run();
});

test("reportar cupom: cupom inexistente retorna 404", async () => {
  const res = await reportar("inexistente");
  assert.equal(res.status, 404);
});

test("reportar cupom: sem PEGA_CONFIAR_PROXY, ignora cabecalhos de encaminhamento e conta uma vez por dia", async () => {
  criarCupom("c_sem_proxy");

  const r1 = await reportar("c_sem_proxy", { "cf-connecting-ip": "198.51.100.1", "x-real-ip": "198.51.100.1" });
  assert.equal(r1.status, 200);
  assert.equal((await r1.json()).cupom.reportes_expirado, 1);

  const r2 = await reportar("c_sem_proxy", { "cf-connecting-ip": "198.51.100.2", "x-forwarded-for": "198.51.100.2" });
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).ja_reportado, true);

  const r3 = await reportar("c_sem_proxy", { "x-real-ip": "198.51.100.3" });
  assert.equal(r3.status, 200);
  assert.equal((await r3.json()).ja_reportado, true);

  const salvo = getDbV3().prepare("SELECT status, reportes_expirado FROM cupons WHERE id = 'c_sem_proxy'").get();
  assert.equal(salvo.reportes_expirado, 1);
  assert.equal(salvo.status, "ativo");
});

test("reportar cupom: com PEGA_CONFIAR_PROXY=1, usa o IP do proxy e ignora cf-connecting-ip", async () => {
  process.env.PEGA_CONFIAR_PROXY = "1";
  criarCupom("c_com_proxy");

  // Mesmo IP no proxy com outros cabecalhos variando conta uma unica vez
  const r1 = await reportar("c_com_proxy", { "x-real-ip": "203.0.113.10", "cf-connecting-ip": "198.51.100.1" });
  assert.equal((await r1.json()).cupom.reportes_expirado, 1);

  const rRep = await reportar("c_com_proxy", { "x-real-ip": "203.0.113.10", "cf-connecting-ip": "198.51.100.2" });
  assert.equal((await rRep.json()).ja_reportado, true);

  // Visitantes distintos avancam para acabando (2) e expirado (3)
  const r2 = await reportar("c_com_proxy", { "x-real-ip": "203.0.113.11" });
  const d2 = await r2.json();
  assert.equal(d2.cupom.reportes_expirado, 2);
  assert.equal(d2.cupom.status, "acabando");

  // Fallback para o ultimo item de x-forwarded-for quando x-real-ip nao vem
  const r3 = await reportar("c_com_proxy", { "x-forwarded-for": "198.51.100.99, 203.0.113.12" });
  const d3 = await r3.json();
  assert.equal(d3.cupom.reportes_expirado, 3);
  assert.equal(d3.cupom.status, "expirado");

  // Repetir o mesmo ultimo IP de x-forwarded-for variando o primeiro nao conta de novo
  const r4 = await reportar("c_com_proxy", { "x-forwarded-for": "198.51.100.88, 203.0.113.12" });
  assert.equal((await r4.json()).ja_reportado, true);
});
