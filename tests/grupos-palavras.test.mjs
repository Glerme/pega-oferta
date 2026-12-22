import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "grupos-palavras-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados, PEGA_OFERTA_API_KEY: "", WHATSAPP_URL: "http://wa.invalid" });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

const { getDb } = await import("../src/lib/db.ts");
const { dispararOfertaEmGrupos } = await import("../src/lib/disparador.ts");
const { MSG_LINK_AGREGADOR } = await import("../src/lib/motivos-link.ts");
const { criarTokenApi } = await import("../src/lib/api-tokens.ts");
const { salvarConfigAutomacao } = await import("../src/lib/db-v4.ts");
const { listarGrupos, moverNaEsteira, triarGrupo, enviarDoGrupo } = await import("../src/lib/grupos.ts");
const { classificarNichos } = await import("../src/lib/nichos.ts");
const { GET: painel, PATCH } = await import("../src/app/api/grupos/route.ts");
const { GET: apiV1 } = await import("../src/app/api/v1/grupos/route.ts");

const db = getDb();
const agora = new Date().toISOString();
db.exec(`
  CREATE TABLE grupos_auto (
    jid TEXT PRIMARY KEY, nome TEXT NOT NULL, instancia TEXT NOT NULL DEFAULT '', nichos TEXT NOT NULL DEFAULT '',
    modo TEXT NOT NULL DEFAULT 'manual', desconto_min INTEGER NOT NULL DEFAULT 0,
    ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL
  );
  CREATE TABLE grupo_esteira (
    jid TEXT NOT NULL, oferta_id TEXT NOT NULL, status TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '',
    manual INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, PRIMARY KEY (jid, oferta_id)
  );
  INSERT INTO configuracoes (chave, valor) VALUES ('esteira_regra_link_v2', 'true');
  INSERT INTO configuracoes (chave, valor) VALUES ('esteira_grama_alta_pokemon_v1', 'true');
  ALTER TABLE ofertas ADD COLUMN nichos TEXT;
  ALTER TABLE fontes ADD COLUMN nicho TEXT NOT NULL DEFAULT '';
`);
const grupo = db.prepare("INSERT INTO grupos_auto (jid, nome, nichos, instancia, criado_em) VALUES (?, ?, ?, 'principal', ?)");
grupo.run("pokemon", "Grama Alta • Ofertas Pokémon", "", agora);
grupo.run("ninja", "Promo Ninja", "brinquedos", agora);
grupo.run("outro", "Outro grupo", "", agora);
grupo.run("automotivos", "Promo Ninja [Automotivos]", "auto", agora);
const oferta = db.prepare(`
  INSERT INTO ofertas (id, marca_id, titulo, loja, url_original, url_afiliado, preco, desconto_pct, imagem_url, hash_dedup, criado_em)
  VALUES (?, 'local', ?, ?, '', ?, ?, ?, 'https://m.media-amazon.com/images/I/foto.jpg', ?, ?)
`);
function inserir(id, titulo, { loja = "amazon", link = "https://www.amazon.com.br/dp/B000000001", preco = 100, desconto = 35 } = {}) {
  oferta.run(id, titulo, loja, link, preco, desconto, id, agora);
}
const fixtures = JSON.parse(fs.readFileSync(new URL("./fixtures/grupos-palavras.json", import.meta.url)));
for (const { id, titulo } of fixtures) inserir(id, titulo);
const carrosMotos = JSON.parse(fs.readFileSync(new URL("./fixtures/grupos-carro-moto.json", import.meta.url)));
for (const { id, titulo } of carrosMotos) inserir(id, titulo);
db.prepare("UPDATE ofertas SET nichos = 'celulares,auto' WHERE id = 'moto-g17'").run();
db.prepare("INSERT INTO fontes (id, nome, tipo, marca_id, criado_em, nicho) VALUES ('fonte-auto', 'Auto local', 'rss', 'local', ?, 'auto')")
  .run(agora);
