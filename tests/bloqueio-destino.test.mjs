// Mapa dos bloqueios de destino não reconhecido em cada caminho de envio (comportamento atual, sem mudar src/).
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
const { mandarFeed } = await import("../src/lib/feed.ts");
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
    assert.match(r.detalhe, /link oficial de loja/, nome);
    assert.deepEqual(enviosDe(id), [], `${nome}: nada registrado como envio`);
    const g = await dispararOfertaEmGrupos(id, [GRUPO], { ignorarTravas: true });
    assert.equal(g.ok, false, nome);
    assert.match(g.detalhe, /link oficial de loja/, nome);
  }
  const ok = await dispararOferta(oferta(LOJA_OK), true);
  assert.equal(ok.status, "simulado");
});

test("exigência da tag do dono continua: loja oficial sem a tag ou com tag de terceiro não sai", async () => {
  for (const link of [SEM_TAG, TERCEIRO]) {
    const r = await dispararOferta(oferta(link), true);
    assert.equal(r.status, "erro");
    assert.match(r.detalhe, /SUA tag/);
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
    assert.equal(motivoDescarte(base, { titulo: "x", url_afiliado: link, imagem_url: "https://i.pega.test/a.jpg", preco: 10, cupom: "" }), "Sem link oficial de loja");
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
  assert.equal(linha.motivo, "Sem link oficial de loja");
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
  assert.match((await r.json()).erro, /link oficial de loja/);
});

// Furo conhecido: o feed (Buffer) e a /bio não conferem o destino. Fica como todo até a regra compartilhada
// entrar em feed.ts (depois da ENG-28, que já tem ali um filtro para lista social do ML).
test("feed: oferta com destino não reconhecido não entra no post", { todo: "regra compartilhada de destino ainda não chega ao feed" }, async () => {
  const id = oferta(NAO_RECONHECIDOS["site qualquer"]);
  const r = await mandarFeed({ ids: [id], canal_id: "canal-teste", legenda: "Oferta #publi" });
  assert.equal(r.ok, false);
});
