import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

process.env.PEGA_DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "arte-render-"));
await registrar();
const { gerarArteStory, validarModelo } = await import("../src/lib/arte-story.tsx");

// Sem foto (imagem_url vazia): nao sai para a rede
const oferta = { titulo: "Fone Bluetooth com cancelamento de ruído", loja: "amazon", preco: 99.9, preco_antigo: 199.9, desconto_pct: 50, cupom: "PEGA10", imagem_url: "" };

test("layout cartao antigo continua gerando o story em JPEG 1080x1920", async () => {
  const r = validarModelo({ layout: "cartao", tema: "escuro", cor: "#e11d48", arroba: "@loja" });
  assert.ok("modelo" in r);
  const jpeg = await gerarArteStory(oferta, r.modelo);
  assert.deepEqual([...jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  const sharp = (await import("sharp")).default;
  const { width, height } = await sharp(jpeg).metadata();
  assert.deepEqual([width, height], [1080, 1920]);
});

test("layout Achado: story em JPEG e post de 3 achados em PNG 1080x1350", async () => {
  const sharp = (await import("sharp")).default;
  const { MODELO_PADRAO } = await import("../src/lib/arte-story.tsx");
  const jpeg = await gerarArteStory({ ...oferta, id: "o1" }, { ...MODELO_PADRAO, layout: "achado" });
  assert.deepEqual([(await sharp(jpeg).metadata()).format, (await sharp(jpeg).metadata()).height], ["jpeg", 1920]);

  const { gerarArteAchado } = await import("../src/lib/arte-achado.tsx");
  const { TEMAS_INICIAIS } = await import("../src/lib/arte-temas.ts");
  const png = await gerarArteAchado({ ofertas: [oferta, oferta, oferta], formato: "story", modelo: MODELO_PADRAO, tema: TEMAS_INICIAIS.temas[0], categoria: "bora", numero: 1 });
  const m = await sharp(png).metadata();
  assert.deepEqual([m.format, m.width, m.height], ["png", 1080, 1350]);
});

test("sem logo e @ no modelo, a arte baixada usa os de Configuracoes", async () => {
  const { getDb } = await import("../src/lib/db.ts");
  const { modeloComIdentidade } = await import("../src/lib/arte-story.tsx");
  const salvar = getDb().prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor");
  salvar.run("arroba_marca", "minhaloja");
  salvar.run("logo_data_url", "data:image/png;base64,iVBORw0KGgo=");
  const m = modeloComIdentidade();
  assert.equal(m.arroba, "@minhaloja");
  assert.equal(m.logo, "data:image/png;base64,iVBORw0KGgo=");
  salvar.run("logo_data_url", "javascript:alert(1)");
  assert.equal(modeloComIdentidade().logo, "");
});

test("modo lembrete: story com a area do adesivo de link e story fixo do grupo, ambos JPEG 1080x1920", async () => {
  const sharp = (await import("sharp")).default;
  const { MODELO_PADRAO, gerarArteGrupo } = await import("../src/lib/arte-story.tsx");
  for (const layout of ["achado", "cartao", "vitrine", "etiqueta"]) {
    const modelo = { ...MODELO_PADRAO, layout };
    const normal = await gerarArteStory({ ...oferta, id: "s1" }, modelo);
    const comSticker = await gerarArteStory({ ...oferta, id: "s1" }, modelo, { sticker: true });
    const m = await sharp(comSticker).metadata();
    assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1080, 1920], layout);
    assert.notDeepEqual(comSticker, normal, `${layout}: a area do adesivo muda a arte`);
  }
  const grupo = await sharp(await gerarArteGrupo()).metadata();
  assert.deepEqual([grupo.format, grupo.width, grupo.height], ["jpeg", 1080, 1920]);
});
