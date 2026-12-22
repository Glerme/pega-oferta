// Bloqueio de destino não reconhecido e da tag do dono em cada caminho de envio (manual, grupos, automático, API v1, CRM, feed, /bio,
// PATCH e /ir), com a exceção do legado. Os testes iniciais descrevem o comportamento que já existia; os de feed e /bio, o que foi fechado depois.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-bloqueio-"));
process.env.PEGA_DADOS_DIR = pasta;
process.env.NEXT_PUBLIC_APP_URL = "https://ofertas.pega.test";
await registrar();

const { getDb, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { getDbV3 } = await import("../src/lib/db-v3.ts");
const { dispararOferta, dispararOfertaEmGrupos, motivoBloqueioLink } = await import("../src/lib/disparador.ts");
const { adicionarGrupo, atualizarGrupo, motivoDescarte, rodadaDeEnvios } = await import("../src/lib/grupos.ts");
const { criarTokenApi } = await import("../src/lib/api-tokens.ts");
const v1 = await import("../src/app/api/v1/ofertas/route.ts");
const { mandarFeed, rascunhoDoDia } = await import("../src/lib/feed.ts");
const { PATCH } = await import("../src/app/api/ofertas/[id]/route.ts");
const irGET = (await import("../src/app/ir/[id]/route.ts")).GET;
const bioGET = (await import("../src/app/bio/route.ts")).GET;
const { migrarOfertasLegado } = await import("../src/lib/db.ts");
const { reavaliarLink } = await import("../src/lib/grupos.ts");
const { MOTIVOS_LISTA, motivoPedeNovoLink } = await import("../src/lib/motivos-link.ts");
const { MSG_LINK_AGREGADOR, MSG_SEM_SUA_TAG } = await import("../src/lib/motivos-link.ts");
const crm = await import("../src/app/api/crm/avisar/route.ts");

const db = getDb();
after(() => { db.close(); fs.rmSync(pasta, { recursive: true, force: true }); });

const GRUPO = "30001@g.us";
const LOJA_OK = "https://www.amazon.com.br/dp/B000000000?tag=exemplo-20";
const SEM_TAG = "https://www.amazon.com.br/dp/B000000001";
const TERCEIRO = "https://www.amazon.com.br/dp/B000000002?tag=de-outra-pessoa-20";
const NAO_RECONHECIDOS = {
  "ML /sec (não é página de loja)": "https://mercadolivre.com/sec/2abcDEF",
  "encurtador de terceiro": "https://amzn.to/3xyz",
  "meli.la": "https://meli.la/abc123",
  "site qualquer": "https://loja.pega.test/produto",
};

const agora = () => new Date().toISOString();
let seq = 0;
function oferta(link, { id = `of${++seq}`, criado = agora(), status = "aprovada", titulo = `Fone ${seq}` } = {}) {
  db.prepare(`INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em)
    VALUES (?, 'bloq-marca', ?, 'amazon', 80, ?, ?, 'https://img.pega.test/p.jpg', ?, ?, ?)`).run(id, titulo, link, link, id, status, criado);
  return id;
}
const enviosDe = (id) => db.prepare("SELECT status FROM envios WHERE oferta_id = ?").all(id).map((e) => e.status);

before(() => {
  salvarConfigOperacao({ modo_teste: true, limite_diario: 30, intervalo_segundos: 0, horario_inicio: "00:00", horario_fim: "00:00" });
  db.prepare(`INSERT INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em)
    VALUES ('bloq-marca', 'Teste', 'bloq-marca', 'exemplo-20', '{{titulo}}\n{{link}}', ?)`).run(agora());
  adicionarGrupo(GRUPO, "Grupo de teste", "");
  atualizarGrupo(GRUPO, { modo: "auto", intervalo_envio_min: 0 });
});

test("manual: destino não reconhecido é bloqueado com motivo; loja reconhecida com a tag do dono é enviada", async () => {
  for (const [nome, link] of Object.entries(NAO_RECONHECIDOS)) {
    const id = oferta(link);
    const r = await dispararOferta(id, true);
    assert.equal(r.ok, false, nome);
    assert.equal(r.status, "erro", nome);
    assert.equal(r.detalhe, MSG_LINK_AGREGADOR, nome);
    assert.deepEqual(enviosDe(id), [], `${nome}: nada registrado como envio`);
    const g = await dispararOfertaEmGrupos(id, [GRUPO], { ignorarTravas: true });
    assert.equal(g.ok, false, nome);
    assert.equal(g.detalhe, MSG_LINK_AGREGADOR, nome);
  }
  const ok = await dispararOferta(oferta(LOJA_OK), true);
  assert.equal(ok.status, "simulado");
});

test("exigência da tag do dono continua: loja oficial sem a tag ou com tag de terceiro não sai", async () => {
  for (const link of [SEM_TAG, TERCEIRO]) {
    const r = await dispararOferta(oferta(link), true);
    assert.equal(r.status, "erro");
    assert.equal(r.detalhe, MSG_SEM_SUA_TAG);
  }
});

test("oferta histórica (já gravada) com loja oficial e tag do dono continua enviável; o bloqueio vale igual para antigas", async () => {
  const antiga = oferta(LOJA_OK, { criado: "2024-01-01T00:00:00.000Z" });
  assert.equal(motivoBloqueioLink(db.prepare("SELECT * FROM ofertas WHERE id = ?").get(antiga), db.prepare("SELECT * FROM marcas WHERE id = 'bloq-marca'").get()), null);
  assert.equal((await dispararOferta(antiga, true)).status, "simulado");
  const antigaTerceiro = oferta("https://amzn.to/historico", { criado: "2024-01-01T00:00:00.000Z" });
  assert.equal((await dispararOferta(antigaTerceiro, true)).status, "erro");
});

test("esteira: motivoDescarte recusa destino não reconhecido antes de gastar envio", () => {
  const base = { lojas: [], nichos: [], desconto_min: 0, preco_min: 0, preco_max: 0 };
  for (const link of Object.values(NAO_RECONHECIDOS)) {
    assert.equal(motivoDescarte(base, { titulo: "x", url_afiliado: link, imagem_url: "https://i.pega.test/a.jpg", preco: 10, cupom: "" }), MSG_LINK_AGREGADOR);
  }
});

test("automático: oferta retida não trava a fila nem gasta o limite; a próxima é enviada e a retida não volta", async () => {
  const retida = oferta(NAO_RECONHECIDOS["ML /sec (não é página de loja)"], { criado: new Date(Date.now() + 2000).toISOString(), status: "nova" });
  const boa = oferta(LOJA_OK, { criado: new Date(Date.now() + 1000).toISOString(), status: "nova" });
  const r = await rodadaDeEnvios();
  assert.equal(r.postadas, 1);
  assert.deepEqual(enviosDe(retida), []);
  assert.deepEqual(enviosDe(boa), ["simulado"]);
  const linha = db.prepare("SELECT status, motivo FROM grupo_esteira WHERE jid = ? AND oferta_id = ?").get(GRUPO, retida);
  assert.equal(linha.status, "descartada");
  assert.equal(linha.motivo, MSG_LINK_AGREGADOR);
  assert.equal((await rodadaDeEnvios()).postadas, 0); // sem nova tentativa em laço
  assert.deepEqual(enviosDe(retida), []);
});

test("API v1: link não convertido é salvo sem disparar e não sai nem pelo envio manual", async () => {
  const { token } = criarTokenApi("teste");
  const post = (corpo) => v1.POST(new Request("http://127.0.0.1/api/v1/ofertas", {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(corpo),
  }));
  const r = await post({ texto: "Fone barato https://loja.pega.test/produto-v1 R$ 79,90", marca_id: "bloq-marca", disparar: true, imagem_url: "https://img.pega.test/v1.jpg" });
  const corpo = await r.json();
  assert.equal(r.status, 201);
  assert.equal(corpo.convertido, false);
  assert.equal(corpo.disparo, null);
  assert.match(corpo.motivo, /não convertido/i);
  assert.deepEqual(enviosDe(corpo.oferta.id), []);
  assert.equal((await dispararOferta(corpo.oferta.id, true)).status, "erro");
});

test("CRM: aviso privado com destino não reconhecido responde 422 com o motivo", async () => {
  getDbV3().prepare("INSERT INTO crm_contatos (id, nome, telefone, criado_em) VALUES ('c1', 'Ana', '11999998888', ?)").run(agora());
  const id = oferta(NAO_RECONHECIDOS["encurtador de terceiro"]);
  const r = await crm.POST(new Request("http://127.0.0.1/api/crm/avisar", { method: "POST", body: JSON.stringify({ contato_id: "c1", oferta_id: id }) }));
  assert.equal(r.status, 422);
  assert.equal((await r.json()).erro, MSG_LINK_AGREGADOR);
});

test("feed: destino não reconhecido não é publicado, com o motivo; loja com a tag do dono segue", async () => {
  const ruim = oferta(NAO_RECONHECIDOS["site qualquer"]);
  const boa = oferta(LOJA_OK);
  const r = await mandarFeed({ ids: [ruim], canal_id: "canal-teste", legenda: "Oferta #publi" });
  assert.equal(r.ok, false);
  assert.equal(r.detalhe, MSG_LINK_AGREGADOR);
  assert.deepEqual(enviosDe(ruim), []);
  const carrossel = await mandarFeed({ ids: [boa, ruim], canal_id: "canal-teste", legenda: "Oferta #publi" });
  assert.equal(carrossel.detalhe, MSG_LINK_AGREGADOR);
  const ok = await mandarFeed({ ids: [boa], canal_id: "canal-teste", legenda: "Oferta #publi" });
  assert.equal(ok.ok, true); // modo teste: simulado, sem envio real
});

test("feed automático: o rascunho do dia deixa de fora a oferta bloqueada e segue para as próximas", () => {
  db.prepare("DELETE FROM configuracoes WHERE chave LIKE '%rascunho%'").run();
  const ruim = oferta(NAO_RECONHECIDOS["meli.la"], { titulo: "Bloqueada" });
  db.prepare("UPDATE ofertas SET preco = 500, desconto_pct = 80 WHERE id = ?").run(ruim);
  for (let i = 0; i < 3; i++) oferta(LOJA_OK, { titulo: `Boa ${i}` });
  const r = rascunhoDoDia();
  assert.ok(r && r.ids.length >= 2);
  assert.ok(!r.ids.includes(ruim));
});

test("/bio: não mostra oferta nova com destino não reconhecido, mas mantém as já publicadas e o legado", async () => {
  const nova = oferta(NAO_RECONHECIDOS["site qualquer"], { titulo: "Nova bloqueada" });
  const publicada = oferta("https://www.amazon.com.br/dp/B000000009?tag=exemplo-20", { titulo: "Publicada ok" });
  const antiga = oferta("https://loja-antiga.pega.test/p", { titulo: "Legado antigo" });
  for (const id of [nova, publicada, antiga]) {
    db.prepare("INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, criado_em, publicar_em) VALUES (?, ?, 'feed', 'buffer', 'x', 'enviado', ?, '')").run(`e-${id}`, id, agora());
  }
  db.prepare("DELETE FROM ofertas_legado WHERE oferta_id = '__migrado'").run();
  db.prepare("DELETE FROM ofertas_legado").run();
  db.prepare("INSERT INTO ofertas_legado (oferta_id, url) SELECT id, url_afiliado FROM ofertas WHERE id = ?").run(antiga);
  db.prepare("INSERT INTO ofertas_legado (oferta_id, url) VALUES ('__migrado', '')").run();
  const html = await (await bioGET(new Request("http://127.0.0.1/bio", { headers: { "user-agent": "bot" } }))).text();
  assert.ok(html.includes("Publicada ok"));
  assert.ok(html.includes("Legado antigo"));
  assert.ok(!html.includes("Nova bloqueada"));
});

test("legado com destino não reconhecido: redireciona em /ir, mas continua sem ser enviado", async () => {
  const id = oferta("https://loja-antiga.pega.test/legado");
  db.prepare("DELETE FROM ofertas_legado WHERE oferta_id = '__migrado'").run();
  migrarOfertasLegado(db);
  const r = await irGET(new Request("http://x"), { params: Promise.resolve({ id }) });
  assert.equal(r.headers.get("location"), "https://loja-antiga.pega.test/legado");
  assert.equal((await dispararOferta(id, true)).detalhe, MSG_LINK_AGREGADOR);
});

test("Amazon: link direto sai no WhatsApp; /ir leva ao destino (Buffer e vitrine)", async () => {
  const id = oferta(LOJA_OK);
  assert.equal((await dispararOferta(id, true)).status, "simulado");
  const r = await irGET(new Request("http://x"), { params: Promise.resolve({ id }) });
  assert.equal(r.headers.get("location"), LOJA_OK);
});

test("PATCH: lista do ML de outro perfil é salva e retida com motivo (sem erro 400 novo); troca remove o legado", async () => {
  const id = oferta(LOJA_OK);
  db.prepare("DELETE FROM ofertas_legado WHERE oferta_id = '__migrado'").run();
  migrarOfertasLegado(db);
  const LISTA = "https://www.mercadolivre.com.br/social/outroperfil/lists/abc?forceInApp=true";
  const r = await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ url_afiliado: LISTA }) }), { params: Promise.resolve({ id }) });
  assert.equal(r.status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM ofertas_legado WHERE oferta_id = ?").get(id).n, 0);
  const e = await dispararOferta(id, true);
  assert.equal(e.status, "erro");
  assert.ok(MOTIVOS_LISTA.includes(e.detalhe));
  const ruim = await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ url_afiliado: "https://loja.pega.test/qualquer" }) }), { params: Promise.resolve({ id }) });
  assert.equal(ruim.status, 400);
});

