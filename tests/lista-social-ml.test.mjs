// Rode com: npm test. ENG-28: lista social do ML de OUTRO perfil nunca e enviada; lista do dono sai com a tag dele.
import assert from "node:assert/strict";
import dnsp from "node:dns/promises";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "lista-social-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

// Rede simulada: DNS publico fixo e fetch que responde pela tabela `rede` (nada sai da maquina).
dnsp.lookup = async () => [{ address: "93.184.216.34", family: 4 }];
syncBuiltinESMExports();
const rede = new Map();
const pedidos = [];
globalThis.fetch = async (url) => {
  pedidos.push(String(url));
  const destino = rede.get(String(url));
  if (destino === "falha") throw new Error("rede caiu");
  if (typeof destino === "string" && destino.startsWith("->")) return new Response(null, { status: 302, headers: { location: destino.slice(2) } });
  return new Response(destino ?? "<html></html>", { status: 200, headers: { "content-type": "text/html" } });
};
beforeEach(() => {
  rede.clear();
  pedidos.length = 0;
});

const { converterLinkAfiliado, linkAfiliadoEditado, linkComTagDoUsuario, linkDeLojaOficial } = await import("../src/lib/afiliado.ts");
const { motivoBloqueioLink, MSG_LISTA_OUTRO_PERFIL, MSG_LISTA_SEM_TAG } = await import("../src/lib/disparador.ts");
const { parsearTextoOferta } = await import("../src/lib/parser.ts");
const { motivoDescarte } = await import("../src/lib/grupos.ts");
const { destinoAfiliadoValido } = await import("../src/lib/destino-link.ts");
const { getDb } = await import("../src/lib/db.ts");
const { PATCH } = await import("../src/app/api/ofertas/[id]/route.ts");
const { GET: irGET } = await import("../src/app/ir/[id]/route.ts");

// Tag do dono confirmada: perfil == matt_word (matt_tool 67100026)
const TAG = "bp20260513110121:67100026";
const marca = { amazon_tag: "", shopee_id: "", mercadolivre_tag: TAG, aliexpress_id: "", awin_id: "", template_mensagem: "" };
const semTag = { ...marca, mercadolivre_tag: "" };
const PERFIL = "bp20260513110121";
const MELI = "https://meli.la/1mKJkp9";
const LISTA_DONO_LONGA = `https://www.mercadolivre.com.br/social/${PERFIL}/lists/d0e1f3ad-67a1-477c-ba58-12fe183b4890?matt_tool=67100026&forceInApp=true`;
const LISTA_DONO_FINAL = `https://www.mercadolivre.com.br/social/${PERFIL}/lists/d0e1f3ad-67a1-477c-ba58-12fe183b4890?matt_word=${PERFIL}&matt_tool=67100026`;
const LISTA_TERCEIRO = "https://www.mercadolivre.com.br/social/linksbrazil/lists/b802d155-3565-4b07-8893-04c9e80ed084?forceInApp=true";
const GRUPO = { lojas: [], nichos: [], desconto_min: 0, preco_min: 0, preco_max: 0 };
const oferta = (url) => ({ url_afiliado: url, url_original: url });
const descarte = (url, tag = TAG) =>
  motivoDescarte(GRUPO, { id: "x", titulo: "15% OFF, Limite", loja: "mercadolivre", preco: 40, preco_antigo: null, imagem_url: "https://x.com/a.jpg", desconto_pct: null, cupom: "", url_afiliado: url, nichos: "", ml_tag: tag });

test("lista de terceiro (link exato do exemplo), manual: nao recebe tag, nao envia e pede lista do dono", async () => {
  assert.equal(MSG_LISTA_OUTRO_PERFIL, "Esta oferta aponta para uma lista do Mercado Livre de outro perfil e não foi enviada. Troque o link pelo de uma lista do seu próprio perfil (o mesmo usuário da sua tag de afiliado do Mercado Livre).");
  const r = await linkAfiliadoEditado(LISTA_TERCEIRO, marca);
  assert.equal(r.ok, true);
  assert.doesNotMatch(r.url, new RegExp(`matt_word=${PERFIL}`));
  assert.equal(motivoBloqueioLink(oferta(LISTA_TERCEIRO), marca), MSG_LISTA_OUTRO_PERFIL);
  assert.equal(motivoBloqueioLink(oferta(r.url), marca), MSG_LISTA_OUTRO_PERFIL);
  assert.equal(linkDeLojaOficial(LISTA_TERCEIRO, TAG), false);
});

