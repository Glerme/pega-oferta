// Rode com: npm test. ENG-27, achados do Revisor: a.aliexpress.* nao e loja oficial, pagina de moedas
// sem produto nao vira deep link e o cupom padrao nao sai com link de terceiro.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "ali-rev-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

const { converterLinkAfiliado, linkDeLojaOficial } = await import("../src/lib/afiliado.ts");
const { getDb } = await import("../src/lib/db.ts");
const { resolverLinksLojasComAfiliado } = await import("../src/lib/cupom-padrao-server.ts");

const marca = { amazon_tag: "", shopee_id: "", mercadolivre_tag: "", aliexpress_id: "_DONO123", awin_id: "" };

test("linkDeLojaOficial: a.aliexpress.* nao passa; produto e deep link do dono continuam", () => {
  assert.equal(linkDeLojaOficial("https://a.aliexpress.com/_c3DqSPbk"), false);
  assert.equal(linkDeLojaOficial("https://pt.aliexpress.com/item/1005012807765854.html"), true);
  assert.equal(linkDeLojaOficial("https://s.click.aliexpress.com/deep_link.htm?aff_short_key=_DONO123&dl_target_url=x"), true);
});

test("pagina de moedas sem productIds e sem parametro de afiliado nao vira deep link", () => {
  for (const url of ["https://m.aliexpress.com/p/coin-index/index.html", "https://m.aliexpress.com/p/coin-index/index.html?utm=x&_immersiveMode=true"]) {
    const c = converterLinkAfiliado(url, marca);
    assert.equal(c.convertido, false);
    assert.ok(!c.urlAfiliado.includes("dl_target_url"));
  }
  // pagina limpa da loja (home/categoria) continua convertendo
  assert.equal(converterLinkAfiliado("https://pt.aliexpress.com/", marca).convertido, true);
});

test("cupom padrao: link de terceiro do AliExpress nao sai; padrao e outras lojas ficam como antes", () => {
  const db = getDb();
  if (db.prepare("SELECT COUNT(*) AS n FROM marcas").get().n === 0)
    db.prepare("INSERT INTO marcas (id, nome, slug, template_mensagem, criado_em) VALUES ('m1', 'M', 'm', 't', ?)").run(new Date().toISOString());
  db.prepare("UPDATE marcas SET aliexpress_id = '_DONO123', ativa = 1").run();
  const base = { linksPorLoja: {} };
  const padrao = resolverLinksLojasComAfiliado(base);
  assert.equal(
    padrao.aliexpress,
    `https://s.click.aliexpress.com/deep_link.htm?aff_short_key=_DONO123&dl_target_url=${encodeURIComponent("https://pt.aliexpress.com/")}`
  );
  const colado = resolverLinksLojasComAfiliado({ linksPorLoja: { aliexpress: "https://a.aliexpress.com/_c3DqSPbk", shopee: "https://shopee.com.br/x" } });
  assert.equal(colado.aliexpress, "");
  assert.equal(colado.shopee, "https://shopee.com.br/x");
  assert.equal(colado.amazon, padrao.amazon);
  assert.equal(colado.mercadolivre, padrao.mercadolivre);
});

// Link ja publicado (/l/jefGgVg e /ir/<id>) com o destino gravado antes da correcao: tem que continuar redirecionando.
const GRAVADO = "https://s.click.aliexpress.com/deep_link.htm?aff_short_key=X&dl_target_url=https%3A%2F%2Fa.aliexpress.com%2F_c3DqSPbk";
const { destinoDoCodigo } = await import("../src/lib/link-proprio.ts");
const { GET: irGET } = await import("../src/app/ir/[id]/route.ts");

test("links ja publicados: /l e /ir continuam redirecionando para o destino gravado e /ir conta clique", async () => {
  const db = getDb();
  destinoDoCodigo("inicia", "h", true, false); // cria a tabela links_curtos
  db.prepare("INSERT INTO links_curtos (codigo, oferta_id, jid, url, criado_em) VALUES ('jefGgVg', 'of-gravada', 'g1', ?, ?)").run(GRAVADO, new Date().toISOString());
  assert.equal(destinoDoCodigo("jefGgVg", "qualquer.host", true, false), GRAVADO);

  const marcaId = db.prepare("SELECT id FROM marcas LIMIT 1").get().id;
  db.prepare(
    "INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, cliques, exemplo, criado_em) VALUES ('of-gravada', ?, 'x', 'aliexpress', 83, 'u', ?, '', 'h-gravada', 'enviada', 0, 0, ?)"
  ).run(marcaId, GRAVADO, new Date().toISOString());
  const r = await irGET(new Request("https://x/ir/of-gravada"), { params: Promise.resolve({ id: "of-gravada" }) });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), GRAVADO);
  assert.equal(db.prepare("SELECT cliques FROM ofertas WHERE id = 'of-gravada'").get().cliques, 1);
});

test("a entrada da fila continua recusando a.aliexpress, mesmo dentro do deep link novo", () => {
  assert.equal(linkDeLojaOficial("https://a.aliexpress.com/_c3DqSPbk"), false);
});
