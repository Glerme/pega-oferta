import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

process.env.PEGA_DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "buffer-lembrete-"));
await registrar();
const { getDb, getConfigOperacao, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { publicarOfertaNoBuffer, publicarStoryGrupoNoBuffer } = await import("../src/lib/buffer.ts");
const { salvarModeloArte, MODELO_PADRAO, numeroAchado } = await import("../src/lib/arte-story.tsx");

const gravar = getDb().prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor");
gravar.run("buffer_contas", JSON.stringify([{ id: "conta_1", nome: "C", chave: "x".repeat(30), org: "org1", criado_em: "" }]));
salvarModeloArte({ ...MODELO_PADRAO, layout: "achado" });

// Buffer de mentira: guarda o input de cada createPost e responde ok ou erro
let posts = [];
let recusar = false;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith("https://uploads.buffer.com")) return Response.json({ id: "img1" });
  const { query, variables } = JSON.parse(init.body);
  if (query.includes("channels")) {
    return Response.json({
      data: {
        channels: [
          { id: "ig1", name: "perfil", service: "instagram", type: "business", isLocked: false, isDisconnected: false },
          { id: "tw1", name: "perfil", service: "twitter", type: "profile", isLocked: false, isDisconnected: false },
        ],
      },
    });
  }
  posts.push(variables.input);
  return Response.json({ data: { createPost: recusar ? { message: "recusado" } : { post: { id: "p1", status: "scheduled" } } } });
};

const oferta = { id: "of1", titulo: "Fone", loja: "amazon", preco: 99.9, preco_antigo: 0, desconto_pct: 0, cupom: "", imagem_url: "", url_afiliado: "https://amzn.to/abc" };
const igual = (t) => t;

test("story automatico continua publicando na hora, com o titulo no texto", async () => {
  posts = [];
  const r = await publicarOfertaNoBuffer("ig1", "instagram", oferta, "", igual);
  assert.equal(r.ok, true);
  assert.equal(posts[0].schedulingType, "automatic");
  assert.equal(posts[0].mode, "shareNow");
  assert.equal(posts[0].text, "Fone");
  assert.equal(posts[0].metadata.instagram.type, "story");
});

test("com link sticker vira lembrete no celular com o link de afiliado no texto", async () => {
  posts = [];
  const r = await publicarOfertaNoBuffer("ig1", "instagram", { ...oferta, id: "of2" }, "", igual, { lembrete: true });
  assert.equal(r.ok, true);
  assert.match(r.detalhe, /Lembrete/);
  const p = posts[0];
  assert.equal(p.schedulingType, "notification");
  assert.equal(p.mode, "customScheduled");
  assert.ok(Date.parse(p.dueAt) > Date.now());
  assert.equal(p.text, "https://amzn.to/abc");
  assert.deepEqual(p.metadata, { instagram: { type: "story", shouldShareToFeed: false } });
});

test("o ACHADO 0N so e gasto quando o Buffer aceita o post", async () => {
  recusar = true;
  const r = await publicarOfertaNoBuffer("ig1", "instagram", { ...oferta, id: "of3" }, "", igual, { lembrete: true });
  recusar = false;
  assert.equal(r.ok, false);
  // of1 e of2 ja gastaram 1 e 2; of3 foi recusada e continua sem numero proprio
  assert.equal(numeroAchado("of2", false), 2);
  assert.equal(numeroAchado("of3", false), 3);
  await publicarOfertaNoBuffer("ig1", "instagram", { ...oferta, id: "of4" }, "", igual, { lembrete: true });
  assert.equal(numeroAchado("of4", false), 3);
});

test("story do grupo: pede o link salvo, respeita o modo teste e vai como lembrete com o link", async () => {
  posts = [];
  assert.match((await publicarStoryGrupoNoBuffer("ig1")).detalhe, /link do grupo/);
  salvarConfigOperacao({ link_grupo: "https://chat.whatsapp.com/xyz" });
  salvarConfigOperacao({ modo_teste: true });
  assert.equal((await publicarStoryGrupoNoBuffer("ig1")).ok, false);
  salvarConfigOperacao({ modo_teste: false });
  const r = await publicarStoryGrupoNoBuffer("ig1");
  assert.equal(r.ok, true);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].schedulingType, "notification");
  assert.equal(posts[0].text, "https://chat.whatsapp.com/xyz");
  // Dois cliques seguidos nao viram dois lembretes, e o envio fica registrado
  assert.equal((await publicarStoryGrupoNoBuffer("ig1")).ok, false);
  assert.equal(posts.length, 1);
  const envios = getDb().prepare("SELECT status, mensagem FROM envios WHERE oferta_id = 'story_grupo'").all();
  assert.deepEqual(envios.map((e) => [e.status, e.mensagem]), [["enviado", "https://chat.whatsapp.com/xyz"]]);
});

test("link do grupo so aceita https; vazio tira", () => {
  salvarConfigOperacao({ link_grupo: "javascript:alert(1)" });
  assert.equal(getConfigOperacao().link_grupo, "https://chat.whatsapp.com/xyz");
  salvarConfigOperacao({ link_grupo: "http://inseguro.com" });
  assert.equal(getConfigOperacao().link_grupo, "https://chat.whatsapp.com/xyz");
  salvarConfigOperacao({ link_grupo: "" });
  assert.equal(getConfigOperacao().link_grupo, "");
});

test("lembrete em canal que nao e Instagram continua post normal, na hora", async () => {
  posts = [];
  const r = await publicarOfertaNoBuffer("tw1", "twitter", oferta, "Fone https://amzn.to/abc", igual, { lembrete: true });
  assert.equal(r.ok, true);
  assert.equal(posts[0].schedulingType, "automatic");
  assert.equal(posts[0].mode, "shareNow");
  assert.equal(posts[0].dueAt, undefined);
});

