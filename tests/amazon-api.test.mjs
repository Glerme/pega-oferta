import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "amazon-api-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

const { getDbV3 } = await import("../src/lib/db-v3.ts");
const { encurtarSeLigado, salvarLinkProprio } = await import("../src/lib/link-proprio.ts");
const { registrarObservacaoPreco, resumoHistoricoPreco } = await import("../src/lib/busca-termos-motor.ts");
const amazon = await import("../src/lib/amazon-api.ts");

beforeEach(() => {
  delete process.env.AMAZON_CREATORS_CREDENTIAL_ID;
  delete process.env.AMAZON_CREATORS_CREDENTIAL_SECRET;
  delete process.env.AMAZON_CREATORS_VERSION;
  amazon.salvarCredenciaisAmazon("");
  amazon.limparCacheTokenAmazon();
});

test("disponibilidade e credenciais da Amazon Creators API nunca expoem Secret", () => {
  const semNada = amazon.disponibilidadeAmazon("");
  assert.equal(semNada.disponivel, false);
  assert.match(semNada.requisito, /Creators API/i);
  assert.match(semNada.requisito, /10 vendas qualificadas/i);

  process.env.AMAZON_CREATORS_CREDENTIAL_ID = "env-cred-id";
  process.env.AMAZON_CREATORS_CREDENTIAL_SECRET = "env-secret-super-sigilo";
  assert.equal(amazon.disponibilidadeAmazon("suatag-20").disponivel, false, "placeholder nao conta como tag valida");
  assert.equal(amazon.disponibilidadeAmazon("meucanal-20").disponivel, true);
  assert.deepEqual(amazon.statusAmazonApi(), {
    configurado: true,
    credential_id: "env-cred-id",
    version: "3.1",
    origem: "ambiente",
  });

  amazon.salvarCredenciaisAmazon("painel-cred-id", "painel-secret-sigilo", "3.1");
  const st = amazon.statusAmazonApi();
  assert.equal(st.origem, "painel");
  assert.equal(st.credential_id, "painel-cred-id");
  assert.ok(!JSON.stringify(st).includes("sigilo"), "Secret nunca sai no status");
});

test("link direto da Amazon preserva dominio oficial e ignora encurtador proprio", () => {
  const direto = amazon.linkDiretoAmazon("b0bbwh1r8h", "meucanal-20");
  assert.equal(direto, "https://www.amazon.com.br/dp/B0BBWH1R8H?tag=meucanal-20");
  assert.equal(amazon.linkDiretoAmazon("invalido", "meucanal-20"), "");
  assert.equal(amazon.linkDiretoAmazon("B0BBWH1R8H", "suatag-20"), "");

  salvarLinkProprio({ modo: "vps", url: "https://oferta.exemplo.com.br", lojas: ["shopee", "aliexpress", "mercadolivre"] });
  assert.equal(encurtarSeLigado("ofr_1", "grupo@g.us", direto), direto, "Amazon nunca passa por link proprio");
});

