import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

process.env.PEGA_DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "feed-buffer-"));
await registrar();
const { getDb, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { lerEnvioFeed } = await import("../src/lib/buffer.ts");
const { conferirLegenda, mandarFeed } = await import("../src/lib/feed.ts");
const { legendaPost, hashtagsFeed, lerHashtags } = await import("../src/lib/legenda-feed.ts");
const { numeroAchado } = await import("../src/lib/arte-story.tsx");

const db = getDb();
db.prepare("INSERT INTO configuracoes (chave, valor) VALUES ('buffer_contas', ?)").run(
  JSON.stringify([{ id: "conta_1", nome: "C", chave: "x".repeat(30), org: "org1", criado_em: "" }])
);

// Buffer de mentira: ig1 e comercial, ig2 e pessoal (so lembrete)
let posts = [];
let uploads = 0;
let recusar = false;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith("https://uploads.buffer.com")) return Response.json({ id: `img${++uploads}` });
  if (!String(url).startsWith("https://api.buffer.com")) return new Response("x", { headers: { "content-type": "text/plain" } });
  const { query, variables } = JSON.parse(init.body);
  if (query.includes("channels")) {
    return Response.json({
      data: {
        channels: [
          { id: "ig1", name: "loja", service: "instagram", type: "business", isLocked: false, isDisconnected: false },
          { id: "ig2", name: "pessoal", service: "instagram", type: "profile", isLocked: false, isDisconnected: false },
        ],
      },
    });
  }
  posts.push(variables.input);
  return Response.json({ data: { createPost: recusar ? { message: "recusado" } : { post: { id: "p1", status: "scheduled" } } } });
};

db.prepare("INSERT INTO marcas (id, nome, slug, template_mensagem, criado_em) VALUES ('m1', 'M', 'm', '', ?)").run(new Date().toISOString());
let n = 0;
function novaOferta(extra = {}) {
  const o = { titulo: "Fone Bluetooth JBL com cancelamento", preco: 99.9, imagem_url: "https://exemplo.invalid/foto.jpg", cupom: "", desconto_pct: 0, ...extra };
  const id = `of${++n}`;
  db.prepare(
    "INSERT INTO ofertas (id, marca_id, titulo, loja, url_original, url_afiliado, preco, desconto_pct, cupom, imagem_url, hash_dedup, criado_em) VALUES (?, 'm1', ?, 'amazon', '', 'https://amzn.to/x', ?, ?, ?, ?, ?, ?)"
  ).run(id, o.titulo, o.preco, o.desconto_pct, o.cupom, o.imagem_url, id, new Date().toISOString());
  return id;
}
const LEGENDA = "🔥 Fone\n👉 Link na bio · Grupo grátis na bio\n\n#publi #achados";
const mandar = (ids, extra = {}) => mandarFeed({ ids, canal_id: "ig1", tema: "", categoria: "", legenda: LEGENDA, envio: { modo: "fila" }, ...extra });

test("legenda do post: modelo do PO, #publi primeiro, nicho e lista fixa sem repetir, sem link", () => {
  const l = legendaPost({ titulo: "🔥 *Fone Bluetooth JBL*", preco: 99.9, desconto_pct: 40, cupom: "PEGA10" }, "#Promo, achados #minha-loja");
  assert.equal(
    l,
    "🔥 Fone Bluetooth JBL\n💰 R$ 99,90 (−40%) · 🏷️ cupom PEGA10\n👉 Link na bio · Grupo grátis na bio\n\n#publi #achados #ofertas #promocao #tecnologia #eletronicos #promo #minhaloja"
  );
  assert.equal(conferirLegenda(l), "");
  assert.equal(legendaPost({ titulo: "Coisa", preco: 10, desconto_pct: null, cupom: "" }, "").split("\n")[1], "💰 R$ 10,00");
  assert.deepEqual(lerHashtags("#a #a b,c"), ["#a", "#b", "#c"]);
  // Nicho: no maximo 5 depois do #publi
  assert.equal(hashtagsFeed(["fone", "airfryer", "ração pet!"], "").split(" ").length, 6);
});

