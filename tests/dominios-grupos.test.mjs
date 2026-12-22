import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { Readable } from "node:stream";
import { after, before, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-dominios-"));
process.env.PEGA_DADOS_DIR = pasta;
process.env.NEXT_PUBLIC_APP_URL = "https://ofertas.pega.test";
await registrar();

const { getDb, migrarOfertasLegado, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { cadastrarDominio, listarDominios, origemDosLinksDoGrupo, pausarDominio } = await import("../src/lib/dominios.ts");
const { provaDns, verificarDominio } = await import("../src/lib/verificar-dominio.ts");
const { adicionarGrupo, atualizarGrupo, rodadaDeEnvios } = await import("../src/lib/grupos.ts");
const { dispararOferta, dispararOfertaEmGrupos } = await import("../src/lib/disparador.ts");
const { cliquesDesde, codigoPara } = await import("../src/lib/link-proprio.ts");
const { salvarRastreio } = await import("../src/lib/rastreio.ts");
const { middleware } = await import("../src/middleware.ts");
const { NextRequest } = await import("next/server.js");
const atalhos = await import("../src/app/l/[codigo]/route.ts");
const antigos = await import("../src/app/ir/[id]/route.ts");
const { PATCH: editarOferta } = await import("../src/app/api/ofertas/[id]/route.ts");

const db = getDb();
after(() => {
  db.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

const principal = "ofertas.pega.test";
const marca1 = "achado.pega.net";
const marca2 = "grama.pega.net";
const grupos = ["10001@g.us", "10002@g.us", "10003@g.us"];
const linkML = "https://www.mercadolivre.com.br/p/MLB123?matt_word=pega&matt_tool=123456";
const linkAmazon = "https://www.amazon.com.br/dp/B000000000?tag=exemplo-20";
const verificado = { controle: "ok", dns: "ok", https: "ok", detalhe: "" };
const req = (host, pathname, headers = {}, method = "GET") => new NextRequest(`http://localhost:3000${pathname}`, {
  method, headers: { host, "user-agent": "Mozilla/5.0 Windows", ...headers },
});
const abrir = (host, codigo) => atalhos.GET(req(host, `/l/${codigo}`), { params: Promise.resolve({ codigo }) });
const avisoDoGrupo = (destino) => db.prepare("SELECT mensagem FROM envios WHERE destino = ? ORDER BY rowid DESC LIMIT 1").get(destino).mensagem;
const artigo = (id, link, loja) => db.prepare(`
  INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em)
  VALUES (?, 'dominios-marca', 'Oferta em teste', ?, 80, ?, ?, 'https://img.pega.test/produto.jpg', ?, 'aprovada', ?)
`).run(id, loja, link, link, id, new Date().toISOString());

before(() => {
  assert.equal(cadastrarDominio(marca1), true);
  assert.equal(cadastrarDominio(marca2), true);
  salvarConfigOperacao({ modo_teste: true, limite_diario: 30, intervalo_segundos: 0, horario_inicio: "00:00", horario_fim: "00:00" });
  db.prepare(`INSERT INTO marcas (id, nome, slug, amazon_tag, mercadolivre_tag, template_mensagem, criado_em)
    VALUES ('dominios-marca', 'Teste', 'dominios-marca', 'exemplo-20', 'pega:123456', '{{titulo}}\n{{link}}', ?)`).run(new Date().toISOString());
});

test("verificação confirma o TXT e checa todos os IPs públicos antes de abrir o HTTPS", async () => {
  const token = "token-local";
  const consultas = [];
  let ipv4 = ["8.8.8.8", "1.1.1.1"];
  const resolver = {
    async resolveTxt(nome) {
      consultas.push(nome);
      return [[provaDns(token)]];
    },
    async resolve4() { return ipv4; },
    async resolve6() { return ["2606:4700::1111"]; },
  };
  const conferidos = [];
  const conferir = async (host, endereco, prova) => {
    conferidos.push(endereco);
    return host === marca1 && prova === token;
  };
  assert.equal((await verificarDominio(marca1, token, { resolver, conferir })).https, "ok");
  assert.deepEqual(consultas, [`_pega-oferta.${marca1}`]);
  assert.deepEqual(conferidos, [
    { ip: "8.8.8.8", familia: 4 }, { ip: "1.1.1.1", familia: 4 }, { ip: "2606:4700::1111", familia: 6 },
  ]);
  conferidos.length = 0;
  ipv4 = ["8.8.8.8", "192.168.1.1"];
  assert.equal((await verificarDominio(marca1, token, { resolver, conferir })).dns, "erro");
  assert.deepEqual(conferidos, []);
  ipv4 = ["8.8.8.8"];
  resolver.resolve6 = async () => ["::ffff:127.0.0.1"];
  assert.equal((await verificarDominio(marca1, token, { resolver, conferir })).dns, "erro");
  assert.deepEqual(conferidos, []);
  assert.equal((await verificarDominio(marca1, "outro-token", { resolver, conferir })).controle, "erro");
  resolver.resolve6 = async () => [];
  assert.equal((await verificarDominio(marca1, token, { resolver, conferir: async () => false })).https, "erro");
});

test("a sondagem HTTPS fixa o IP, confere o certificado do host e para em redirects", async (t) => {
  const token = "token-local";
  const resolver = {
    async resolveTxt() { return [[provaDns(token)]]; },
    async resolve4() { return ["8.8.8.8"]; },
    async resolve6() { return []; },
  };
  const pedidos = [];
  let status = 302;
  const transporte = t.mock.method(https, "request", (opcoes, receber) => {
    pedidos.push(opcoes);
    return Object.assign(new EventEmitter(), {
      end() {
        const resposta = Readable.from([Buffer.from(provaDns(token))]);
        resposta.statusCode = status;
        resposta.headers = { location: `https://${marca2}/` };
        receber(resposta);
      },
    });
  });
  syncBuiltinESMExports();
  try {
    assert.equal((await verificarDominio(marca1, token, { resolver })).https, "erro");
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].hostname, "8.8.8.8");
    assert.equal(pedidos[0].family, 4);
    assert.equal(pedidos[0].servername, marca1);
    assert.equal(pedidos[0].headers.Host, marca1);
    assert.equal(pedidos[0].rejectUnauthorized, true);
    assert.equal(pedidos[0].port, 443);
    status = 200;
    assert.equal((await verificarDominio(marca1, token, { resolver })).https, "ok");
  } finally {
    transporte.mock.restore();
    syncBuiltinESMExports();
  }
});

test("host público tem somente caminhos de links e verifica o proxy no próprio host", async () => {
  assert.equal(cadastrarDominio(principal), false);
  assert.equal(cadastrarDominio("127.0.0.1"), false);
  assert.equal(cadastrarDominio(marca1), false);

  for (const rota of ["/", "/entrar", "/instalar", "/api/auth", "/api/dominios", "/configuracoes/dominios", "/vitrine", "/bio", "/ir/antigo", "/_next/static/arquivo.js"]) {
    assert.equal(middleware(req(marca1, rota, { "x-forwarded-host": principal })).status, 403, rota);
  }
  assert.equal(middleware(req(principal, "/api/dominios")).status, 401);
  assert.equal(middleware(req("127.0.0.1:3000", "/")).status, 403);
  assert.equal(middleware(req("desconhecido.pega.net", "/l/verificar")).status, 403);
  assert.equal(middleware(req(marca1, "/l/verificar", {}, "POST")).status, 403);
  const r = await abrir(marca1, "verificar");
  assert.equal(r.status, 200);
  assert.equal(await r.text(), provaDns(listarDominios().find((d) => d.host === marca1).token));
});

test("piloto e manual enviam códigos por grupo, preservam etiqueta e contam cliques separados", async () => {
  for (const jid of grupos) adicionarGrupo(jid, jid, "");
  atualizarGrupo(grupos[0], { modo: "auto", dominio_links: marca1 });
  atualizarGrupo(grupos[1], { dominio_links: marca1 });
  db.prepare("UPDATE dominios_links SET verificacao = ?, verificado_em = ? WHERE host = ?")
    .run(JSON.stringify(verificado), new Date().toISOString(), marca1);

  salvarRastreio(grupos[0], { ml_link: linkML.replace("matt_word=pega", "matt_word=grupo1"), amazon_tag: "grupo1-20" });
  artigo("of1", linkML, "mercadolivre");
  assert.equal((await rodadaDeEnvios()).postadas, 1);
  assert.equal((await dispararOfertaEmGrupos("of1", grupos.slice(1), {
    mensagemCustom: `Na mão https://${principal}/ir/of1`, ignorarTravas: true,
  })).enviados, 2);
  const urls = grupos.map((jid) => new URL(avisoDoGrupo(jid).match(/https:\/\/\S+/)[0]));
  assert.deepEqual(urls.map((url) => url.hostname), [marca1, marca1, principal]);
  assert.equal(new Set(urls.map((url) => url.pathname)).size, 3);
  const codigos = urls.map((url) => url.pathname.split("/").pop());
  const clique1 = await abrir(marca1, codigos[0]);
  assert.match(clique1.headers.get("location"), /matt_word=grupo1/);
  assert.equal((await abrir(marca1, codigos[1])).headers.get("location"), linkML);
  assert.equal((await abrir(marca2, codigos[0])).status, 404);
  assert.equal((await abrir(marca1, codigos[2])).status, 404);
  assert.equal((await abrir(principal, codigos[2])).status, 302);
  assert.deepEqual(new Set(cliquesDesde("").map((c) => c.jid)), new Set(grupos));

  pausarDominio(marca1);
  assert.equal(await origemDosLinksDoGrupo(marca1), `https://${principal}`);
  await dispararOfertaEmGrupos("of1", [grupos[0]], { ignorarTravas: true });
  assert.match(avisoDoGrupo(grupos[0]), new RegExp(`https://${principal}/l/${codigos[0]}`));
  assert.equal((await abrir(marca1, codigos[0])).status, 302);

  artigo("amz1", linkAmazon, "amazon");
  await dispararOfertaEmGrupos("amz1", [grupos[0]], { ignorarTravas: true });
  assert.match(avisoDoGrupo(grupos[0]), /https:\/\/www\.amazon\.com\.br\/dp\/B000000000\?tag=grupo1-20/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM links_curtos WHERE oferta_id = 'amz1'").get().n, 0);

  db.prepare(`INSERT INTO conexoes (id, tipo, nome, marca_id, destino, criado_em)
    VALUES ('conexao-local', 'whatsapp_baileys', 'Conexão local', 'dominios-marca', ?, ?)`)
    .run(grupos[0], new Date().toISOString());
  const legado = await dispararOferta("of1", true);
  assert.equal(legado.status, "simulado");
  assert.match(legado.mensagem, new RegExp(`https://${principal}/l/${codigos[0]}`));
});

test("links antigos mantêm destino e histórico, inclusive ML .com/sec e lojas fora da lista", async () => {
  artigo("antigo", linkML, "mercadolivre");
  const res = await antigos.GET(req(principal, "/ir/antigo"), { params: Promise.resolve({ id: "antigo" }) });
  assert.equal(res.headers.get("location"), linkML);
  assert.equal(db.prepare("SELECT cliques FROM ofertas WHERE id = 'antigo'").get().cliques, 1);
  const historicos = { sec: "https://mercadolivre.com/sec/2abcDEF", loja: "https://externo.pega.test/p?x=1" };
  artigo("loja", historicos.loja, "outra");
  // Simula o banco anterior à política: a migração marca as linhas que já existem, uma vez só.
  db.prepare("DELETE FROM ofertas_legado WHERE oferta_id = '__migrado'").run();
  migrarOfertasLegado(db);
  artigo("nova-loja", historicos.loja, "outra");
  migrarOfertasLegado(db);
  const marcas = () => db.prepare("SELECT COUNT(*) n FROM ofertas_legado WHERE oferta_id IN ('loja', 'nova-loja')").get().n;
  assert.equal(marcas(), 1, "migração idempotente: oferta criada depois não vira legado");
  const novaLoja = await antigos.GET(req(principal, "/ir/nova-loja"), { params: Promise.resolve({ id: "nova-loja" }) });
  assert.equal(novaLoja.headers.get("location"), "/vitrine");
  assert.equal(db.prepare("SELECT cliques FROM ofertas WHERE id = 'nova-loja'").get().cliques, 0);
  for (const [id, url] of Object.entries(historicos)) {
    if (id !== "loja") artigo(id, url, "outra");
    const r = await antigos.GET(req(principal, `/ir/${id}`), { params: Promise.resolve({ id }) });
    assert.equal(r.headers.get("location"), url);
    assert.equal(db.prepare("SELECT cliques FROM ofertas WHERE id = ?").get(id).cliques, 1);
    const cod = `Hist${id}`.slice(0, 7).padEnd(7, "0");
    db.prepare("INSERT INTO links_curtos (codigo, oferta_id, jid, url, criado_em) VALUES (?, ?, ?, ?, ?)")
      .run(cod, id, grupos[0], url, new Date().toISOString());
    assert.equal((await abrir(principal, cod)).headers.get("location"), url);
  }
  const editar = (id, corpo) => editarOferta(new Request(`http://${principal}/api/ofertas/${id}`, { method: "PATCH", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  assert.equal((await editar("loja", { url_afiliado: "https://outro.pega.test/x" })).status, 400);
  assert.equal((await editar("loja", { url_afiliado: historicos.loja })).status, 200);
  assert.equal((await editar("loja", { url_afiliado: "https://www.amazon.com.br/dp/B000000001?tag=pega-20" })).status, 200);
  assert.equal((await editar("loja", { url_afiliado: historicos.loja })).status, 400, "voltar ao destino antigo é troca de destino");
  db.prepare("UPDATE ofertas SET url_afiliado = ? WHERE id = 'loja'").run(historicos.loja);
  const trocado = await antigos.GET(req(principal, "/ir/loja"), { params: Promise.resolve({ id: "loja" }) });
  assert.equal(trocado.headers.get("location"), "/vitrine", "destino trocado perde o legado");
  for (const [i, perigoso] of ["javascript:alert(1)", "data:text/html,x", "https://u:p@externo.pega.test/", "http://127.0.0.1/", "http://localhost/", "http://[::1]/", "https://interno/", "https://x.internal/", "ftp://externo.pega.test/"].entries()) {
    const id = `ruim${i}`;
    artigo(id, perigoso, "outra");
    const r = await antigos.GET(req(principal, `/ir/${id}`), { params: Promise.resolve({ id }) });
    assert.equal(r.headers.get("location"), "/vitrine", perigoso);
    assert.equal(db.prepare("SELECT cliques FROM ofertas WHERE id = ?").get(id).cliques, 0);
    const cod = `Ruim${i}`.padEnd(7, "0");
    db.prepare("INSERT INTO links_curtos (codigo, oferta_id, jid, url, criado_em) VALUES (?, ?, ?, ?, ?)")
      .run(cod, id, grupos[0], perigoso, new Date().toISOString());
    assert.equal((await abrir(principal, cod)).status, 404, perigoso);
  }
  const legado = "Histor1";
  db.prepare("INSERT INTO links_curtos (codigo, oferta_id, jid, url, criado_em) VALUES (?, ?, ?, ?, ?)")
    .run(legado, "oferta-antiga", grupos[0], linkML, new Date().toISOString());
  assert.equal((await abrir(principal, legado)).headers.get("location"), linkML);
});

test("visitantes únicos: sem PEGA_CONFIAR_PROXY o IP do cabeçalho é ignorado; com ele, distingue visitantes", async () => {
  const contar = (cod) => db.prepare("SELECT COUNT(*) n, SUM(unico) u FROM cliques WHERE codigo = ?").get(cod);
  const abrirCom = (cod, ip) => atalhos.GET(req(principal, `/l/${cod}`, { "x-real-ip": ip }), { params: Promise.resolve({ codigo: cod }) });
  const inserir = (cod) => db.prepare("INSERT INTO links_curtos (codigo, oferta_id, jid, url, criado_em) VALUES (?, ?, ?, ?, ?)")
    .run(cod, `o-${cod}`, grupos[0], linkML, new Date().toISOString());
  const anterior = process.env.PEGA_CONFIAR_PROXY;
  try {
    delete process.env.PEGA_CONFIAR_PROXY;
    inserir("SemPrx1");
    await abrirCom("SemPrx1", "198.51.100.1");
    await abrirCom("SemPrx1", "198.51.100.2");
    assert.equal(contar("SemPrx1").n, 1);
    process.env.PEGA_CONFIAR_PROXY = "1";
    inserir("ComPrx1");
    await abrirCom("ComPrx1", "198.51.100.1");
    await abrirCom("ComPrx1", "198.51.100.2");
    assert.deepEqual({ ...contar("ComPrx1") }, { n: 2, u: 2 });
  } finally {
    if (anterior === undefined) delete process.env.PEGA_CONFIAR_PROXY; else process.env.PEGA_CONFIAR_PROXY = anterior;
  }
});

test("sonda HTTP no loopback: só com o Host do painel em /l/ping; loopback puro e host de grupo seguem bloqueados", async () => {
  assert.equal(middleware(req(principal, "/l/ping")).status, 200);
  assert.equal(await (await atalhos.GET(req(principal, "/l/ping"), { params: Promise.resolve({ codigo: "ping" }) })).text(), "pega-ok");
  assert.equal(middleware(req("127.0.0.1:3000", "/l/ping")).status, 403);
  assert.equal(middleware(req("host-qualquer.exemplo.net", "/l/ping")).status, 403);
  assert.equal(middleware(req(marca1, "/l/ping")).status, 403);
  assert.equal(middleware(req(marca1, "/api/dominios")).status, 403);
});
