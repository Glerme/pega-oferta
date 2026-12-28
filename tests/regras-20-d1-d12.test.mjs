import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-regras-20-"));
process.env.PEGA_DADOS_DIR = pasta;
await registrar();

const chamadasRede = [];
globalThis.fetch = async (url) => {
  chamadasRede.push(String(url));
  return new Response("<html><head><title>Produto Teste</title></head><body></body></html>", {
    status: 200,
    headers: { "content-type": "text/html" },
  });
};

const { getDb, salvarConfigOperacao } = await import("../src/lib/db.ts");
const { lerBuscaMin, salvarBuscaMin, salvarConfigAutomacao } = await import("../src/lib/db-v4.ts");
const { lerRigor, quebraLigada, salvarRigor, rodadaDaQuebra, conferirAntesDeSair } = await import("../src/lib/quebra.ts");
const { criarOferta } = await import("../src/lib/criar-oferta.ts");
const { rodadaDaColeta } = await import("../src/lib/coleta.ts");
const { rodadaDosPrecos } = await import("../src/lib/precos-vigiados.ts");
const { tickBuscaPorTermos } = await import("../src/lib/busca-termos.ts");
const { dispararOfertaEmGrupos, travaDoDestino } = await import("../src/lib/disparador.ts");
const { adicionarGrupo, getDbGrupos, triarGrupo } = await import("../src/lib/grupos.ts");
const { conversasLigadas } = await import("../src/lib/conversas.ts");
const { lerResponder } = await import("../src/lib/responder-sozinho.ts");
const { lerDono } = await import("../src/lib/zap-dono.ts");
const { avisaSozinho } = await import("../src/lib/pedidos.ts");
const { lerQuandoAcabar } = await import("../src/lib/acabou.ts");
const { iaLigada } = await import("../src/lib/ia/config.ts");
const { lerCuradoria } = await import("../src/lib/curadoria.ts");