test("lista de terceiro, automatico: oferta criada pelo texto fica sem tag; esteira mostra o mesmo pedido", async () => {
  const o = await parsearTextoOferta(`15% OFF, Limite\nPor R$ 40\n${LISTA_TERCEIRO}`, marca);
  assert.equal(o.convertido, false);
  assert.doesNotMatch(o.url_afiliado, new RegExp(PERFIL));
  assert.equal(motivoBloqueioLink(oferta(o.url_afiliado), marca), MSG_LISTA_OUTRO_PERFIL);
  assert.equal(descarte(o.url_afiliado), MSG_LISTA_OUTRO_PERFIL);
});

test("coletor (RSS) e monitor chamam o conversor direto: ele nao cola a tag do dono em lista de terceiro", () => {
  const c = converterLinkAfiliado(LISTA_TERCEIRO, {
    amazon_tag: marca.amazon_tag, shopee_id: marca.shopee_id, mercadolivre_tag: marca.mercadolivre_tag, aliexpress_id: marca.aliexpress_id, awin_id: marca.awin_id,
  });
  assert.equal(c.convertido, false);
  assert.doesNotMatch(c.urlAfiliado, /matt_word|matt_tool/);
  // produto do ML continua com a tag
  assert.match(converterLinkAfiliado("https://www.mercadolivre.com.br/tenis/p/MLB1111111111", marca).urlAfiliado, /matt_word=bp20260513110121&matt_tool=67100026$/);
});

test("lista do dono, manual: sai com matt_word e matt_tool dele (acrescenta, ou troca a tag de outra pessoa)", async () => {
  for (const colado of [
    `https://www.mercadolivre.com.br/social/BP20260513110121/lists/d0e1f3ad-67a1-477c-ba58-12fe183b4890`,
    `https://www.mercadolivre.com.br/social/${PERFIL}/lists/d0e1f3ad-67a1-477c-ba58-12fe183b4890?matt_word=outro&matt_tool=999999`,
  ]) {
    const r = await linkAfiliadoEditado(colado, marca);
    assert.equal(r.ok, true);
    assert.match(r.url, new RegExp(`matt_word=${PERFIL}&matt_tool=67100026$`));
    assert.doesNotMatch(r.url, /outro|999999/);
    assert.equal(motivoBloqueioLink(oferta(r.url), marca), null);
    assert.equal(descarte(r.url), null);
  }
});

test("lista do dono, automatico: oferta criada pelo texto sai com a tag e passa na esteira", async () => {
  const o = await parsearTextoOferta(`Lista\nPor R$ 40\nhttps://www.mercadolivre.com.br/social/${PERFIL}/lists/d0e1f3ad-67a1-477c-ba58-12fe183b4890`, marca);
  assert.equal(o.convertido, true);
  assert.equal(o.url_afiliado, LISTA_DONO_FINAL);
  assert.equal(motivoBloqueioLink(oferta(o.url_afiliado), marca), null);
  assert.equal(descarte(o.url_afiliado), null);
});

test("meli.la exato do dono: expande no servidor, valida o perfil, libera e envia com a tag", async () => {
  rede.set(MELI, `->${LISTA_DONO_LONGA}`);
  rede.set(LISTA_DONO_LONGA, "<html></html>");
  const r = await linkAfiliadoEditado(MELI, marca);
  assert.deepEqual(r, { ok: true, url: LISTA_DONO_FINAL });
  assert.equal(motivoBloqueioLink(oferta(r.url), marca), null);
  assert.equal(linkComTagDoUsuario(r.url, marca, { shopeeApiAtiva: false }), true);
});

