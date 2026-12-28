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
let filaDueAt = null;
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
  // dueAt como o Buffer: o agendado, ou o horario da fila (filaDueAt)
  const dueAt = variables.input.dueAt || (variables.input.mode === "addToQueue" ? filaDueAt : null);
  return Response.json({ data: { createPost: recusar ? { message: "recusado" } : { post: { id: "p1", status: "scheduled", dueAt } } } });
};

db.prepare("INSERT INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em) VALUES ('m1', 'M', 'm', 'conta-20', '', ?)").run(new Date().toISOString());
let n = 0;
function novaOferta(extra = {}) {
  const o = { titulo: "Fone Bluetooth JBL com cancelamento", preco: 99.9, imagem_url: "https://exemplo.invalid/foto.jpg", cupom: "", desconto_pct: 0, ...extra };
  const id = `of${++n}`;
  db.prepare(
    "INSERT INTO ofertas (id, marca_id, titulo, loja, url_original, url_afiliado, preco, desconto_pct, cupom, imagem_url, hash_dedup, criado_em) VALUES (?, 'm1', ?, 'amazon', '', 'https://www.amazon.com.br/dp/B0FEED0001?tag=conta-20', ?, ?, ?, ?, ?, ?)"
  ).run(id, o.titulo, o.preco, o.desconto_pct, o.cupom, o.imagem_url, id, new Date().toISOString());
  return id;
}
const LEGENDA = "🔥 Fone\n👉 Link na bio · Grupo grátis na bio\n\n#publi #achados";
const mandar = (ids, extra = {}) => mandarFeed({ ids, canal_id: "ig1", tema: "", categoria: "", legenda: LEGENDA, envio: { modo: "fila" }, ...extra });

