import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

// Chaves falsas: nada aqui fala com a API de verdade (fetch e sempre mockado)
const dados = fs.mkdtempSync(path.join(os.tmpdir(), "busca-termos-"));
Object.assign(process.env, {
  PEGA_DADOS_DIR: dados,
  WHATSAPP_URL: "http://wa.invalid",
  ALIEXPRESS_APP_KEY: "chave-falsa",
  ALIEXPRESS_APP_SECRET: "segredo-falso",
});
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

const { getDb } = await import("../src/lib/db.ts");
const { adicionarGrupo, atualizarGrupo, esteiraDoGrupo } = await import("../src/lib/grupos.ts");
const { assinarAliExpress, buscarProdutosAliExpress, statusAliExpressApi, salvarCredenciaisAliExpress } = await import(
  "../src/lib/aliexpress-api.ts"
);
const { buscarProdutosShopee, salvarCredenciaisShopee } = await import("../src/lib/shopee-api.ts");
const { linkComTagDoUsuario, linkDeLojaOficial } = await import("../src/lib/afiliado.ts");
const busca = await import("../src/lib/busca-termos.ts");

const db = getDb();
// Instalação anterior ao estado de sucesso individual por loja.
db.exec(`CREATE TABLE buscas_termos_estado (
  jid TEXT NOT NULL,
  termo TEXT NOT NULL,
  ultima_busca TEXT NOT NULL DEFAULT '',
  proxima_busca TEXT NOT NULL DEFAULT '',
  novas INTEGER NOT NULL DEFAULT 0,
  erro TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (jid, termo)
)`);
const fetchOriginal = globalThis.fetch;
after(() => {
  globalThis.fetch = fetchOriginal;
});

let chamadas = [];
let respostaAli = () => ({});
let respostaShopee = () => ({});

function mockFetch() {
  chamadas = [];
  globalThis.fetch = async (url, init = {}) => {
    const corpo = String(init.body || "");
    chamadas.push({ url: String(url), corpo, headers: init.headers });
    if (String(url) === "https://api-sg.aliexpress.com/sync") return Response.json(respostaAli(new URLSearchParams(corpo)));
    if (String(url) === "https://open-api.affiliate.shopee.com.br/graphql") {
      if (corpo.includes("generateShortLink")) {
        return Response.json({ data: { generateShortLink: { shortLink: "https://s.shopee.com.br/curto1" } } });
      }
      return Response.json(respostaShopee(corpo));
    }
    throw new Error(`fetch inesperado: ${url}`);
  };
}

function produtoAli(id, extra = {}) {
  return {
    product_id: id,
    product_title: `Pelúcia Pikachu Pokémon ${id}`,
    product_main_image_url: `https://ae01.alicdn.com/${id}.jpg`,
    product_detail_url: `https://www.aliexpress.com/item/${id}.html`,
    promotion_link: `https://s.click.aliexpress.com/e/_${id}`,
    target_sale_price: "49.90",
    target_original_price: "99.80",
    discount: "50%",
    lastest_volume: 320,
    evaluate_rate: "96.0%",
    ...extra,
  };
}

function respostaAliOk(produtos) {
  return {
    aliexpress_affiliate_product_query_response: {
      resp_result: { resp_code: 200, resp_msg: "ok", result: { products: { product: produtos } } },
    },
  };
}

beforeEach(() => mockFetch());

test("assinatura sha256 do AliExpress: HMAC das chaves em ordem, hex maiusculo", () => {
  const params = { method: "x", app_key: "k", timestamp: "1", keywords: "pokemon" };
  const esperado = crypto
    .createHmac("sha256", "s")
    .update("app_keykkeywordspokemonmethodxtimestamp1")
    .digest("hex")
    .toUpperCase();
  assert.equal(assinarAliExpress(params, "s"), esperado);
});