test("motivos antigos já gravados continuam reconhecidos (botões da Esteira, reavaliarLink, religar)", () => {
  const antigos = ["Sem link oficial de loja", "Link sem a sua tag de afiliado"];
  const id = oferta(LOJA_OK);
  for (const motivo of [...antigos, MSG_LINK_AGREGADOR, MSG_SEM_SUA_TAG]) {
    db.prepare("INSERT OR REPLACE INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em) VALUES (?, ?, 'descartada', ?, 0, ?, ?)").run(GRUPO, id, motivo, agora(), agora());
    reavaliarLink(id);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM grupo_esteira WHERE oferta_id = ?").get(id).n, 0, motivo);
  }
  assert.equal(motivoPedeNovoLink("Sem link oficial de loja"), true);
  assert.equal(motivoPedeNovoLink(MSG_LINK_AGREGADOR), true);
  assert.equal(motivoPedeNovoLink(MSG_SEM_SUA_TAG), false);
  assert.match(MSG_LINK_AGREGADOR, /não.*Troque o link/);
});

test("feed: oferta legado com destino antigo continua publicável como hoje; a nova com o mesmo destino não", async () => {
  const url = "https://loja-antiga.pega.test/feed";
  const antiga = oferta(url);
  db.prepare("DELETE FROM ofertas_legado WHERE oferta_id = '__migrado'").run();
  migrarOfertasLegado(db);
  const nova = oferta(url);
  assert.equal((await mandarFeed({ ids: [antiga], canal_id: "canal-teste", legenda: "Oferta #publi" })).ok, true);
  assert.equal((await mandarFeed({ ids: [nova], canal_id: "canal-teste", legenda: "Oferta #publi" })).detalhe, MSG_LINK_AGREGADOR);
});