const db = getDbGrupos();
after(() => {
  db.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

test("todas as novidades opcionais da 2.0 nascem desligadas (D1 e garantia de subida segura)", () => {
  assert.equal(lerRigor(), "desligado");
  assert.equal(quebraLigada(), false);
  assert.equal(Boolean(conversasLigadas()), false);
  assert.equal(lerResponder().ligado, false);
  assert.equal(lerDono().comandos, false);
  assert.equal(lerDono().resumo, false);
  assert.equal(avisaSozinho(), false);
  assert.equal(lerQuandoAcabar(), "nada");
  assert.equal(iaLigada(), false);
  assert.equal(lerCuradoria().modo, "desligada");
});

test("D1: Sala de quebra desligada nao consulta lojas, nao segura oferta e permite ligar/desligar", async () => {
  chamadasRede.length = 0;
  const r1 = await rodadaDaQuebra();
  assert.equal(r1, 0);
  assert.equal(chamadasRede.length, 0);

  const agora = new Date().toISOString();
  db.prepare(`
    INSERT INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em)
    VALUES ('ofr_q1', 'mrc_principal', 'Cafeteira D1', 'amazon', 199, 'https://www.amazon.com.br/dp/B000000011', 'https://www.amazon.com.br/dp/B000000011?tag=exemplo-20', 'https://img.exemplo/q1.jpg', 'amazon:B000000011', 'nova', ?)
  `).run(agora);

  assert.equal(await conferirAntesDeSair("ofr_q1"), "");
  assert.equal(chamadasRede.length, 0);

  // Ligar e voltar para desligado
  salvarRigor("boas");
  assert.equal(quebraLigada(), true);
  salvarRigor("desligado");
  assert.equal(quebraLigada(), false);
});

test("D2: criarOferta espelhada usa foto da loja e cai para foto do grupo como reserva", async () => {
  db.prepare("UPDATE marcas SET amazon_tag = 'exemplo-20' WHERE id = 'mrc_principal'").run();
  const r = await criarOferta({
    texto: "Fone Bluetooth R$ 99,90 https://www.amazon.com.br/dp/B000000022",
    origem: "WhatsApp · Grupo Fonte",
    imagem: "https://img.exemplo/foto-do-grupo.jpg",
  });
  assert.ok("oferta" in r && r.oferta, "deve criar oferta");
  assert.equal(r.oferta.imagem_url, "https://img.exemplo/foto-do-grupo.jpg");
});

test("D4: limite diario unico soma WhatsApp, Telegram e Redes juntos", async () => {
  salvarConfigOperacao({
    modo_teste: true,
    limite_diario: 2,
    horario_inicio: "00:00",
    horario_fim: "00:00",
    intervalo_segundos: 0,
    intervalo_max_segundos: 0,
  });
  db.exec("DELETE FROM envios");
  const agora = new Date().toISOString();
  db.prepare(`
    INSERT OR REPLACE INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em)
    VALUES ('ofr_d4', 'mrc_principal', 'Mouse D4', 'amazon', 89, 'https://www.amazon.com.br/dp/B000000044', 'https://www.amazon.com.br/dp/B000000044?tag=exemplo-20', 'https://img.exemplo/d4.jpg', 'amazon:B000000044', 'aprovada', ?)
  `).run(agora);

  adicionarGrupo("1203630001@g.us", "Grupo WA", "principal");
  adicionarGrupo("telegram:-100999", "Canal TG", "bot1");
  adicionarGrupo("buffer:prof1", "Perfil Redes", "instagram");

  // 1 no WhatsApp + 1 no Telegram = 2 (bate o limite global de 2)
  const rWa = await dispararOfertaEmGrupos("ofr_d4", ["1203630001@g.us"]);
  const rTg = await dispararOfertaEmGrupos("ofr_d4", ["telegram:-100999"]);
  assert.equal(rWa?.enviados, 1);
  assert.equal(rTg?.enviados, 1);

  // 3o canal (Redes) e qualquer outro canal devem ser barrados pelo limite diario unico
  assert.match(travaDoDestino("buffer:prof1") || "", /Limite diario/i);
  assert.match(travaDoDestino("telegram:-100999") || "", /Limite diario/i);
  const rRedes = await dispararOfertaEmGrupos("ofr_d4", ["buffer:prof1"]);
  assert.equal(rRedes?.status, "bloqueado");
  assert.equal(rRedes?.enviados, 0);
});

test("D5: conexao Wuzapi recebe somente ofertas da propria marca", async () => {
  salvarConfigOperacao({ modo_teste: true, limite_diario: 100 });
  const agora = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO marcas (id, nome, slug, amazon_tag, template_mensagem, criado_em) VALUES ('mrc_outra', 'Outra Marca', 'outra-marca', 'outra-20', '{{titulo}}', ?)").run(agora);
  db.prepare("INSERT OR REPLACE INTO conexoes (id, tipo, nome, marca_id, destino, endpoint, token, instancia, ativa, criado_em) VALUES ('cnx_wuz_d5', 'whatsapp_wuzapi', 'Wuzapi Marca Principal', 'mrc_principal', '120363888@g.us', 'https://wuz.exemplo.invalid', 'tok', '', 1, ?)").run(agora);
  db.prepare("INSERT OR REPLACE INTO grupos_auto (jid, nome, instancia, nichos, modo, desconto_min, ativo, criado_em) VALUES ('conexao:cnx_wuz_d5', 'Wuzapi Marca Principal', '', '', 'manual', 0, 1, ?)").run(agora);
  db.prepare(`
    INSERT OR REPLACE INTO ofertas (id, marca_id, titulo, loja, preco, url_original, url_afiliado, imagem_url, hash_dedup, status, criado_em)
    VALUES ('ofr_outra_m', 'mrc_outra', 'Oferta Outra Marca', 'amazon', 150, 'https://www.amazon.com.br/dp/B000000055', 'https://www.amazon.com.br/dp/B000000055?tag=outra-20', 'https://img.exemplo/d5.jpg', 'amazon:B000000055', 'aprovada', ?)
  `).run(agora);

  triarGrupo("conexao:cnx_wuz_d5");
  const est = db.prepare("SELECT status, motivo FROM grupo_esteira WHERE jid = 'conexao:cnx_wuz_d5' AND oferta_id = 'ofr_outra_m'").get();
  assert.equal(est?.status, "descartada");
  assert.match(est?.motivo || "", /outra marca/i);

  const rOutra = await dispararOfertaEmGrupos("ofr_outra_m", ["conexao:cnx_wuz_d5"]);
  assert.equal(rOutra?.enviados, 0);

  const rPropria = await dispararOfertaEmGrupos("ofr_d4", ["conexao:cnx_wuz_d5"]);
  assert.equal(rPropria?.enviados, 1);
});

test("D6: Busca automatica pausada para coleta, busca por termos e vigia de precos; intervalo atual mantido", async () => {
  salvarBuscaMin(5);
  assert.equal(lerBuscaMin(), 5);

  salvarConfigAutomacao({ ativo: false, coletar_rss: true, checar_monitores: true });
  const agora = new Date().toISOString();
  db.prepare("INSERT OR REPLACE INTO monitores_preco (id, titulo, url, loja, preco_atual, preco_alvo, menor_preco, ativo, status, ultimo_check, criado_em) VALUES ('mon_d6', 'SSD D6', 'https://www.amazon.com.br/dp/B000000066', 'amazon', 300, 250, 300, 1, 'monitorando', '', ?)").run(agora);

  chamadasRede.length = 0;
  const rsColeta = await rodadaDaColeta();
  await rodadaDosPrecos();
  const rBusca = await tickBuscaPorTermos();
  assert.deepEqual(rsColeta, []);
  assert.equal(rBusca, null);
  assert.equal(chamadasRede.length, 0);
});

test("D3 e D9: sem playwright-core/mercado-livre e sem chamadas externas ao projeto original", () => {
  assert.equal(fs.existsSync(path.join(process.cwd(), "src/lib/mercado-livre.ts")), false);
  assert.equal(fs.existsSync(path.join(process.cwd(), "src/lib/navegador-local.ts")), false);
  assert.equal(fs.existsSync(path.join(process.cwd(), "src/lib/comunidade.ts")), false);
  assert.equal(fs.existsSync(path.join(process.cwd(), "src/lib/ranking.ts")), false);

  const proibidos = ["raw.githubusercontent.com", "api.github.com", "img.shields.io", "mamaevireidev.com.br", "playwright-core"];
  function caminhar(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) caminhar(p);
      else if (/\.(ts|tsx|mjs|js)$/.test(ent.name)) {
        const txt = fs.readFileSync(p, "utf8");
        for (const proibido of proibidos) {
          assert.ok(!txt.includes(proibido), `referencia proibida (${proibido}) encontrada em ${p}`);
        }
      }
    }
  }
  caminhar(path.join(process.cwd(), "src/lib"));
  caminhar(path.join(process.cwd(), "src/app/api"));
});