test("product.query manda os parametros do Brasil e le os produtos", async () => {
  respostaAli = () => respostaAliOk([produtoAli(1)]);
  const r = await buscarProdutosAliExpress("pokemon pelucia", { porPagina: 10 });
  assert.equal(r.ok, true);
  assert.equal(r.produtos.length, 1);
  const p = new URLSearchParams(chamadas[0].corpo);
  assert.equal(p.get("method"), "aliexpress.affiliate.product.query");
  assert.equal(p.get("keywords"), "pokemon pelucia");
  assert.equal(p.get("target_currency"), "BRL");
  assert.equal(p.get("target_language"), "PT");
  assert.equal(p.get("ship_to_country"), "BR");
  assert.equal(p.get("page_size"), "10");
  assert.equal(p.get("sort"), "LAST_VOLUME_DESC");
  assert.equal(p.get("sign_method"), "sha256");
  const semSign = Object.fromEntries([...p].filter(([k]) => k !== "sign"));
  assert.equal(p.get("sign"), assinarAliExpress(semSign, "segredo-falso"));
  assert.ok(!chamadas[0].corpo.includes("segredo-falso"), "a Secret nao vai na requisicao");

  respostaAli = () => ({ error_response: { code: 15, msg: "Invalid signature" } });
  const erro = await buscarProdutosAliExpress("pokemon");
  assert.deepEqual(erro, { ok: false, erro: "O AliExpress recusou a assinatura. Confira as credenciais em Afiliados." });

  respostaAli = () => ({ aliexpress_affiliate_product_query_response: { resp_result: { resp_code: 405 } } });
  assert.deepEqual(await buscarProdutosAliExpress("pokemon chaveiro"), { ok: true, produtos: [] });
});

test("productOfferV2 repete apenas o erro de sistema e assina cada corpo enviado", async (t) => {
  const logs = t.mock.method(console, "warn", () => {});
  const cred = { appId: "123456", secret: "segredo-shopee-falso" };
  respostaShopee = () => chamadas.length === 1
    ? { errors: [{ message: "mensagem externa com segredo-shopee-falso", extensions: { code: 10000 } }] }
    : { data: { productOfferV2: { nodes: [], pageInfo: { hasNextPage: false } } } };
  assert.deepEqual(
    await buscarProdutosShopee(" pokemon pelucia ", { pagina: 2, porPagina: 50 }, cred),
    { ok: true, produtos: [], temMais: false },
  );
  assert.equal(chamadas.length, 2);
  assert.equal(chamadas[0].corpo, chamadas[1].corpo);
  assert.equal(
    JSON.parse(chamadas[0].corpo).query,
    '{productOfferV2(keyword:"pokemon pelucia",sortType:2,page:2,limit:50){nodes{itemId productName priceMin priceDiscountRate sales ratingStar imageUrl productLink} pageInfo{hasNextPage}}}',
  );
  for (const { headers, corpo } of chamadas) {
    assert.equal(headers["Content-Type"], "application/json");
    const auth = /^SHA256 Credential=123456, Timestamp=(\d{10}), Signature=([0-9a-f]{64})$/.exec(headers.Authorization);
    assert.ok(auth);
    const [, timestamp, assinatura] = auth;
    assert.ok(Math.abs(Date.now() / 1000 - Number(timestamp)) < 10);
    assert.equal(assinatura, crypto.createHash("sha256").update(cred.appId + timestamp + corpo + cred.secret).digest("hex"));
    assert.ok(!corpo.includes(cred.secret));
  }
  assert.deepEqual(logs.mock.calls[0].arguments[1], {
    pagina: 2, porPagina: 50, ordem: 2, tentativa: 1, motivo: "graphql", status: 200, codigo: 10000,
  });
  assert.ok(!JSON.stringify(logs.mock.calls[0].arguments).includes(cred.secret));

  chamadas = [];
  respostaShopee = () => ({ errors: [{ extensions: { code: 10030 } }] });
  const limitada = await buscarProdutosShopee('Pokémon "chaveiro"', {}, cred);
  assert.equal(limitada.erro, "A Shopee atingiu o limite de consultas.");
  assert.equal(chamadas.length, 1);
  assert.ok(JSON.parse(chamadas[0].corpo).query.includes('keyword:"Pokémon \\"chaveiro\\""'));
  assert.equal((await buscarProdutosShopee("pokemon chaveiro", { pagina: 1.5 }, cred)).ok, false);
  assert.equal(chamadas.length, 1);
});

