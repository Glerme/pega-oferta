// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { fetchSeguro, fetchConexao, urlPublica, EnderecoBloqueado } from "../src/lib/rede-segura.ts";

/** Servidor na propria maquina que conta quantos pedidos chegaram. */
async function servidorLocal() {
  let pedidos = 0;
  const srv = http.createServer((_, res) => {
    pedidos++;
    res.end("segredo interno");
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${srv.address().port}/`, pedidos: () => pedidos, fechar: () => srv.close() };
}

test("rede: enderecos internos nao sao publicos", async () => {
  for (const u of [
    "http://127.0.0.1/",
    "http://localhost:3000/",
    "http://10.0.0.5/",
    "http://192.168.0.10:8080/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "file:///etc/passwd",
    "http://user:pass@exemplo.com/",
  ]) {
    assert.equal(await urlPublica(u), false, u);
  }
});

test("rede: fetchSeguro nao chega no servidor local", async () => {
  const s = await servidorLocal();
  await assert.rejects(fetchSeguro(s.url), EnderecoBloqueado);
  assert.equal(s.pedidos(), 0);
  s.fechar();
});

test("conexoes: endpoint local bloqueado, a menos que liberado no .env", async () => {
  const s = await servidorLocal();
  delete process.env.PEGA_PERMITIR_ENDPOINT_LOCAL;
  await assert.rejects(fetchConexao(s.url, { method: "POST", body: "{}" }), EnderecoBloqueado);
  assert.equal(s.pedidos(), 0);
  process.env.PEGA_PERMITIR_ENDPOINT_LOCAL = "1";
  const r = await fetchConexao(s.url);
  assert.equal(r.status, 200);
  assert.equal(s.pedidos(), 1);
  delete process.env.PEGA_PERMITIR_ENDPOINT_LOCAL;
  s.fechar();
});