db.prepare("UPDATE ofertas SET fonte_id = 'fonte-auto' WHERE id = 'moto-g17-sem-marca'").run();
inserir("pc", "PC Gámer");
inserir("pc-bloqueado", "PC Gamer recondicionado");
inserir("pcx", "PCX básico");
inserir("teclado", "Teclado mecânico");
inserir("caro", "PC Gamer caro", { preco: 250 });
inserir("barato", "PC Gamer barato", { preco: 20 });
inserir("desconto", "PC Gamer promoção", { desconto: 5 });
inserir("shopee", "PC Gamer Shopee", { loja: "shopee", link: "https://shopee.com.br/produto" });
inserir("sem-link", "PC Gamer sem link", { link: "https://loja.invalid/produto" });
db.prepare("INSERT INTO grupo_esteira (jid, oferta_id, status, criado_em, atualizado_em) VALUES ('pokemon','magic','fila',?,?)")
  .run(agora, agora);
db.prepare("INSERT INTO grupo_esteira (jid, oferta_id, status, criado_em, atualizado_em) VALUES ('automotivos','moto-g17','fila',?,?)")
  .run(agora, agora);
salvarConfigAutomacao({ ativo: false, coletar_rss: false });
function estado(jid, id) {
  return db.prepare("SELECT status, motivo, manual FROM grupo_esteira WHERE jid = ? AND oferta_id = ?").get(jid, id);
}
const rota = "http://127.0.0.1/api/grupos";
const editar = (dados) => PATCH(new Request(rota, { method: "PATCH", body: JSON.stringify(dados) }));
const achar = (jid) => listarGrupos().find((g) => g.jid === jid);

let chamadas = [];
let offline = false;
globalThis.fetch = async (url, init) => {
  chamadas.push(String(url));
  assert.ok(init.headers["x-whatsapp-token"]);
  if (offline) throw new Error("offline simulado");
  if (url === "http://wa.invalid/status") return Response.json({ instancias: [{ id: "principal" }] });
  if (url === "http://wa.invalid/grupos?instancia=todas") return Response.json({ grupos: [{ jid: "pokemon", participantes: 123 }] });
  assert.fail(`Provedor inesperado: ${url}`);
};

test("Grama Alta segue o filtro do painel, sem trava por nome, e a chave antiga da migração é ignorada", async () => {
  assert.deepEqual(achar("ninja").palavras_incluir, []);
  assert.deepEqual(achar("ninja").palavras_excluir, []);
  assert.equal("exige_tema_pokemon" in achar("pokemon"), false);
  assert.equal(estado("pokemon", "magic").status, "fila");
  assert.equal(db.prepare("SELECT valor FROM configuracoes WHERE chave = 'esteira_grama_alta_pokemon_v1'").get().valor, "true");
  triarGrupo("pokemon");
  for (const { id } of fixtures) assert.notEqual(estado("pokemon", id).status, "descartada", id);
  assert.equal((await editar({ jid: "pokemon", palavras_incluir: "pokemon!, pikachu!, pokebola" })).status, 200);
  // licenciado-pokemon fica fora da conta: "Pokémon-Pikachu" com hífen não casa palavra inteira no filtro genérico
  for (const { id, tema } of fixtures.filter((f) => f.id !== "licenciado-pokemon")) {
    assert.equal(estado("pokemon", id).status, tema ? "fila" : "descartada", id);
    if (!tema) assert.equal(estado("pokemon", id).motivo, "Sem palavra de inclusão do grupo", id);
  }
  triarGrupo("ninja");
  assert.equal(estado("ninja", "barbie").status, "fila");
  assert.equal(estado("ninja", "cartas-pokemon").status, "fila");
  assert.equal(estado("ninja", "pc").motivo, "Fora do nicho do grupo");
  assert.deepEqual(chamadas, []);
});

test("Carro & Moto reclassifica um Moto G17 persistido e impede que uma fonte automotiva reaplique o nicho", () => {
  triarGrupo("automotivos");
  for (const { id, titulo, automotivo } of carrosMotos) {
    assert.equal(classificarNichos(titulo).includes("auto"), automotivo, titulo);
    assert.equal(estado("automotivos", id).status, automotivo ? "fila" : "descartada", titulo);
  }
  assert.equal(estado("automotivos", "moto-g17").motivo, "Fora do nicho do grupo");
  assert.equal(db.prepare("SELECT nichos FROM ofertas WHERE id = 'moto-g17'").get().nichos, "celulares");
  assert.equal(db.prepare("SELECT nichos FROM ofertas WHERE id = 'moto-g17-sem-marca'").get().nichos, "celulares");
  assert.equal(db.prepare("SELECT valor FROM configuracoes WHERE chave = 'nichos_carro_moto_v3'").get().valor, "true");
});