// Caminho de verdade: oferta no banco, canal ligado na Esteira com rastreio proprio
const { adicionarGrupo, enviarDoGrupo } = await import("../src/lib/grupos.ts");
const { salvarRastreio } = await import("../src/lib/rastreio.ts");
const { dispararOfertaEmGrupos } = await import("../src/lib/disparador.ts");
const { TEMAS_INICIAIS } = await import("../src/lib/arte-temas.ts");
const db = getDb();
db.prepare("INSERT INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em) VALUES ('m1', 'M', 'm', 'conta-20', '{{titulo}} {{link}}', ?)").run(new Date().toISOString());
let n = 0;
function novaOferta() {
  const id = `ofx${++n}`;
  db.prepare(
    "INSERT INTO ofertas (id, marca_id, titulo, loja, url_original, url_afiliado, preco, imagem_url, hash_dedup, criado_em) VALUES (?, 'm1', ?, 'amazon', '', ?, 50, 'https://m.media-amazon.com/images/I/foto.jpg', ?, ?)"
  ).run(id, `Produto ${n}`, `https://www.amazon.com.br/dp/B0ABC1234${n}?tag=conta-20`, id, new Date().toISOString());
  return id;
}
adicionarGrupo("buffer:ig1", "Instagram (story) · perfil", "instagram");
assert.equal(salvarRastreio("buffer:ig1", { amazon_tag: "canalig-20" }), null);
salvarConfigOperacao({ horario_inicio: "00:00", horario_fim: "00:00", intervalo_segundos: 0, limite_diario: 1000 });

test("lembrete pela Esteira: o texto e o link do destino, com o rastreio do canal", async () => {
  posts = [];
  const r = await dispararOfertaEmGrupos(novaOferta(), ["buffer:ig1"], { ignorarTravas: true, lembrete: true });
  assert.equal(r.enviados, 1);
  assert.equal(posts[0].schedulingType, "notification");
  assert.match(posts[0].text, /^https:\/\/www\.amazon\.com\.br\/dp\/B0ABC12341\?/);
  assert.match(posts[0].text, /tag=canalig-20/);
  assert.doesNotMatch(posts[0].text, /conta-20/);
});

test("modo teste: o lembrete e so simulado e nao chama o Buffer", async () => {
  posts = [];
  salvarConfigOperacao({ modo_teste: true });
  const id = novaOferta();
  const r = await dispararOfertaEmGrupos(id, ["buffer:ig1"], { ignorarTravas: true, lembrete: true });
  salvarConfigOperacao({ modo_teste: false });
  assert.equal(r.status, "simulado");
  assert.equal(posts.length, 0);
  assert.equal(db.prepare("SELECT status FROM envios WHERE oferta_id = ?").get(id).status, "simulado");
});

test("enviarDoGrupo passa o lembrete adiante; sem ele a Esteira continua automatica", async () => {
  posts = [];
  assert.equal((await enviarDoGrupo("buffer:ig1", { ofertaId: novaOferta(), lembrete: true })).enviadas, 1);
  assert.equal((await enviarDoGrupo("buffer:ig1", { ofertaId: novaOferta() })).enviadas, 1);
  assert.deepEqual(posts.map((p) => p.schedulingType), ["notification", "automatic"]);
});

test("envio pelo modal de Arte usa o Achado da previa e gasta o numero mesmo com outro layout salvo", async () => {
  salvarModeloArte({ ...MODELO_PADRAO, layout: "cartao" });
  const id = novaOferta();
  const antes = numeroAchado(id, false);
  const r = await dispararOfertaEmGrupos(id, ["buffer:ig1"], {
    ignorarTravas: true,
    lembrete: true,
    achado: { tema: TEMAS_INICIAIS.temas[0], categoria: "verao" },
  });
  assert.equal(r.enviados, 1);
  // Reservado: a proxima oferta ja pega o numero seguinte
  assert.equal(numeroAchado(novaOferta(), false), antes + 1);
  salvarModeloArte({ ...MODELO_PADRAO, layout: "achado" });
});

test("story do grupo nao gasta o limite do dia nem o intervalo da Esteira", async () => {
  const { checarTravas } = await import("../src/lib/disparador.ts");
  const { resumoDosGrupos } = await import("../src/lib/grupos.ts");
  db.prepare("DELETE FROM envios").run();
  const inserir = db.prepare(
    "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'buffer', 'buffer:ig1', 'enviado', '', '', ?)"
  );
  inserir.run("env_sg", "story_grupo", new Date().toISOString());
  salvarConfigOperacao({ limite_diario: 1, intervalo_segundos: 3600 });
  assert.equal(checarTravas("ofz", ""), null);
  assert.equal(resumoDosGrupos().find((g) => g.jid === "buffer:ig1").postadas_hoje, 0);
  // Um envio de oferta de verdade continua contando
  inserir.run("env_of", "ofz", new Date().toISOString());
  assert.equal(checarTravas("ofz", "").status, "bloqueado");
  assert.equal(resumoDosGrupos().find((g) => g.jid === "buffer:ig1").postadas_hoje, 1);
  salvarConfigOperacao({ limite_diario: 1000, intervalo_segundos: 0 });
});

test("story do grupo aparece com titulo no historico de posts do Buffer", async () => {
  const { GET } = await import("../src/app/api/buffer/posts/route.ts");
  const { itens } = await (await GET(new Request("http://x/api/buffer/posts"))).json();
  assert.equal(itens.find((i) => i.id === "env_sg").titulo, "Story do grupo");
});