test("legenda editada: pede #publi como primeira hashtag e recusa link", () => {
  assert.match(conferirLegenda("Oferta #achados #publi"), /#publi/);
  assert.match(conferirLegenda("Oferta sem hashtag"), /#publi/);
  assert.match(conferirLegenda("#publi compre em https://amzn.to/x"), /link/);
  assert.match(conferirLegenda("#publi www.loja.com"), /link/);
  assert.match(conferirLegenda("#publi compre em amzn.to/abc"), /link/);
  assert.match(conferirLegenda("#publi bit.ly/x"), /link/);
  assert.match(conferirLegenda("#publi mercadolivre.com.br/p/MLB123"), /link/);
  // Preco, versao e fracao nao sao link
  assert.equal(conferirLegenda("#publi R$ 32,00 · v2.0 · 1/2 kg · 4.5/5 estrelas"), "");
  assert.match(conferirLegenda("   "), /legenda/);
  assert.equal(conferirLegenda("Oferta #Publi #achados"), "");
});

test("envio: fila e o padrao, agendar pede data futura", () => {
  const agora = Date.parse("2026-12-11T12:00:00Z");
  assert.deepEqual(lerEnvioFeed(undefined), { modo: "fila" });
  assert.deepEqual(lerEnvioFeed({ modo: "agora" }), { modo: "agora" });
  assert.ok("erro" in lerEnvioFeed({ modo: "outro" }));
  assert.ok("erro" in lerEnvioFeed({ modo: "agendar", quando: "lixo" }, agora));
  assert.ok("erro" in lerEnvioFeed({ modo: "agendar", quando: "2026-12-11T12:00:30Z" }, agora));
  assert.deepEqual(lerEnvioFeed({ modo: "agendar", quando: "2026-12-12T15:00:00-03:00" }, agora), { modo: "agendar", quando: "2026-12-12T18:00:00.000Z" });
});

test("post de 1 produto vai pra fila como post do feed, com a legenda e a arte em JPEG", async () => {
  posts = [];
  const id = novaOferta();
  const r = await mandar([id]);
  assert.equal(r.ok, true, r.detalhe);
  assert.match(r.detalhe, /fila/);
  const p = posts[0];
  assert.equal(p.mode, "addToQueue");
  assert.equal(p.schedulingType, "automatic");
  assert.equal(p.text, LEGENDA);
  assert.equal(p.assets.length, 1);
  assert.deepEqual(p.metadata, { instagram: { type: "post", shouldShareToFeed: true } });
  assert.equal(db.prepare("SELECT status, mensagem FROM envios WHERE oferta_id = ?").get(id).status, "enviado");
});

test("agendar e enviar agora; canal pessoal sai como lembrete", async () => {
  posts = [];
  const quando = new Date(Date.now() + 86_400_000).toISOString();
  assert.equal((await mandar([novaOferta()], { envio: { modo: "agendar", quando } })).ok, true);
  assert.equal(posts[0].mode, "customScheduled");
  assert.equal(posts[0].dueAt, quando);
  assert.equal((await mandar([novaOferta()], { envio: { modo: "agora" } })).ok, true);
  assert.equal(posts[1].mode, "shareNow");
  const r = await mandar([novaOferta()], { canal_id: "ig2" });
  assert.match(r.detalhe, /Lembrete/);
  assert.equal(posts[2].schedulingType, "notification");
  assert.equal(posts[2].mode, "addToQueue");
  await mandar([novaOferta()], { canal_id: "ig2", envio: { modo: "agora" } });
  assert.equal(posts[3].mode, "customScheduled");
});

test("o ACHADO 0N so e gasto quando o Buffer aceita", async () => {
  const id = novaOferta();
  const antes = numeroAchado(id, false);
  recusar = true;
  const r = await mandar([id]);
  recusar = false;
  assert.equal(r.ok, false);
  assert.equal(numeroAchado(novaOferta(), false), antes);
  assert.equal((await mandar([id])).ok, true);
  assert.equal(numeroAchado(novaOferta(), false), antes + 1);
});

test("modo teste nao chama o Buffer e registra simulado; sem imagem ou preco nao entra", async () => {
  posts = [];
  salvarConfigOperacao({ modo_teste: true });
  const id = novaOferta();
  const r = await mandar([id]);
  salvarConfigOperacao({ modo_teste: false });
  assert.deepEqual([r.ok, r.simulado], [true, true]);
  assert.match(r.detalhe, /simulado/);
  assert.equal(posts.length, 0);
  assert.equal(db.prepare("SELECT status FROM envios WHERE oferta_id = ?").get(id).status, "simulado");
  assert.match((await mandar([novaOferta({ imagem_url: "" })])).detalhe, /sem imagem ou sem preço/);
  assert.match((await mandar([novaOferta({ preco: 0 })])).detalhe, /sem imagem ou sem preço/);
  assert.match((await mandar([id], { legenda: "#publi https://amzn.to/x" })).detalhe, /link/);
  assert.equal(posts.length, 0);
});

test("dois cliques seguidos nao viram dois posts", async () => {
  posts = [];
  const id = novaOferta();
  assert.equal((await mandar([id])).ok, true);
  assert.equal((await mandar([id])).ok, false);
  assert.equal(posts.length, 1);
});

test("arte do post de feed sai 1080x1350 com cupom e preco antigo", async () => {
  const sharp = (await import("sharp")).default;
  const { gerarArteAchado } = await import("../src/lib/arte-achado.tsx");
  const { MODELO_PADRAO } = await import("../src/lib/arte-story.tsx");
  const { TEMAS_INICIAIS } = await import("../src/lib/arte-temas.ts");
  const oferta = { titulo: "Fone", loja: "mercadolivre", preco: 99.9, preco_antigo: 199.9, desconto_pct: 50, cupom: "PEGA10", imagem_url: "" };
  const png = await gerarArteAchado({ ofertas: [oferta], formato: "feed", modelo: { ...MODELO_PADRAO, arroba: "@loja" }, tema: TEMAS_INICIAIS.temas[0], categoria: "", numero: 1 });
  const m = await sharp(png).metadata();
  assert.deepEqual([m.format, m.width, m.height], ["png", 1080, 1350]);
});