test("credenciais do AliExpress: painel primeiro, ambiente de reserva, Secret nunca sai", () => {
  assert.deepEqual(statusAliExpressApi(), { configurado: true, app_key: "chave-falsa", origem: "ambiente" });
  salvarCredenciaisAliExpress("chave-painel", "segredo-painel");
  const st = statusAliExpressApi();
  assert.deepEqual(st, { configurado: true, app_key: "chave-painel", origem: "painel" });
  assert.ok(!JSON.stringify(st).includes("segredo"));
  salvarCredenciaisAliExpress("");
  assert.equal(statusAliExpressApi().origem, "ambiente");
});

test("promotion_link do AliExpress so vale com a API ligada e o produto aberto", () => {
  const link = "https://s.click.aliexpress.com/e/_abc";
  const marca = { amazon_tag: "", shopee_id: "", mercadolivre_tag: "", aliexpress_id: "" };
  const produto = "https://www.aliexpress.com/item/123.html";
  assert.equal(linkDeLojaOficial(link), true);
  assert.equal(linkComTagDoUsuario(link, marca, { shopeeApiAtiva: false, aliexpressApiAtiva: true, urlOriginal: produto }), true);
  assert.equal(linkComTagDoUsuario(link, marca, { shopeeApiAtiva: false, aliexpressApiAtiva: false, urlOriginal: produto }), false);
  // Link /e/ de terceiro que nao abriu ate o produto
  assert.equal(linkComTagDoUsuario(link, marca, { shopeeApiAtiva: false, aliexpressApiAtiva: true, urlOriginal: link }), false);
});

test("itens das APIs viram oferta comum (preco, desconto, vendas, nota)", () => {
  const ali = busca.itemDoAliExpress(produtoAli(7));
  assert.equal(ali.preco, 49.9);
  assert.equal(ali.precoAntigo, 99.8);
  assert.equal(ali.desconto, 50);
  assert.equal(ali.vendas, 320);
  assert.equal(ali.avaliacao, 4.8);
  assert.equal(ali.urlAfiliado, "https://s.click.aliexpress.com/e/_7");

  const sh = busca.itemDaShopee({
    itemId: 99, productName: "Funko Pop Pikachu", priceMin: "80.00", priceDiscountRate: 20, sales: 12, ratingStar: "4.9",
    imageUrl: "https://cf.shopee.com.br/x", productLink: "https://shopee.com.br/product/1/99",
  });
  assert.equal(sh.preco, 80);
  assert.equal(sh.precoAntigo, 100);
  assert.equal(sh.desconto, 20);
  assert.equal(sh.urlAfiliado, "", "Shopee troca o link pelo fluxo de sempre");
  assert.deepEqual(busca.lerTermosBusca("Pokemon Pelucia\npokemon pelucia, pikachu\n\n"), ["pokemon pelucia", "pikachu"]);
});

