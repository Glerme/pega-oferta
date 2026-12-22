// ENG-30: a listagem de ofertas informa o motivo da retenção só quando o Piloto de fato seguraria a oferta nas conexões antigas.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-selo-"));
process.env.PEGA_DADOS_DIR = pasta;
await registrar();

const { getDb } = await import("../src/lib/db.ts");
const { salvarConfigAutomacao } = await import("../src/lib/db-v4.ts");
const { GET } = await import("../src/app/api/ofertas/route.ts");
const { avisoCurto, MSG_LINK_AGREGADOR, MSG_LISTA_OUTRO_PERFIL, MSG_LISTA_SEM_TAG, MSG_SEM_SUA_TAG } = await import("../src/lib/motivos-link.ts");

const db = getDb();
after(() => { db.close(); fs.rmSync(pasta, { recursive: true, force: true }); });

const agora = () => new Date().toISOString();
const oferta = (id, url, status = "nova") =>
  db.prepare(`INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em)
    VALUES (?, 'selo-marca', ?, 'amazon', 80, ?, ?, 'https://img.pega.test/p.jpg', ?, ?, ?)`).run(id, `Oferta ${id}`, url, url, id, status, agora());
const motivos = async () => Object.fromEntries((await (await GET(new Request("http://x/api/ofertas"))).json()).ofertas.map((o) => [o.id, o.motivo_retencao]));

before(() => {
  db.prepare("INSERT INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em) VALUES ('selo-marca', 'Teste', 'selo-marca', 'exemplo-20', '{{titulo}}', ?)").run(agora());
  oferta("valida", "https://www.amazon.com.br/dp/B000000000?tag=exemplo-20");
  oferta("sem-tag", "https://www.amazon.com.br/dp/B000000001");
  oferta("desconhecida", "https://loja.pega.test/produto");
  oferta("fila", "https://loja.pega.test/outra", "aprovada");
});

test("sem conexão antiga ativa ou com o envio das aprovadas desligado, nenhum selo", async () => {
  salvarConfigAutomacao({ disparar_aprovadas: true });
  assert.ok(Object.values(await motivos()).every((m) => !m));
  db.prepare("INSERT INTO conexoes (id, marca_id, tipo, nome, destino, ativa, criado_em) VALUES ('c1', 'selo-marca', 'webhook', 'Hook', 'https://hook.pega.test', 1, ?)").run(agora());
  salvarConfigAutomacao({ disparar_aprovadas: false });
  assert.ok(Object.values(await motivos()).every((m) => !m));
});

test("com conexão ativa e envio das aprovadas ligado: selo só para link não reconhecido e sem a tag", async () => {
  salvarConfigAutomacao({ disparar_aprovadas: true });
  const m = await motivos();
  assert.equal(m.desconhecida, avisoCurto(MSG_LINK_AGREGADOR));
  assert.equal(m["sem-tag"], avisoCurto(MSG_SEM_SUA_TAG));
  assert.ok(!m.valida);
  assert.equal(m.fila, undefined); // só a coluna Novas
});

test("conexão desativada tira o selo", async () => {
  db.prepare("UPDATE conexoes SET ativa = 0").run();
  assert.ok(Object.values(await motivos()).every((x) => !x));
});

test("os 4 motivos de link têm aviso curto; motivo sem aviso cai na mensagem completa", () => {
  const curtos = [MSG_LINK_AGREGADOR, MSG_SEM_SUA_TAG, MSG_LISTA_OUTRO_PERFIL, MSG_LISTA_SEM_TAG].map(avisoCurto);
  for (const c of curtos) assert.match(c, /^Não vai sair no Telegram\/webhook: /);
  assert.equal(new Set(curtos).size, 4);
  assert.ok(curtos.every((c) => c.length < 130));
  assert.equal(avisoCurto("Motivo novo qualquer"), "Motivo novo qualquer");
});