test("D12 e retencao: #publi inicia legenda, @ usa marca configurada e motivoPedeNovoLink separa bloqueios de link", async () => {
  const { legendaCarrossel, legendaPost } = await import("../src/lib/legenda-feed.ts");
  const { modeloComIdentidade } = await import("../src/lib/arte-story.tsx");
  const { motivoPedeNovoLink, MSG_LISTA_OUTRO_PERFIL, MSG_LINK_AGREGADOR } = await import("../src/lib/motivos-link.ts");

  const capCar = legendaCarrossel("ACHADOS DO DIA", [{ titulo: "Fone Bluetooth", preco: 120, desconto_pct: 30, cupom: "" }], "");
  assert.ok(capCar.startsWith("#publi\n"), "carrossel deve iniciar com #publi");
  const capPost = legendaPost({ titulo: "Fone Bluetooth", preco: 120, desconto_pct: 30, cupom: "" }, "");
  assert.ok(capPost.startsWith("#publi\n"), "post deve iniciar com #publi");

  salvarConfigOperacao({ nome_vitrine: "Marca Exemplo", arroba_marca: "@pegaoferta" });
  assert.equal(modeloComIdentidade().arroba, "@marcaexemplo");

  assert.equal(motivoPedeNovoLink(MSG_LISTA_OUTRO_PERFIL), true);
  assert.equal(motivoPedeNovoLink(MSG_LINK_AGREGADOR), true);
  assert.equal(motivoPedeNovoLink("Bloqueada pela palavra excluída: capa"), false);
  assert.equal(motivoPedeNovoLink("Desconto abaixo do mínimo"), false);
});