test("busca do grupo: entra na fila e registra erro por loja com a próxima tentativa", async (t) => {
  salvarCredenciaisShopee("app-falso", "segredo-shopee-falso");
  adicionarGrupo("grama@g.us", "Grama Alta • Ofertas Pokémon", "principal");
  atualizarGrupo("grama@g.us", { palavras_incluir: ["pokemon", "pikachu"], palavras_excluir: ["capinha"] });

  const salvo = busca.salvarBuscaDoGrupo("grama@g.us", {
    termos: ["pokemon pelucia", "pokemon chaveiro"],
    desconto_min: 30,
    vendas_min: 10,
  });
  assert.ok(salvo.fonte_id);
  assert.equal(db.prepare("SELECT tipo FROM fontes WHERE id = ?").get(salvo.fonte_id).tipo, "busca");
  assert.equal(busca.salvarBuscaDoGrupo("nao-existe", { termos: ["x"] }), null);

  respostaAli = () =>
    respostaAliOk([
      produtoAli(101),
      produtoAli(102, { discount: "10%", target_original_price: "55.00" }), // desconto baixo
      produtoAli(103, { lastest_volume: 2 }), // poucas vendas
      produtoAli(104, { product_title: "Capinha Pokémon para celular" }), // excluida pelo grupo
    ]);
  respostaShopee = (corpo) => {
    assert.match(corpo, /productOfferV2\(keyword:\\"pokemon pelucia\\",sortType:2,page:1,limit:20\)/);
    return {
      data: {
        productOfferV2: {
          nodes: [{
            itemId: 555, productName: "Pelúcia Pokémon Bulbasaur 30cm", priceMin: "60.00", priceDiscountRate: 40,
            sales: 50, ratingStar: "4.7", imageUrl: "https://cf.shopee.com.br/b", productLink: "https://shopee.com.br/product/9/555",
          }],
          pageInfo: { hasNextPage: true },
        },
      },
    };
  };

  assert.deepEqual(busca.proximoTermoVencido(), { jid: "grama@g.us", termo: "pokemon pelucia" });
  const r1 = await busca.tickBuscaPorTermos();
  assert.equal(r1.erro, undefined);
  assert.equal(r1.novas, 3);
  assert.equal(r1.filtradas, 2);

  const ofertas = db.prepare("SELECT * FROM ofertas WHERE fonte_id = ? ORDER BY hash_dedup").all(salvo.fonte_id);
  assert.deepEqual(ofertas.map((o) => o.hash_dedup), ["aliexpress:101", "aliexpress:104", "shopee:555"]);
  const shopee = ofertas.find((o) => o.loja === "shopee");
  assert.equal(shopee.url_afiliado, "https://s.shopee.com.br/curto1");
  assert.equal(shopee.status, "nova");
  assert.equal(ofertas.find((o) => o.hash_dedup === "aliexpress:101").url_afiliado, "https://s.click.aliexpress.com/e/_101");

  // Nada foi enviado: so entrou na esteira do grupo (com o filtro de exclusao dele)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM envios").get().n, 0);
  const esteira = esteiraDoGrupo("grama@g.us");
  const naFila = esteira.fila.map((i) => i.oferta_id).sort();
  assert.deepEqual(naFila, ofertas.filter((o) => o.hash_dedup !== "aliexpress:104").map((o) => o.id).sort());
  assert.ok(esteira.descartadas.some((i) => i.motivo === "Palavra excluída pelo grupo"));

  // Shopee com mais paginas, mas o limite e 1 pagina: so uma consulta de busca
  assert.equal(chamadas.filter((c) => c.corpo.includes("productOfferV2")).length, 1);

  // Proximo termo; o primeiro so volta daqui a 2-3 h
  const estado = busca.lerBuscaDoGrupo("grama@g.us").estado.find((e) => e.termo === "pokemon pelucia");
  const espera = Date.parse(estado.proxima_busca) - Date.parse(estado.ultima_busca);
  assert.ok(espera >= 2 * 3_600_000 && espera <= 3 * 3_600_000, `espera de ${espera} ms`);
  assert.deepEqual(busca.proximoTermoVencido(), { jid: "grama@g.us", termo: "pokemon chaveiro" });

  // Mesmos produtos de novo: tudo repetido; e o erro da Shopee fica registrado no termo
  const logs = t.mock.method(console, "warn", () => {});
  respostaShopee = () => ({ errors: [{ message: "[10000] System Error segredo-shopee-falso" }] });
  chamadas = [];
  const r2 = await busca.tickBuscaPorTermos();
  assert.equal(r2.novas, 0);
  assert.equal(r2.duplicadas, 2);
  assert.equal(r2.erro, "Shopee: A Shopee teve um erro interno ao processar a consulta.");
  const consultasShopee = chamadas.filter((c) => c.corpo.includes("productOfferV2"));
  assert.equal(consultasShopee.length, 2);
  assert.match(JSON.parse(consultasShopee[1].corpo).query, /keyword:"pokemon chaveiro"/);
  const est2 = busca.lerBuscaDoGrupo("grama@g.us").estado.find((e) => e.termo === "pokemon chaveiro");
  assert.equal(est2.erro, r2.erro);
  assert.deepEqual(est2.erros_lojas, { shopee: "A Shopee teve um erro interno ao processar a consulta." });
  assert.ok(Date.parse(est2.proxima_busca) > Date.parse(est2.ultima_busca));
  assert.ok(!JSON.stringify(est2).includes("segredo-shopee-falso"));
  assert.ok(logs.mock.calls.every(({ arguments: args }) => !JSON.stringify(args).includes("segredo-shopee-falso")));

  // Tudo em dia: nao chama API nenhuma
  chamadas = [];
  assert.equal(await busca.tickBuscaPorTermos(), null);
  assert.equal(chamadas.length, 0);

  db.prepare("UPDATE buscas_termos_estado SET erro = ? WHERE jid = ? AND termo = ?")
    .run("AliExpress: segredo-antigo | Shopee: [10000] System Error", "grama@g.us", "pokemon chaveiro");
  const legado = busca.lerBuscaDoGrupo("grama@g.us").estado.find((e) => e.termo === "pokemon chaveiro");
  assert.deepEqual(legado.erros_lojas, {
    aliexpress: "A última consulta ao catálogo falhou.",
    shopee: "A última consulta ao catálogo falhou.",
  });
  assert.ok(!JSON.stringify(legado).includes("segredo-antigo"));
});

