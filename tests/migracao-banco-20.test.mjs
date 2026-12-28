import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "pega-mig-20-"));
process.env.PEGA_DADOS_DIR = path.join(raiz, "novo");
await registrar();

const { getDb, lerChave } = await import("../src/lib/db.ts");
const { getDbGrupos, listarGrupos } = await import("../src/lib/grupos.ts");
const { copiaDoDia, pastaDasCopias } = await import("../src/lib/copia.ts");

after(() => {
  try {
    getDb().close();
  } catch {
    /* ok */
  }
  fs.rmSync(raiz, { recursive: true, force: true });
});

test("banco novo nasce com Sala de quebra desligada (D1) e preserva tabelas e colunas proprias", () => {
  const db = getDbGrupos();
  assert.equal(lerChave("quebra_rigor"), "desligado");

  // Inserir oferta nova nao cria linha na tabela quebra quando desligada
  const agora = new Date().toISOString();
  db.prepare(`
    INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em)
    VALUES ('ofr_d1_1', 'mrc_principal', 'Cafeteira Eletrica', 'amazon', 180, 'https://www.amazon.com.br/dp/B000000001', 'https://www.amazon.com.br/dp/B000000001?tag=teste-20', 'https://img.exemplo/1.jpg', 'amazon:B000000001', 'nova', ?)
  `).run(agora);

  const naQuebra = db.prepare("SELECT COUNT(*) AS n FROM quebra WHERE oferta_id = 'ofr_d1_1'").get();
  assert.equal(naQuebra.n, 0);

  // Conferir colunas proprias em grupos_auto, ofertas e envios
  const colsGrupo = db.prepare("PRAGMA table_info(grupos_auto)").all().map((c) => c.name);
  for (const c of ["palavras_incluir", "palavras_excluir", "categorias_ids", "dominio_links"]) {
    assert.ok(colsGrupo.includes(c), `coluna ausente em grupos_auto: ${c}`);
  }
  const colsEnvios = db.prepare("PRAGMA table_info(envios)").all().map((c) => c.name);
  for (const c of ["publicar_em", "msg_id", "instancia", "avisado_em"]) {
    assert.ok(colsEnvios.includes(c), `coluna ausente em envios: ${c}`);
  }
  const colsOfertas = db.prepare("PRAGMA table_info(ofertas)").all().map((c) => c.name);
  assert.ok(colsOfertas.includes("nome_produto"));

  const tabelas = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
  for (const t of ["quebra", "quebra_repetidas", "fichas", "quebra_fontes", "telegram_bots", "categorias_grupo", "buscas_termos", "buscas_termos_ofertas", "ofertas_legado"]) {
    assert.ok(tabelas.includes(t), `tabela ausente: ${t}`);
  }
});