test("filtros reais compõem categoria ou nicho com inclusão, exclusão e condições comerciais", async () => {
  triarGrupo("outro");
  moverNaEsteira("outro", "barbie", "descartada");
  db.prepare("UPDATE grupo_esteira SET status = 'enviada' WHERE jid = 'outro' AND oferta_id = 'magic'").run();
  const resposta = await editar({
    jid: "outro",
    nichos: ["games"],
    nova_categoria: { nome: "Computadores", palavras: " pc!, Teclado\nPC!" },
    palavras_incluir: "PC!, teclado, JOGO,  , !",
    palavras_excluir: "recondicionado, antigo!",
    desconto_min: 20,
    preco_min: 50,
    preco_max: 150,
    lojas: ["amazon"],
  });
  assert.equal(resposta.status, 200);
  const config = (await resposta.json()).grupo;
  assert.deepEqual(config.palavras_incluir, ["PC!", "teclado", "JOGO"]);
  assert.equal(config.categorias_ids.length, 1);
  for (const id of ["pc", "teclado", "jogo-pokemon"]) assert.equal(estado("outro", id).status, "fila", id);
  for (const [id, motivo] of [
    ["pc-bloqueado", "Palavra excluída pelo grupo"], ["pcx", "Fora do nicho do grupo"],
    ["caro", "Acima de R$ 150"], ["barato", "Abaixo de R$ 50"], ["desconto", "Desconto 5% (mínimo 20%)"],
    ["shopee", "Shopee desmarcada no grupo"], ["sem-link", MSG_LINK_AGREGADOR],
  ]) assert.equal(estado("outro", id).motivo, motivo, id);
  assert.equal(estado("outro", "barbie").manual, 1);
  assert.equal(estado("outro", "magic").status, "enviada");
  assert.equal(estado("ninja", "barbie").status, "fila");
  assert.equal(estado("pokemon", "cartas-pokemon").status, "fila");
  await editar({ jid: "outro", palavras_excluir: "" });
  assert.equal(estado("outro", "pc-bloqueado").status, "fila");
  await editar({ jid: "outro", palavras_excluir: "recondicionado, antigo!" });

  const retorno = await painel(new Request(rota));
  const { categorias_personalizadas: categorias } = await retorno.json();
  assert.deepEqual(categorias, [{ id: config.categorias_ids[0], nome: "Computadores", palavras: ["pc!", "Teclado"] }]);
  assert.equal((await editar({ jid: "ninja", nichos: [], categorias_ids: config.categorias_ids, palavras_incluir: "gámer!" })).status, 200);
  assert.equal(estado("ninja", "pc").status, "fila");
  assert.equal(estado("ninja", "teclado").motivo, "Sem palavra de inclusão do grupo");
  assert.equal((await editar({ jid: "ninja", palavras_incluir: "" })).status, 200);
  assert.equal(estado("ninja", "teclado").status, "fila");
  assert.equal((await editar({ jid: "ninja", categorias_ids: [], nichos: ["brinquedos"] })).status, 200);
  assert.equal(estado("ninja", "barbie").status, "fila");
  assert.equal(estado("ninja", "pc").motivo, "Fora do nicho do grupo");
  assert.equal((await editar({ jid: "outro", categorias_ids: ["externa"] })).status, 400);
  assert.equal((await editar({ jid: "outro", nova_categoria: { nome: "Incompleta", palavras: "!!!" } })).status, 400);
  assert.equal((await editar({ jid: "ausente", nova_categoria: { nome: "Órfã", palavras: "livro" } })).status, 404);
  assert.deepEqual(achar("outro").categorias_ids, config.categorias_ids);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM categorias_grupo").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM envios").get().n, 0);
});