test("Shopee usa hasNextPage, preserva as ofertas da primeira página e limpa falhas após sucesso", async (t) => {
  t.mock.method(console, "warn", () => {});
  const jid = "grama@g.us";
  const termo = "pokemon pelucia";
  busca.salvarBuscaDoGrupo(jid, { lojas: ["shopee"], paginas: 3, por_pagina: 5 });
  const produto = {
    itemId: 556, productName: "Pelúcia Pokémon", priceMin: "60", priceDiscountRate: 40,
    sales: 50, imageUrl: "https://cf.shopee.com.br/a", productLink: "https://shopee.com.br/product/9/556",
  };
  respostaShopee = (corpo) => JSON.parse(corpo).query.includes("page:1")
    ? { data: { productOfferV2: { nodes: [produto], pageInfo: { hasNextPage: true } } } }
    : { errors: [{ extensions: { code: 10020 } }] };
  const primeira = await busca.buscarTermo(jid, termo);
  assert.equal(primeira.novas, 1);
  assert.equal(primeira.erro, "Shopee: A Shopee recusou as credenciais. Confira a configuração em Afiliados.");
  assert.deepEqual(chamadas.filter((chamada) => chamada.corpo.includes("productOfferV2"))
    .map(({ corpo }) => JSON.parse(corpo).query.match(/page:(\d),limit:5/)?.[1]), ["1", "2"]);
  chamadas = [];
  respostaShopee = () => ({ data: { productOfferV2: { nodes: [], pageInfo: { hasNextPage: false } } } });
  await busca.buscarTermo(jid, termo);
  assert.equal(chamadas.length, 1);
  assert.deepEqual(busca.lerBuscaDoGrupo(jid).estado.find((e) => e.termo === termo).erros_lojas, {});
});