test("migracao de banco existente preserva Wuzapi sem ligar envio automatico (D5), Telegram, D1 e historico retido (D8)", () => {
  const dirAntigo = path.join(raiz, "existente");
  fs.mkdirSync(dirAntigo, { recursive: true });
  const dbPath = path.join(dirAntigo, "pega-oferta.db");

  // Simular banco da versao anterior (ad94b01)
  const antigo = new DatabaseSync(dbPath);
  const dezDiasAtras = new Date(Date.now() - 10 * 86_400_000).toISOString();
  const agora = new Date().toISOString();
  antigo.exec(`
    CREATE TABLE marcas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, nichos TEXT NOT NULL DEFAULT '', palavras_bloqueadas TEXT NOT NULL DEFAULT '', preco_min REAL NOT NULL DEFAULT 0, preco_max REAL NOT NULL DEFAULT 0, amazon_tag TEXT NOT NULL DEFAULT '', shopee_id TEXT NOT NULL DEFAULT '', mercadolivre_tag TEXT NOT NULL DEFAULT '', aliexpress_id TEXT NOT NULL DEFAULT '', awin_id TEXT NOT NULL DEFAULT '', template_mensagem TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL);
    CREATE TABLE fontes (id TEXT PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', loja_padrao TEXT NOT NULL DEFAULT 'outra', marca_id TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 1, intervalo_min INTEGER NOT NULL DEFAULT 15, ultima_coleta TEXT, total_coletadas INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL, nicho TEXT NOT NULL DEFAULT '');
    CREATE TABLE ofertas (id TEXT PRIMARY KEY, marca_id TEXT NOT NULL, fonte_id TEXT, titulo TEXT NOT NULL, loja TEXT NOT NULL, preco REAL NOT NULL DEFAULT 0, preco_antigo REAL, desconto_pct INTEGER, cupom TEXT NOT NULL DEFAULT '', url_original TEXT NOT NULL, url_afiliado TEXT NOT NULL, imagem_url TEXT NOT NULL DEFAULT '', hash_dedup TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'nova', cliques INTEGER NOT NULL DEFAULT 0, exemplo INTEGER NOT NULL DEFAULT 0, texto_original TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL, enviada_em TEXT, origem_label TEXT NOT NULL DEFAULT '', nome_produto TEXT NOT NULL DEFAULT '', nichos TEXT);
    CREATE TABLE conexoes (id TEXT PRIMARY KEY, tipo TEXT NOT NULL, nome TEXT NOT NULL, marca_id TEXT NOT NULL, destino TEXT NOT NULL DEFAULT '', endpoint TEXT NOT NULL DEFAULT '', token TEXT NOT NULL DEFAULT '', instancia TEXT NOT NULL DEFAULT '', ativa INTEGER NOT NULL DEFAULT 1, ultimo_status TEXT NOT NULL DEFAULT 'nao_testada', criado_em TEXT NOT NULL);
    CREATE TABLE envios (id TEXT PRIMARY KEY, oferta_id TEXT NOT NULL, conexao_id TEXT, canal TEXT NOT NULL, destino TEXT NOT NULL, status TEXT NOT NULL, detalhe TEXT NOT NULL DEFAULT '', mensagem TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL, publicar_em TEXT NOT NULL DEFAULT '');
    CREATE TABLE configuracoes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
    CREATE TABLE grupos_auto (jid TEXT PRIMARY KEY, nome TEXT NOT NULL DEFAULT '', instancia TEXT NOT NULL DEFAULT '', nichos TEXT NOT NULL DEFAULT '', modo TEXT NOT NULL DEFAULT 'manual', desconto_min INTEGER NOT NULL DEFAULT 20, ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL, lojas TEXT NOT NULL DEFAULT '', preco_min REAL NOT NULL DEFAULT 0, preco_max REAL NOT NULL DEFAULT 0, intervalo_envio_min INTEGER NOT NULL DEFAULT 5, ultimo_envio TEXT NOT NULL DEFAULT '', por_ciclo INTEGER NOT NULL DEFAULT 1, palavras_incluir TEXT NOT NULL DEFAULT '', palavras_excluir TEXT NOT NULL DEFAULT '', categorias_ids TEXT NOT NULL DEFAULT '', dominio_links TEXT NOT NULL DEFAULT '');
    CREATE TABLE grupo_esteira (jid TEXT NOT NULL, oferta_id TEXT NOT NULL, status TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '', manual INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, PRIMARY KEY (jid, oferta_id));
    CREATE TABLE links_curtos_hosts (codigo TEXT NOT NULL, host TEXT NOT NULL, PRIMARY KEY (codigo, host));
  `);
  antigo.prepare("INSERT INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em) VALUES ('mrc_1', 'Marca Exemplo', 'marca-exemplo', 'exemplo-20', '{{titulo}}', ?)").run(agora);
  antigo.prepare("INSERT INTO configuracoes (chave, valor) VALUES ('auto_disparar_aprovadas', 'false'), ('auto_ativo', 'true'), ('auto_intervalo_min', '5')").run();
  antigo.prepare("INSERT INTO conexoes (id, tipo, nome, marca_id, destino, endpoint, token, instancia, ativa, criado_em) VALUES ('cnx_wuz', 'whatsapp_wuzapi', 'Wuzapi Principal', 'mrc_1', '120363000000@g.us', 'https://wuz.exemplo.invalid', 'tok_wuz', '', 1, ?)").run(agora);
  antigo.prepare("INSERT INTO conexoes (id, tipo, nome, marca_id, destino, endpoint, token, instancia, ativa, criado_em) VALUES ('cnx_tg', 'telegram', 'Canal Telegram', 'mrc_1', '-1001234567890', '', '123456:ABCdefGHIjklMNOpqrsTUVwxyz123456', '', 1, ?)").run(agora);
  antigo.prepare("INSERT INTO grupos_auto (jid, nome, instancia, nichos, modo, desconto_min, ativo, criado_em, palavras_incluir, palavras_excluir, categorias_ids, dominio_links) VALUES ('120363111@g.us', 'Achados Casa', 'principal', 'casa', 'manual', 15, 1, ?, 'cafeteira', 'usado', 'cat_1', 'links.marcaexemplo.com.br')").run(agora);
  antigo.prepare("INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em) VALUES ('ofr_retida', 'mrc_1', 'Produto Retido', 'amazon', 100, 'https://loja.exemplo/p', 'https://loja.exemplo/p', 'https://img.exemplo/a.jpg', 'h1', 'nova', ?)").run(dezDiasAtras);
  antigo.prepare("INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em) VALUES ('ofr_env', 'mrc_1', 'Produto Enviado', 'amazon', 120, 'https://www.amazon.com.br/dp/B000000099', 'https://www.amazon.com.br/dp/B000000099?tag=exemplo-20', 'https://img.exemplo/b.jpg', 'h2', 'enviada', ?)").run(agora);
  antigo.prepare("INSERT INTO grupo_esteira (jid, oferta_id, status, motivo, manual, criado_em, atualizado_em) VALUES ('120363111@g.us', 'ofr_retida', 'descartada', 'Sem link oficial de loja', 0, ?, ?)").run(dezDiasAtras, dezDiasAtras);
  antigo.prepare("INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES ('env_tg1', 'ofr_env', 'cnx_tg', 'telegram', '-1001234567890', 'enviado', 'ok', 'msg', ?)").run(agora);
  antigo.prepare("INSERT INTO links_curtos_hosts (codigo, host) VALUES ('Ab3k8Np', 'links.marcaexemplo.com.br')").run();
  antigo.close();

  // Subir o banco 2.0 sobre o banco antigo
  getDb().close();
  process.env.PEGA_DADOS_DIR = dirAntigo;
  const db = getDbGrupos();

  // D1: nasce desligada mesmo em banco existente
  assert.equal(lerChave("quebra_rigor"), "desligado");

  // D5: Wuzapi continua na tabela conexoes e vira destino manual (nunca auto!)
  const wuzConexao = db.prepare("SELECT * FROM conexoes WHERE id = 'cnx_wuz'").get();
  assert.ok(wuzConexao, "Wuzapi precisa continuar na tabela conexoes");
  assert.equal(wuzConexao.tipo, "whatsapp_wuzapi");

  const destinos = listarGrupos();
  const destWuz = destinos.find((g) => g.jid === "conexao:cnx_wuz");
  assert.ok(destWuz, "Wuzapi deve existir em grupos_auto como conexao:cnx_wuz");
  assert.equal(destWuz.modo, "manual");

  // D5: Telegram migrado para telegram_bots + grupos_auto com historico preservado
  const tgBot = db.prepare("SELECT * FROM telegram_bots WHERE id = '123456'").get();
  assert.ok(tgBot, "Bot do Telegram deve ter sido migrado para telegram_bots");
  const destTg = destinos.find((g) => g.jid === "telegram:-1001234567890");
  assert.ok(destTg, "Canal do Telegram deve existir em grupos_auto");
  assert.equal(destTg.modo, "manual");
  const histTg = db.prepare("SELECT status FROM grupo_esteira WHERE jid = 'telegram:-1001234567890' AND oferta_id = 'ofr_env'").get();
  assert.equal(histTg?.status, "enviada");

  // Colunas proprias e links_curtos_hosts preservados
  const grupoCasa = destinos.find((g) => g.jid === "120363111@g.us");
  assert.deepEqual(grupoCasa?.palavras_incluir, ["cafeteira"]);
  assert.deepEqual(grupoCasa?.palavras_excluir, ["usado"]);
  assert.deepEqual(grupoCasa?.categorias_ids, ["cat_1"]);
  assert.equal(grupoCasa?.dominio_links, "links.marcaexemplo.com.br");
  const host = db.prepare("SELECT host FROM links_curtos_hosts WHERE codigo = 'Ab3k8Np'").get();
  assert.equal(host?.host, "links.marcaexemplo.com.br");

  // D8: linha descartada antiga continua preservada com motivo
  const retida = db.prepare("SELECT status, motivo FROM grupo_esteira WHERE jid = '120363111@g.us' AND oferta_id = 'ofr_retida'").get();
  assert.equal(retida?.status, "descartada");
  assert.equal(retida?.motivo, "Sem link oficial de loja");

  const check = db.prepare("PRAGMA integrity_check").get();
  assert.equal(check.integrity_check, "ok");
});