test("GET v1 exige credencial local, conserva a carga do WhatsApp e expõe filtros persistidos", async () => {
  const { token } = criarTokenApi("integração local");
  const url = "http://127.0.0.1/api/v1/grupos";
  const pedir = (chave) => apiV1(new Request(url, { headers: { authorization: `Bearer ${chave}` } }));
  assert.equal((await pedir("inválido")).status, 401);
  assert.deepEqual(chamadas, []);
  const resposta = await pedir(token);
  assert.equal(resposta.status, 200);
  const dadosApi = await resposta.json();
  assert.deepEqual(dadosApi.instancias, [{ id: "principal" }]);
  assert.deepEqual(dadosApi.grupos, [{ jid: "pokemon", participantes: 123 }]);
  assert.deepEqual(dadosApi.grupos_configurados.find((g) => g.jid === "outro").palavras_excluir, ["recondicionado", "antigo!"]);
  assert.equal(dadosApi.categorias_personalizadas[0].nome, "Computadores");
  offline = true;
  const indisponivel = await pedir(token);
  assert.equal(indisponivel.status, 503);
  assert.deepEqual((await indisponivel.json()).grupos_configurados, dadosApi.grupos_configurados);
  offline = false;

  const verificar = `
    import { registrar } from "./tests/carregador-tsx.mjs";
    await registrar();
    const { criarTokenApi } = await import("./src/lib/api-tokens.ts");
    const { GET } = await import("./src/app/api/v1/grupos/route.ts");
    globalThis.fetch = async () => Response.json({});
    const pedir = (token) => GET(new Request("http://127.0.0.1/api/v1/grupos", {
      headers: { authorization: "Bearer " + token },
    }));
    const resposta = await pedir(process.env.TOKEN_TESTE);
    const local = await pedir(criarTokenApi("local").token);
    console.log(JSON.stringify({ status: resposta.status, dados: await local.json() }));
  `;
  const ler = (dir) => JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", verificar], {
    env: { ...process.env, PEGA_DADOS_DIR: dir, TOKEN_TESTE: token },
    encoding: "utf8",
  }));
  const reiniciado = ler(dados);
  assert.equal(reiniciado.status, 200);
  assert.deepEqual(reiniciado.dados.grupos_configurados, dadosApi.grupos_configurados);
  assert.deepEqual(reiniciado.dados.categorias_personalizadas, dadosApi.categorias_personalizadas);
  const outraInstalacao = ler(path.join(dados, "outra-conta"));
  assert.equal(outraInstalacao.status, 401);
  assert.deepEqual(outraInstalacao.dados.grupos_configurados, []);
  assert.deepEqual(outraInstalacao.dados.categorias_personalizadas, []);
});

test("oferta sem foto não entra na fila, não é enviada nem se devolvida à mão, e volta quando ganha foto", async () => {
  const { PATCH: editarOferta } = await import("../src/app/api/ofertas/[id]/route.ts");
  inserir("barbie-sem-foto", "Boneca Barbie Dreamhouse");
  db.prepare("UPDATE ofertas SET imagem_url = '' WHERE id = 'barbie-sem-foto'").run();
  triarGrupo("ninja");
  assert.deepEqual({ ...estado("ninja", "barbie-sem-foto") }, { status: "descartada", motivo: "Sem foto", manual: 0 });

  moverNaEsteira("ninja", "barbie-sem-foto", "fila");
  chamadas = [];
  const r = await enviarDoGrupo("ninja", { ofertaId: "barbie-sem-foto" });
  assert.equal(r.enviadas, 0);
  assert.equal(estado("ninja", "barbie-sem-foto").status, "descartada");
  assert.equal(estado("ninja", "barbie-sem-foto").motivo, "Sem foto");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM envios WHERE oferta_id = 'barbie-sem-foto' AND status = 'bloqueado'").get().n, 1);
  assert.deepEqual(chamadas, []);

  // Descarte automatico (manual = 0) e reavaliado quando a oferta ganha foto
  db.prepare("UPDATE grupo_esteira SET manual = 0 WHERE oferta_id = 'barbie-sem-foto'").run();
  const resposta = await editarOferta(
    new Request("http://127.0.0.1/api/ofertas/barbie-sem-foto", { method: "PATCH", body: JSON.stringify({ imagem_url: "https://m.media-amazon.com/images/I/barbie.jpg" }) }),
    { params: Promise.resolve({ id: "barbie-sem-foto" }) }
  );
  assert.equal(resposta.status, 200);
  triarGrupo("ninja");
  assert.equal(estado("ninja", "barbie-sem-foto").status, "fila");
});