test("busca desligada ou Piloto desligado nao chama as APIs", async () => {
  busca.salvarBuscaDoGrupo("grama@g.us", { termos: ["pokemon tcg booster"], ativa: false });
  assert.equal(busca.proximoTermoVencido(), null);
  busca.salvarBuscaDoGrupo("grama@g.us", { ativa: true });
  assert.deepEqual(busca.proximoTermoVencido(), { jid: "grama@g.us", termo: "pokemon tcg booster" });
  const { salvarConfigAutomacao } = await import("../src/lib/db-v4.ts");
  salvarConfigAutomacao({ ativo: false });
  assert.equal(await busca.tickBuscaPorTermos(), null);
  assert.equal(chamadas.length, 0);
});

test("busca manual e relógio compartilham a execução e o intervalo dos termos", async () => {
  const jid = "manual@g.us";
  adicionarGrupo(jid, "Busca manual", "principal");
  busca.salvarBuscaDoGrupo(jid, { lojas: ["aliexpress"], termos: ["carregador", "cabo"] });
  const { salvarConfigAutomacao } = await import("../src/lib/db-v4.ts");
  salvarConfigAutomacao({ ativo: true });
  respostaAli = () => respostaAliOk([]);
  const fetchMock = globalThis.fetch;
  let liberar;
  const respostaPendente = new Promise((resolve) => { liberar = resolve; });
  globalThis.fetch = async (...args) => {
    await respostaPendente;
    return fetchMock(...args);
  };
  const rodada = busca.buscarAgora(jid);
  try {
    assert.deepEqual(busca.disponibilidadeBusca(jid), { estado: "buscando" });
    assert.deepEqual(await busca.buscarAgora(jid), { disponibilidade: { estado: "buscando" } });
    assert.equal(await busca.tickBuscaPorTermos(), null);
  } finally {
    liberar();
  }
  assert.deepEqual(await rodada, { novas: 0, consultados: 2, falhas: 0 });
  assert.equal(chamadas.length, 2);
  assert.ok(busca.lerBuscaDoGrupo(jid).estado.every((termo) => termo.lojas_ok.includes("aliexpress")));
  const espera = busca.disponibilidadeBusca(jid);
  assert.equal(espera.estado, "espera");
  assert.ok(espera.ate > Date.now());
  assert.deepEqual(await busca.buscarAgora(jid), { disponibilidade: espera });
  assert.equal(chamadas.length, 2);
});

test("limite informado pela Shopee bloqueia outros grupos que usam a mesma loja", async (t) => {
  t.mock.method(console, "warn", () => {});
  const jid = "cota@g.us";
  adicionarGrupo(jid, "Cota de busca", "principal");
  busca.salvarBuscaDoGrupo(jid, { lojas: ["shopee"], termos: ["boneco", "figura"] });
  const outro = "outra-busca@g.us";
  adicionarGrupo(outro, "Outra busca", "principal");
  busca.salvarBuscaDoGrupo(outro, { lojas: ["shopee"], termos: ["livro"] });
  const fetchMock = globalThis.fetch;
  globalThis.fetch = (url, init) => String(url).includes("shopee.com.br")
    ? Promise.resolve(new Response(JSON.stringify({ errors: [{ extensions: { code: 10030 } }] }), {
      headers: { "Retry-After": "300" },
    }))
    : fetchMock(url, init);
  assert.deepEqual(await busca.buscarAgora(jid), { novas: 0, consultados: 1, falhas: 1 });
  const espera = busca.disponibilidadeBusca(outro);
  assert.equal(espera.estado, "espera");
  assert.ok(espera.ate - Date.now() > 295_000 && espera.ate - Date.now() <= 300_000);
  assert.deepEqual(await busca.buscarAgora(outro), { disponibilidade: espera });

  busca.salvarBuscaDoGrupo(outro, { lojas: ["shopee", "aliexpress"] });
  assert.deepEqual(busca.disponibilidadeBusca(outro), { estado: "pronta" });
  respostaAli = () => respostaAliOk([]);
  assert.deepEqual(await busca.buscarAgora(outro), { novas: 0, consultados: 1, falhas: 0 });
  assert.deepEqual(busca.lerBuscaDoGrupo(outro).estado[0].lojas_ok, ["aliexpress"]);
});
