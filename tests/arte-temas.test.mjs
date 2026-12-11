import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.PEGA_DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "artes-"));
const { validarTemas, escolherTema, novoIdTema, corSobre, numerarAchado, diaBrasil, TEMAS_INICIAIS, PALETAS_PRONTAS } = await import("../src/lib/arte-temas.ts");
const { salvarArteBase64, pastaArtes } = await import("../src/lib/fotos.ts");

const paleta = { ...PALETAS_PRONTAS[0].paleta };
const tema = (id, extra = {}) => ({ id, nome: `Tema ${id}`, paleta, fundo_arte: "", ...extra });

test("temas iniciais passam na validacao", () => {
  assert.ok("temas" in validarTemas(TEMAS_INICIAIS));
});

test("lista vazia, cor fora do formato e arquivo com caminho sao recusados", () => {
  assert.ok("erro" in validarTemas({ temas: [] }));
  assert.ok("erro" in validarTemas({ temas: [tema("a", { paleta: { ...paleta, fundo: "red" } })] }));
  assert.ok("erro" in validarTemas({ temas: [tema("a", { paleta: { ...paleta, cartao: undefined } })] }));
  assert.ok("erro" in validarTemas({ temas: [tema("a", { fundo_arte: "../../dados/pega-oferta.db" })] }));
  assert.ok("erro" in validarTemas({ temas: [tema("a"), tema("a")] }));
  assert.ok("erro" in validarTemas({ temas: [tema("A B")] }));
  assert.ok("erro" in validarTemas({ temas: [tema("a", { nome: "  " })] }));
});

test("padrao inexistente cai no primeiro tema e cores ficam minusculas", () => {
  const r = validarTemas({ padrao: "sumiu", temas: [tema("a", { paleta: { ...paleta, destaque: "#E5242B" } }), tema("b")] });
  assert.equal(r.temas.padrao, "a");
  assert.equal(r.temas.temas[0].paleta.destaque, "#e5242b");
});

test("escolherTema usa o pedido ou o padrao", () => {
  const t = { padrao: "b", temas: [tema("a"), tema("b")] };
  assert.equal(escolherTema(t, "a").id, "a");
  assert.equal(escolherTema(t, "x").id, "b");
  assert.equal(escolherTema(t, null).id, "b");
});

test("corSobre: texto escuro em cor clara e branco em cor escura", () => {
  assert.equal(corSobre("#f5b301"), "#111111");
  assert.equal(corSobre("#ffffff"), "#111111");
  assert.equal(corSobre("#e5242b"), "#ffffff");
  assert.equal(corSobre("#0d0e12"), "#ffffff");
});

test("contador de achados: mesma oferta mantem o numero, nova pega o proximo, previa nao reserva", () => {
  const dia = "2026-12-11";
  let c = null;
  let r = numerarAchado(c, "x", true, dia);
  assert.equal(r.numero, 1);
  c = r.contador;
  assert.equal(numerarAchado(c, "y", false, dia).numero, 2);
  assert.deepEqual(numerarAchado(c, "y", false, dia).contador.ids, ["x"]);
  r = numerarAchado(c, "y", true, dia);
  assert.equal(r.numero, 2);
  c = r.contador;
  assert.equal(numerarAchado(c, "x", true, dia).numero, 1);
  assert.equal(numerarAchado(c, "z", true, "2026-12-12").numero, 1);
});

test("diaBrasil usa o fuso de Sao Paulo", () => {
  assert.equal(diaBrasil(new Date("2026-12-12T02:00:00Z")), "2026-12-11");
});

test("arte de fundo: imagem vai para dados/artes, outra coisa e recusada", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20, 1)]);
  const nome = salvarArteBase64(`data:image/png;base64,${png.toString("base64")}`);
  assert.match(nome, /^[a-f0-9]{40}\.png$/);
  assert.ok(fs.existsSync(path.join(pastaArtes(), nome)));
  assert.equal(salvarArteBase64(Buffer.from("<svg onload=x>" + "x".repeat(30)).toString("base64")), "");
});

test("id de tema novo passa na validacao e nao repete", () => {
  const ids = new Set(Array.from({ length: 50 }, () => novoIdTema()));
  assert.equal(ids.size, 50);
  const temas = [...ids].map((id) => tema(id));
  assert.ok("temas" in validarTemas({ temas: temas.slice(0, 30) }));
});

test("arte de fundo acima de 8 MB e cabecalho de imagem com outro conteudo sao recusados", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8 * 1024 * 1024 + 1, 1)]);
  assert.equal(salvarArteBase64(png.toString("base64")), "");
  assert.equal(salvarArteBase64(`data:image/png;base64,${Buffer.from("<script>alert(1)</script>" + "x".repeat(30)).toString("base64")}`), "");
});