test("feed: oferta legado com a tag de outra pessoa é recusada nos dois caminhos; legado com destino não reconhecido segue aceito", async () => {
  const tercei = "https://www.amazon.com.br/dp/B000000777?tag=outra-pessoa-20";
  const semTag = "https://www.amazon.com.br/dp/B000000778";
  const antigaTercei = oferta(tercei, { titulo: "Legado tag de terceiro" });
  const antigaSemTag = oferta(semTag, { titulo: "Legado sem tag" });
  const antigaOutroSite = oferta("https://loja-antiga.pega.test/rascunho", { titulo: "Legado outro site" });
  db.prepare("DELETE FROM ofertas_legado WHERE oferta_id = '__migrado'").run();
  migrarOfertasLegado(db);
  for (const id of [antigaTercei, antigaSemTag]) {
    const r = await mandarFeed({ ids: [id], canal_id: "canal-teste", legenda: "Oferta #publi" });
    assert.equal(r.ok, false);
    assert.equal(r.detalhe, MSG_SEM_SUA_TAG);
  }
  assert.equal((await mandarFeed({ ids: [antigaOutroSite], canal_id: "canal-teste", legenda: "Oferta #publi" })).ok, true);
  // Rascunho automático: mesmas ofertas, mesma regra.
  db.prepare("DELETE FROM configuracoes WHERE chave LIKE '%rascunho%'").run();
  db.prepare("UPDATE ofertas SET preco = 900, desconto_pct = 90 WHERE id IN (?, ?, ?)").run(antigaTercei, antigaSemTag, antigaOutroSite);
  const r = rascunhoDoDia();
  assert.ok(r);
  assert.ok(!r.ids.includes(antigaTercei) && !r.ids.includes(antigaSemTag));
  assert.ok(r.ids.includes(antigaOutroSite));
});