test("meli.la para a lista: a pagina da lista nao e aberta (mesmo se o ML responderia 403); terceiro continua retido", async () => {
  const falhaSePedir = () => assert.fail("nao deveria abrir a pagina da lista");
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u === MELI) return new Response(null, { status: 302, headers: { location: LISTA_DONO_LONGA } });
    if (u.includes("/lists/")) { pedidos.push(u); return new Response("negado", { status: 403 }); }
    return original(url);
  };
  try {
    const dono = await linkAfiliadoEditado(MELI, marca);
    assert.deepEqual(dono, { ok: true, url: LISTA_DONO_FINAL });
    assert.equal(motivoBloqueioLink(oferta(dono.url), marca), null);
    globalThis.fetch = async (url) =>
      String(url) === MELI ? new Response(null, { status: 302, headers: { location: LISTA_TERCEIRO } }) : falhaSePedir();
    const terceiro = await linkAfiliadoEditado(MELI, marca);
    assert.equal(motivoBloqueioLink(oferta(terceiro.url), marca), MSG_LISTA_OUTRO_PERFIL);
  } finally {
    globalThis.fetch = original;
  }
  assert.ok(!pedidos.some((p) => p.includes("/lists/")));
});

test("meli.la para lista de outro perfil fica retido; meli.la de produto segue a conversao de sempre", async () => {
  rede.set(MELI, `->${LISTA_TERCEIRO}`);
  const r = await linkAfiliadoEditado(MELI, marca);
  assert.equal(r.ok, true);
  assert.equal(motivoBloqueioLink(oferta(r.url), marca), MSG_LISTA_OUTRO_PERFIL);
  rede.set(MELI, "->https://www.mercadolivre.com.br/tenis/p/MLB1111111111?matt_word=outro");
  const p = await linkAfiliadoEditado(MELI, marca);
  assert.equal(p.url, "https://www.mercadolivre.com.br/tenis/p/MLB1111111111?matt_word=bp20260513110121&matt_tool=67100026");
});

test("meli.la: falha de rede ou redirecionamento para fora do ML nao e aceito", async () => {
  rede.set(MELI, "falha");
  const r = await linkAfiliadoEditado(MELI, marca);
  assert.equal(r.ok, false);
  assert.match(r.erro, /Não consegui abrir esse link curto do Mercado Livre/);
  rede.set(MELI, "->https://exemplo-malicioso.com/social/bp20260513110121/lists/x");
  assert.equal((await linkAfiliadoEditado(MELI, marca)).ok, false);
  assert.ok(!pedidos.some((p) => p.includes("exemplo-malicioso")));
});

test("perfil parecido, //, codificacao e matt_tool do dono colado em lista de outro perfil continuam retidos", () => {
  const dono = { ...marca, mercadolivre_tag: "linksbrazil:67100026" };
  const casos = [
    "https://www.mercadolivre.com.br/social/linksbrazil2/lists/abc?matt_word=linksbrazil&matt_tool=67100026",
    "https://www.mercadolivre.com.br/social/xlinksbrazil/lists/abc?matt_word=linksbrazil&matt_tool=67100026",
    "https://www.mercadolivre.com.br//social/linksbrazil/lists/abc?matt_word=linksbrazil&matt_tool=67100026",
    "https://www.mercadolivre.com.br/social/%6cinksbrazil/lists/abc?matt_word=linksbrazil&matt_tool=67100026",
    "https://www.mercadolivre.com.br/social/linksbrazil/%6cists/abc?matt_word=linksbrazil&matt_tool=67100026",
    "https://www.mercadolivre.com.br/social/linksbrazil/lists/?matt_word=linksbrazil&matt_tool=67100026",
    "https://mercadolivre.com.br.exemplo.com/social/linksbrazil/lists/abc?matt_word=linksbrazil&matt_tool=67100026",
    "https://mercadolivre.com.br@exemplo.com/social/linksbrazil/lists/abc?matt_word=linksbrazil&matt_tool=67100026",
  ];
  for (const url of casos) assert.ok(motivoBloqueioLink(oferta(url), dono), url);
  // lista de terceiro com o matt_tool do dono colado: nao e do dono so por causa do ID
  const colada = `https://www.mercadolivre.com.br/social/linksbrazil/lists/b802d155?matt_word=${PERFIL}&matt_tool=67100026`;
  assert.equal(motivoBloqueioLink(oferta(colada), marca), MSG_LISTA_OUTRO_PERFIL);
  assert.equal(motivoBloqueioLink(oferta(`${LISTA_TERCEIRO.split("?")[0]}?matt_tool=67100026`), marca), MSG_LISTA_OUTRO_PERFIL);
});

