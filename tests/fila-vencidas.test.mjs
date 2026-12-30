// Fila visivel: oferta vencida (> expirar_ofertas_horas) nao conta nem aparece na fila, mas segue no historico
// e o envio explicito manual continua funcionando.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-fila-vencidas-"));
Object.assign(process.env, { PEGA_DADOS_DIR: pasta, WHATSAPP_URL: "http://wa.invalid" });
after(() => fs.rmSync(pasta, { recursive: true, force: true }));
await registrar();

const { getDb, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { adicionarGrupo, atualizarGrupo, esteiraDoGrupo, esteiraUnica, enviarDoGrupo, getDbGrupos, limiteDaFilaISO, resumoDosGrupos } = await import("../src/lib/grupos.ts");
const { lerOfertas } = await import("../src/lib/ofertas-tela.ts");
const { destinosDaOferta, lerFunil } = await import("../src/lib/funil.ts");
const { GET: bufferGET } = await import("../src/app/api/buffer/route.ts");

const db = getDb();
const grupo = "auto@g.us";
const buffer = "buffer:ig1";
const agora = Date.now();
const ofertaRecente = "ofr_recente";
const ofertaVencida = "ofr_vencida";

salvarConfigOperacao({
  modo_teste: true,
  limite_diario: 100,
  intervalo_segundos: 0,
  intervalo_max_segundos: 0,
  horario_inicio: "00:00",
  horario_fim: "00:00",
  expirar_ofertas_horas: 24,
});
db.prepare("UPDATE marcas SET amazon_tag = 'exemplo-20' WHERE id = 'mrc_principal'").run();

adicionarGrupo(grupo, "Auto", "principal");
atualizarGrupo(grupo, { modo: "auto" });
adicionarGrupo(buffer, "Instagram", "instagram");

function inserirOferta(id, status, idadeHoras) {
  const criado = new Date(agora - idadeHoras * 3600_000).toISOString();
  db.prepare(
    `INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, cliques, exemplo, criado_em)
     VALUES (?, 'mrc_principal', ?, 'amazon', 99, ?, ?, 'https://img.pega.test/p.jpg', ?, ?, 0, 0, ?)`
  ).run(id, `Oferta ${id}`, "https://www.amazon.com.br/dp/B000000001", "https://www.amazon.com.br/dp/B000000001?tag=exemplo-20", id, status, criado);
}
inserirOferta(ofertaRecente, "nova", 1);
inserirOferta(ofertaVencida, "enviada", 30);

// Envio global antigo da oferta vencida (foi para outro destino)
db.prepare(
  `INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em)
   VALUES ('env_antigo', ?, 'cnx_outro', 'whatsapp_baileys', 'outro@g.us', 'enviado', 'ok', 'msg', ?)`
).run(ofertaVencida, new Date(agora - 29 * 3600_000).toISOString());

const inserirNaEsteira = db.prepare(
  "INSERT OR REPLACE INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em) VALUES (?, ?, 'fila', '', 0, ?, ?)"
);
inserirNaEsteira.run(grupo, ofertaRecente, new Date(agora).toISOString(), new Date(agora).toISOString());
inserirNaEsteira.run(grupo, ofertaVencida, new Date(agora).toISOString(), new Date(agora).toISOString());
inserirNaEsteira.run(buffer, ofertaVencida, new Date(agora).toISOString(), new Date(agora).toISOString());

test("corte da fila usa a configuracao de expiracao", () => {
  const corte = Date.parse(limiteDaFilaISO());
  assert.ok(Math.abs(agora - 24 * 3600_000 - corte) < 5_000);
});

test("telas, funil, esteira, buffer e INICIO ignoram a fila vencida e preservam o historico", async () => {
  const resumo = resumoDosGrupos();
  assert.equal(resumo.find((g) => g.jid === grupo).na_fila, 1);
  assert.equal(resumo.find((g) => g.jid === buffer).na_fila, 0);

  const esteira = esteiraDoGrupo(grupo);
  assert.equal(esteira.total.fila, 1);
  assert.deepEqual(esteira.fila.map((i) => i.oferta_id), [ofertaRecente]);

  const unica = esteiraUnica();
  assert.equal(unica.total.fila, 1);
  assert.deepEqual(unica.fila.map((i) => i.oferta_id), [ofertaRecente]);

  const ofertas = lerOfertas({ estado: "fila", dias: 7 });
  assert.equal(ofertas.total.fila, 1);
  assert.deepEqual(ofertas.itens.map((i) => i.id), [ofertaRecente]);
  assert.ok(ofertas.total.todas >= 2, "historico das ofertas continua visivel em Todas");

  assert.equal(destinosDaOferta(ofertaVencida).find((d) => d.jid === grupo).status, "fora");
  assert.equal(destinosDaOferta(ofertaRecente).find((d) => d.jid === grupo).status, "fila");
  const vencida = esteiraUnica().chegaram.find((o) => o.oferta_id === ofertaVencida);
  assert.ok(!vencida.destinos.some((d) => d.status === "fila"));

  const funil = lerFunil({ dias: 7 });
  assert.equal(funil.total.fila, 1);
  assert.deepEqual(funil.fila.map((i) => i.oferta_id), [ofertaRecente]);

  const respostaBuffer = await bufferGET(new Request("http://127.0.0.1/api/buffer"));
  assert.equal(respostaBuffer.status, 200);
  const dadosBuffer = await respostaBuffer.json();
  assert.equal(dadosBuffer.destinos.find((d) => d.jid === buffer).fila, 0);

  const { lerInicio } = await import("../src/lib/inicio.ts");
  const inicio = await lerInicio();
  const canalWhats = inicio.canais.find((c) => c.id === "whatsapp");
  assert.equal(canalWhats?.na_fila, 1);
  assert.equal(inicio.etapas.fila.lojas.reduce((t, l) => t + l.boas + l.sem_conferir + l.problema, 0), 1);

  // Linha continua no banco (nao foi apagada nem virou descartada)
  const linha = db.prepare("SELECT status FROM grupo_esteira WHERE jid = ? AND oferta_id = ?").get(grupo, ofertaVencida);
  assert.equal(linha.status, "fila");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ofertas WHERE id = ?").get(ofertaVencida).n, 1);
});

test("envio automatico segue bloqueando vencidas; envio explicito manual da vencida continua saindo", async () => {
  const automatico = await enviarDoGrupo(grupo, { quantidade: 5 });
  assert.equal(automatico.enviadas, 1);
  const saidas = db.prepare("SELECT oferta_id, status FROM envios WHERE destino = ? ORDER BY rowid").all(grupo);
  assert.deepEqual(saidas.map((s) => s.oferta_id), [ofertaRecente]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM envios WHERE destino = ? AND oferta_id = ?").get(grupo, ofertaVencida).n, 0);

  const manual = await enviarDoGrupo(grupo, { ofertaId: ofertaVencida });
  assert.equal(manual.enviadas, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM envios WHERE destino = ? AND oferta_id = ?").get(grupo, ofertaVencida).n, 1);
});