test("copia diaria do banco e recuperacao automatica preservam dados proprios", async () => {
  const dirBackup = path.join(raiz, "backup");
  getDb().close();
  process.env.PEGA_DADOS_DIR = dirBackup;

  const db = getDbGrupos();
  db.prepare("INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES ('sentinela_backup', 'preservado')").run();
  const caminhoCopia = await copiaDoDia();
  assert.ok(caminhoCopia && fs.existsSync(caminhoCopia), "copiaDoDia deve criar arquivo .db");
  assert.ok(fs.readdirSync(pastaDasCopias()).some((f) => /^pega-oferta-\d{4}-\d\d-\d\d\.db$/.test(f)));

  // Corromper o banco principal e reabrir: deve recuperar automaticamente da copia
  db.close();
  const dbPath = path.join(dirBackup, "pega-oferta.db");
  fs.writeFileSync(dbPath, "isto nao e um banco sqlite valido");
  for (const ext of ["-wal", "-shm"]) fs.rmSync(dbPath + ext, { force: true });

  const recuperado = getDb();
  assert.equal(lerChave("sentinela_backup"), "preservado");
  const check = recuperado.prepare("PRAGMA integrity_check").get();
  assert.equal(check.integrity_check, "ok");
  assert.ok(fs.readdirSync(dirBackup).some((f) => f.includes(".estragado-")), "banco corrompido deve ficar guardado ao lado");
});