test("buscarProdutosAmazon usa OAuth LwA, Creators API searchItems, cache de token e mapeia offersV2", async (t) => {
  amazon.salvarCredenciaisAmazon("cred-id-1", "cred-secret-sigilo-1");
  const chamadas = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    chamadas.push({ url: String(url), headers: init.headers, body: String(init.body || "") });
    if (String(url) === "https://api.amazon.com/auth/o2/token") {
      return Response.json({ access_token: "Atc|token-mock-1", token_type: "bearer", expires_in: 3600 });
    }
    if (String(url) === "https://creatorsapi.amazon/catalog/v1/searchItems") {
      return Response.json({
        itemsResult: {
          totalResultCount: 15,
          items: [
            {
              asin: "B0CHX2F5QT",
              detailPageURL: "https://www.amazon.com.br/dp/B0CHX2F5QT?tag=meucanal-20",
              itemInfo: { title: { displayValue: "Pelúcia Pikachu Pokémon 30cm" } },
              images: { primary: { large: { url: "https://m.media-amazon.com/images/I/pikachu.jpg" } } },
              offersV2: {
                listings: [
                  { isBuyBoxWinner: false, price: { money: { amount: 99.9 } } },
                  {
                    isBuyBoxWinner: true,
                    price: {
                      money: { amount: 54.9, currency: "BRL" },
                      savingBasis: { money: { amount: 89.9, currency: "BRL" } },
                      savings: { percentage: 39 },
                    },
                  },
                ],
              },
              customerReviews: { starRating: { value: 4.8 }, count: 210 },
            },
            {
              asin: "B0SEMVAL00",
              itemInfo: { title: { displayValue: "Item sem preço informado" } },
              images: { primary: { medium: { url: "https://m.media-amazon.com/images/I/sempreco.jpg" } } },
              offersV2: { listings: [] },
            },
          ],
        },
      });
    }
    throw new Error(`URL inesperada: ${url}`);
  });

  const r1 = await amazon.buscarProdutosAmazon("pokemon pelucia", {
    pagina: 1,
    porPagina: 30, // deve limitar ao maximo oficial de 10
    partnerTag: "meucanal-20",
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.temMais, true);
  assert.equal(r1.produtos.length, 2);

  assert.equal(chamadas.length, 2);
  const authBody = new URLSearchParams(chamadas[0].body);
  assert.equal(authBody.get("grant_type"), "client_credentials");
  assert.equal(authBody.get("client_id"), "cred-id-1");
  assert.equal(authBody.get("scope"), "creatorsapi::default");

  const searchReq = JSON.parse(chamadas[1].body);
  assert.equal(chamadas[1].headers.Authorization, "Bearer Atc|token-mock-1");
  assert.equal(chamadas[1].headers["x-marketplace"], "www.amazon.com.br");
  assert.equal(searchReq.keywords, "pokemon pelucia");
  assert.equal(searchReq.partnerTag, "meucanal-20");
  assert.equal(searchReq.marketplace, "www.amazon.com.br");
  assert.equal(searchReq.itemCount, 10, "Creators API limita itemCount a 10");
  assert.equal(searchReq.itemPage, 1);

  assert.equal(r1.produtos[0].asin, "B0CHX2F5QT");
  assert.equal(r1.produtos[0].preco, 54.9);
  assert.equal(r1.produtos[0].precoAntigo, 89.9);
  assert.equal(r1.produtos[0].desconto, 39);
  assert.equal(r1.produtos[0].urlProduto, "https://www.amazon.com.br/dp/B0CHX2F5QT");
  assert.equal(r1.produtos[0].urlAfiliado, "https://www.amazon.com.br/dp/B0CHX2F5QT?tag=meucanal-20");
  assert.equal(r1.produtos[0].avaliacao, 4.8);
  assert.equal(r1.produtos[1].preco, 0, "preco ausente chega como 0 para ser tratado como desconhecido");

  // Segunda chamada reutiliza token em cache
  const r2 = await amazon.buscarProdutosAmazon("pikachu", { pagina: 2, porPagina: 5, partnerTag: "meucanal-20" });
  assert.equal(r2.ok, true);
  assert.equal(chamadas.filter((c) => c.url.includes("/oauth") || c.url.includes("/o2/token")).length, 1);
});

test("buscarProdutosAmazon isola erros de credencial, elegibilidade 403, cota 429 e nao grava historico", async (t) => {
  const avisos = [];
  t.mock.method(console, "warn", (...args) => avisos.push(args));

  // Sem credenciais nao chama rede
  const semCred = await amazon.buscarProdutosAmazon("pokemon", { partnerTag: "meucanal-20" });
  assert.equal(semCred.ok, false);
  assert.equal(semCred.motivo, "credenciais");

  amazon.salvarCredenciaisAmazon("cred-id-2", "cred-secret-ultra-secreto");

  // 403 elegibilidade (<10 vendas qualificadas / acesso negado)
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("/o2/token")) {
      return Response.json({ access_token: "Atc|tok-2", expires_in: 3600 });
    }
    return new Response(JSON.stringify({ errors: [{ code: "AccessDeniedException", message: "segredo-bruto" }] }), { status: 403 });
  });
  const negado = await amazon.buscarProdutosAmazon("pokemon", { partnerTag: "meucanal-20" });
  assert.equal(negado.ok, false);
  assert.equal(negado.motivo, "permissao");
  assert.equal(negado.status, 403);
  assert.match(negado.erro, /10 vendas qualificadas/i);
  assert.ok(!negado.erro.includes("segredo-bruto"));
  assert.ok(!JSON.stringify(avisos).includes("cred-secret-ultra-secreto"));

  // 429 cota
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("/o2/token")) {
      return Response.json({ access_token: "Atc|tok-3", expires_in: 3600 });
    }
    return new Response(JSON.stringify({ errors: [{ code: "TooManyRequests" }] }), { status: 429 });
  });
  const cota = await amazon.buscarProdutosAmazon("pokemon", { partnerTag: "meucanal-20" });
  assert.equal(cota.ok, false);
  assert.equal(cota.motivo, "cota");
  assert.equal(cota.status, 429);

  // Politica de historico: Amazon nao grava em historico_precos
  assert.equal(amazon.POLITICA_AMAZON.permiteHistoricoPreco, false);
  assert.equal(registrarObservacaoPreco("amazon", "amazon:B0CHX2F5QT", 54.9), false);
  const totalAmazon = getDbV3()
    .prepare("SELECT COUNT(*) AS n FROM historico_precos WHERE hash_dedup = 'amazon:B0CHX2F5QT'")
    .get().n;
  assert.equal(totalAmazon, 0);
  const resumo = resumoHistoricoPreco([{ preco: 70, criado_em: "2026-12-01T00:00:00.000Z" }, { preco: 65, criado_em: "2026-12-05T00:00:00.000Z" }], 54.9, "amazon");
  assert.equal(resumo.status, "restrito_api");
});