test("feed: oferta legado com encurtador (amzn.to, meli.la, ML /sec) é recusada nos dois caminhos; lista de outro perfil também", async () => {
  const lista = "https://www.mercadolivre.com.br/social/outroperfil/lists/b802d155-3565-4b07-8893-04c9e80ed084";
  const ids = [
    oferta("https://amzn.to/legado1", { titulo: "Legado amzn.to" }),
    oferta("https://meli.la/legado2", { titulo: "Legado meli.la" }),
    oferta("https://mercadolivre.com/sec/legado3", { titulo: "Legado ML sec" }),
  ];
  const idLista = oferta(lista, { titulo: "Legado lista de outro perfil" });
  db.prepare("DELETE FROM ofertas_legado WHERE oferta_id = '__migrado'").run();
  migrarOfertasLegado(db);
  for (const id of ids) {
    const r = await mandarFeed({ ids: [id], canal_id: "canal-teste", legenda: "Oferta #publi" });
    assert.equal(r.ok, false);
    assert.equal(r.detalhe, MSG_LINK_AGREGADOR);
  }
  assert.equal((await mandarFeed({ ids: [idLista], canal_id: "canal-teste", legenda: "Oferta #publi" })).ok, false);
  db.prepare("DELETE FROM configuracoes WHERE chave LIKE '%rascunho%'").run();
  db.prepare("UPDATE ofertas SET preco = 900, desconto_pct = 90 WHERE id IN (?, ?, ?, ?)").run(...ids, idLista);
  const r = rascunhoDoDia();
  assert.ok(!r || ![...ids, idLista].some((id) => r.ids.includes(id)));
});