test("legenda do post: modelo do PO, #publi primeiro, nicho e lista fixa sem repetir, sem link", () => {
  const l = legendaPost({ titulo: "🔥 *Fone Bluetooth JBL*", preco: 99.9, desconto_pct: 40, cupom: "PEGA10" }, "#Promo, achados #minha-loja");
  assert.equal(
    l,
    "#publi\n🔥 Fone Bluetooth JBL\n💰 R$ 99,90 (−40%) · 🏷️ cupom PEGA10\n👉 Link na bio · Grupo grátis na bio\n\n#achados #ofertas #promocao #tecnologia #eletronicos #promo #minhaloja"
  );
  assert.equal(conferirLegenda(l), "");
  assert.equal(legendaPost({ titulo: "Coisa", preco: 10, desconto_pct: null, cupom: "" }, "").split("\n")[2], "💰 R$ 10,00");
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

const { legendaCarrossel } = await import("../src/lib/legenda-feed.ts");
const { limiteCarrossel, slidesDoFeed, rascunhoDoDia, aprovarRascunho, dispensarRascunho } = await import("../src/lib/feed.ts");

test("legenda do carrossel: titulo, uma linha por oferta com cupom so se houver, CTA de arrastar e hashtags", () => {
  const l = legendaCarrossel(
    "ACHADOS DO DIA",
    [
      { titulo: "Fone Bluetooth", preco: 99.9, desconto_pct: 10, cupom: "PEGA10" },
      { titulo: "Airfryer 4L", preco: 299, desconto_pct: 0, cupom: "" },
    ],
    ""
  );
  assert.equal(
    l,
    "#publi\n\nACHADOS DO DIA\n\n1. Fone Bluetooth · R$ 99,90 · cupom PEGA10\n2. Airfryer 4L · R$ 299,00\n\n👉 Arrasta pro lado · links de todos na bio\n\n#achados #ofertas #promocao #tecnologia #eletronicos"
  );
  assert.equal(conferirLegenda(l), "");
});

test("limites do carrossel: 2 a 9 ofertas, o CTA cai com 9, 10 ou mais bloqueia, 1 sugere o post", () => {
  assert.match(limiteCarrossel(1), /post de 1 produto/);
  assert.equal(limiteCarrossel(2), "");
  assert.equal(limiteCarrossel(9), "");
  assert.match(limiteCarrossel(10), /até 10 imagens/);
  assert.deepEqual([1, 2, 8, 9].map(slidesDoFeed), [1, 4, 10, 10]);
});

test("carrossel vai como post com capa, slides e CTA na ordem, sem gastar ACHADO 0N", async () => {
  posts = [];
  const ids = [novaOferta(), novaOferta(), novaOferta()];
  const antes = numeroAchado(novaOferta(), false);
  const r = await mandar(ids, { titulo: "Ofertas de verão" });
  assert.equal(r.ok, true, r.detalhe);
  assert.equal(posts[0].assets.length, 5);
  assert.equal(posts[0].metadata.instagram.type, "post");
  assert.equal(numeroAchado(novaOferta(), false), antes);
  assert.match(db.prepare("SELECT detalhe FROM envios WHERE oferta_id = ? ORDER BY criado_em DESC").get(ids[0]).detalhe, /Carrossel com 3 ofertas/);

  posts = [];
  const nove = Array.from({ length: 9 }, () => novaOferta());
  assert.equal((await mandar(nove)).ok, true);
  assert.equal(posts[0].assets.length, 10);
  const r10 = await mandar([...nove, novaOferta()]);
  assert.equal(r10.ok, false);
  assert.match(r10.detalhe, /até 10 imagens/);
  assert.equal(posts.length, 1);
});

test("Esteira: monta 1 rascunho por dia com as melhores ofertas e o dono aprova com um clique", async () => {
  db.prepare("UPDATE ofertas SET status = 'descartada'").run();
  assert.equal(rascunhoDoDia(), null);
  const boa = novaOferta({ desconto_pct: 60, cupom: "X" });
  const media = novaOferta({ desconto_pct: 30 });
  novaOferta({ imagem_url: "" });
  const r = rascunhoDoDia();
  assert.deepEqual(r.ids, [boa, media]);
  assert.equal(r.titulo, "ACHADOS DO DIA");
  // Fica o mesmo no resto do dia, mesmo chegando oferta melhor
  novaOferta({ desconto_pct: 70 });
  assert.deepEqual(rascunhoDoDia().ids, [boa, media]);

  posts = [];
  const a = await aprovarRascunho();
  assert.equal(a.ok, true, a.detalhe);
  assert.equal(posts[0].mode, "addToQueue");
  assert.equal(posts[0].channelId, "ig1");
  assert.equal(posts[0].assets.length, 4);
  assert.match(posts[0].text, /^#publi\n\nACHADOS DO DIA\n/);
  assert.equal(rascunhoDoDia().status, "enviado");
  assert.equal((await aprovarRascunho()).ok, false);
  assert.equal(posts.length, 1);
  dispensarRascunho();
  assert.equal(rascunhoDoDia().status, "dispensado");
});

test("capa, slide 1/N e CTA saem 1080x1350", async () => {
  const sharp = (await import("sharp")).default;
  const { gerarArteAchado } = await import("../src/lib/arte-achado.tsx");
  const { MODELO_PADRAO } = await import("../src/lib/arte-story.tsx");
  const { TEMAS_INICIAIS } = await import("../src/lib/arte-temas.ts");
  const base = { formato: "feed", modelo: MODELO_PADRAO, tema: TEMAS_INICIAIS.temas[0], categoria: "", numero: 1 };
  const oferta = { titulo: "Fone", loja: "amazon", preco: 99.9, preco_antigo: 0, desconto_pct: 20, cupom: "", imagem_url: "" };
  for (const p of [
    { ofertas: [], capa: { titulo: "ACHADOS DO DIA", total: 4 } },
    { ofertas: [], capa: { titulo: "UM TITULO BEM COMPRIDO PARA A CAPA DO LOTE", total: 9 } },
    { ofertas: [oferta], carrossel: { indice: 1, total: 4 } },
    { ofertas: [oferta, oferta, oferta], carrossel: { indice: 1, total: 3 } },
    { ofertas: [], cta: { total: 4 } },
  ]) {
    const m = await sharp(await gerarArteAchado({ ...base, ...p })).metadata();
    assert.deepEqual([m.width, m.height], [1080, 1350]);
  }
});

test("carrossel aceito: todas as ofertas vao para a /bio (sem o canal na Esteira) e nao gastam o limite da Esteira", async () => {
  const { checarTravas } = await import("../src/lib/disparador.ts");
  // Cria as tabelas da Esteira (vazia: o canal ig1 nao esta nela)
  (await import("../src/lib/grupos.ts")).listarGrupos();
  const ids = ["Bio Alfa Produto", "Bio Beta Produto", "Bio Gama Produto"].map((titulo) => novaOferta({ titulo }));
  posts = [];
  assert.equal((await mandar(ids, { envio: { modo: "agora" } })).ok, true);
  const linhas = db.prepare("SELECT oferta_id, status FROM envios WHERE oferta_id IN (?, ?, ?)").all(...ids);
  assert.deepEqual(linhas.map((l) => [l.oferta_id, l.status]).sort(), ids.map((id) => [id, "enviado"]).sort());
  const { GET } = await import("../src/app/bio/route.ts");
  const html = await (await GET(new Request("http://x/bio", { headers: { "user-agent": "Googlebot" } }))).text();
  for (const t of ["Bio Alfa Produto", "Bio Beta Produto", "Bio Gama Produto"]) assert.match(html, new RegExp(t));
  salvarConfigOperacao({ limite_diario: 1, intervalo_segundos: 3600, horario_inicio: "00:00", horario_fim: "23:59" });
  assert.equal(checarTravas("x", ""), null);
  salvarConfigOperacao({ limite_diario: 80, intervalo_segundos: 45 });
});

test("recusado pelo Buffer: so uma linha de erro, nada na /bio", async () => {
  const ids = [novaOferta({ titulo: "Bio Recusada Um" }), novaOferta({ titulo: "Bio Recusada Dois" })];
  recusar = true;
  assert.equal((await mandar(ids)).ok, false);
  recusar = false;
  assert.deepEqual(db.prepare("SELECT oferta_id, status FROM envios WHERE oferta_id IN (?, ?)").all(...ids).map((l) => [l.oferta_id, l.status]), [[ids[0], "erro"]]);
});

test("aprovar o rascunho em modo teste so simula e o rascunho continua pendente", async () => {
  db.prepare("DELETE FROM configuracoes WHERE chave = 'feed_rascunho_carrossel'").run();
  db.prepare("UPDATE ofertas SET status = 'descartada'").run();
  novaOferta({ desconto_pct: 50 });
  novaOferta({ desconto_pct: 40 });
  posts = [];
  salvarConfigOperacao({ modo_teste: true });
  const r = await aprovarRascunho();
  salvarConfigOperacao({ modo_teste: false });
  assert.deepEqual([r.ok, r.simulado], [true, true]);
  assert.equal(posts.length, 0);
  assert.equal(rascunhoDoDia().status, "pendente");
  assert.equal((await aprovarRascunho()).ok, true);
  assert.equal(posts.length, 1);
  assert.equal(rascunhoDoDia().status, "enviado");
});

test("triagem da Esteira de stories ignora o feed: oferta postada no feed ainda entra na fila do story", async () => {
  const { adicionarGrupo, triarGrupo } = await import("../src/lib/grupos.ts");
  adicionarGrupo("buffer:ig1", "Instagram (story) · loja", "instagram");
  db.prepare("UPDATE ofertas SET status = 'descartada'").run();
  const id = novaOferta({ titulo: "Produto Feed e Story", desconto_pct: 60, cupom: "X" });
  const outra = novaOferta({ titulo: "Produto Feed e Story", desconto_pct: 60, cupom: "X" });
  db.prepare("UPDATE ofertas SET url_afiliado = 'https://www.amazon.com.br/dp/B0FEED0001?tag=conta-20' WHERE id IN (?, ?)").run(id, outra);
  assert.equal((await mandar([id], { envio: { modo: "agora" } })).ok, true);
  // Mesma oferta e mesmo titulo ja foram no feed deste canal: nao conta como ja enviada nem repetida
  triarGrupo("buffer:ig1");
  const fila = db.prepare("SELECT oferta_id, status, motivo FROM grupo_esteira WHERE jid = 'buffer:ig1' AND oferta_id IN (?, ?)").all(id, outra);
  assert.deepEqual(fila.map((f) => f.status).sort(), ["fila", "fila"], JSON.stringify(fila));
});

test("/bio mostra so feed publicado de verdade: sem simulado, fila ou agendado para depois", async () => {
  const { GET } = await import("../src/app/bio/route.ts");
  const bio = async () => (await GET(new Request("http://x/bio", { headers: { "user-agent": "Googlebot" } }))).text();
  const agora = novaOferta({ titulo: "Bio Saiu Agora" });
  const fila = novaOferta({ titulo: "Bio Na Fila" });
  const agendado = novaOferta({ titulo: "Bio Agendado Depois" });
  const filaPassada = novaOferta({ titulo: "Bio Fila Ja Saiu" });
  const simulado = novaOferta({ titulo: "Bio Simulado Teste" });
  assert.equal((await mandar([agora], { envio: { modo: "agora" } })).ok, true);
  filaDueAt = new Date(Date.now() + 3_600_000).toISOString();
  assert.equal((await mandar([fila])).ok, true);
  // dueAt com fuso em vez de Z: gravado normalizado em UTC
  filaDueAt = new Date(Date.now() - 60_000).toISOString().replace("Z", "+00:00");
  assert.equal((await mandar([filaPassada])).ok, true);
  assert.equal(db.prepare("SELECT publicar_em FROM envios WHERE oferta_id = ?").get(filaPassada).publicar_em, new Date(filaDueAt).toISOString());
  filaDueAt = null;
  assert.equal((await mandar([agendado], { envio: { modo: "agendar", quando: new Date(Date.now() + 86_400_000).toISOString() } })).ok, true);
  salvarConfigOperacao({ modo_teste: true });
  assert.equal((await mandar([simulado])).ok, true);
  salvarConfigOperacao({ modo_teste: false });
  const html = await bio();
  assert.match(html, /Bio Saiu Agora/);
  assert.match(html, /Bio Fila Ja Saiu/);
  for (const t of ["Bio Na Fila", "Bio Agendado Depois", "Bio Simulado Teste"]) assert.doesNotMatch(html, new RegExp(t));
});

test("/bio mostra agendado para mais de 7 dias quando ele sai", async () => {
  const { GET } = await import("../src/app/bio/route.ts");
  const longe = novaOferta({ titulo: "Bio Agendado Longe" });
  assert.equal((await mandar([longe], { envio: { modo: "agendar", quando: new Date(Date.now() + 10 * 86_400_000).toISOString() } })).ok, true);
  const db = getDb();
  const linha = db.prepare("SELECT publicar_em FROM envios WHERE oferta_id = ? AND conexao_id = 'feed'").get(longe);
  assert.match(linha.publicar_em, /Z$/);
  // Dez dias depois: enviado ao Buffer ha 10 dias, publicado ha 1 hora
  db.prepare("UPDATE envios SET criado_em = ?, publicar_em = ? WHERE oferta_id = ? AND conexao_id = 'feed'")
    .run(new Date(Date.now() - 10 * 86_400_000).toISOString(), new Date(Date.now() - 3_600_000).toISOString(), longe);
  const html = await (await GET(new Request("http://x/bio", { headers: { "user-agent": "Googlebot" } }))).text();
  assert.match(html, /Bio Agendado Longe/);
});