test("sem tag completa configurada: lista fica retida e pede para configurar", () => {
  for (const m of [semTag, { ...marca, mercadolivre_tag: PERFIL }, { ...marca, mercadolivre_tag: "67100026" }]) {
    assert.equal(motivoBloqueioLink(oferta(LISTA_DONO_FINAL), m), MSG_LISTA_SEM_TAG);
  }
  assert.match(MSG_LISTA_SEM_TAG, /Configure a tag em Afiliados/);
  assert.equal(descarte(LISTA_DONO_FINAL, ""), MSG_LISTA_SEM_TAG);
});

// ---- rotas com banco: PATCH do painel e /ir ----
const db = getDb();
db.prepare("DELETE FROM marcas").run();
db.prepare("INSERT INTO marcas (id, nome, slug, mercadolivre_tag, template_mensagem, criado_em) VALUES ('m1', 'M', 'm', ?, 't', ?)").run(TAG, new Date().toISOString());
function criar(id, url) {
  db.prepare("INSERT INTO ofertas (id, marca_id, titulo, loja, url_original, url_afiliado, preco, imagem_url, hash_dedup, criado_em) VALUES (?, 'm1', 't', 'mercadolivre', '', ?, 40, 'https://x.com/a.jpg', ?, ?)").run(id, url, id, new Date().toISOString());
}
const patch = (id, corpo) => PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
const urlSalva = (id) => db.prepare("SELECT url_afiliado FROM ofertas WHERE id = ?").get(id).url_afiliado;

test("Editar oferta: colar o meli.la salva a lista do dono com a tag; falha de rede nao salva nada", async () => {
  criar("o1", "https://www.amazon.com.br/dp/B0ABC12345");
  rede.set(MELI, `->${LISTA_DONO_LONGA}`);
  const ok = await patch("o1", { url_afiliado: MELI, titulo: "15% OFF, Limite", preco: 40 });
  assert.equal(ok.status, 200);
  assert.equal(urlSalva("o1"), LISTA_DONO_FINAL);

  criar("o2", "https://www.amazon.com.br/dp/B0ABC12345");
  rede.set(MELI, "falha");
  const erro = await patch("o2", { url_afiliado: MELI, titulo: "novo titulo" });
  assert.equal(erro.status, 502);
  assert.match((await erro.json()).erro, /Não consegui abrir/);
  assert.equal(urlSalva("o2"), "https://www.amazon.com.br/dp/B0ABC12345");
  assert.equal(db.prepare("SELECT titulo FROM ofertas WHERE id = 'o2'").get().titulo, "t");
});

test("/ir: oferta nunca enviada com lista de outro perfil nao leva ao canal dele; ja publicada e a do dono seguem", async () => {
  const ir = async (id) => (await irGET(new Request("http://x"), { params: Promise.resolve({ id }) })).headers.get("location");
  criar("o3", LISTA_TERCEIRO);
  assert.equal(await ir("o3"), "/vitrine");
  db.prepare("INSERT INTO envios (id, oferta_id, canal, destino, status, criado_em) VALUES ('e1', 'o3', 'whatsapp_baileys', 'g', 'enviado', ?)").run(new Date().toISOString());
  assert.equal(await ir("o3"), LISTA_TERCEIRO);
  criar("o4", LISTA_DONO_FINAL);
  assert.equal(await ir("o4"), LISTA_DONO_FINAL);
});

test("links ja publicados com /social/ continuam redirecionando em /l e /ir", () => {
  assert.equal(destinoAfiliadoValido(LISTA_TERCEIRO), true);
  assert.equal(destinoAfiliadoValido("https://www.mercadolivre.com.br/social/linksbrazil?matt_word=x&matt_tool=1"), true);
  assert.equal(destinoAfiliadoValido("https://www.mercadolibre.cl/social/x?matt_word=x"), true);
});
