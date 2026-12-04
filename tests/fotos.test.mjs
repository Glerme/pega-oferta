import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.PEGA_DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "fotos-"));
const { salvarFotoBase64, NOME_FOTO } = await import("../src/lib/fotos.ts");

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20, 1)]);

test("sem URL https publica nao guarda foto", () => {
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  assert.equal(salvarFotoBase64(jpeg.toString("base64")), "");
});

test("jpeg valido vira URL https e arquivo em dados/fotos", () => {
  process.env.NEXT_PUBLIC_APP_URL = "https://ofertas.exemplo.com/";
  const url = salvarFotoBase64(jpeg.toString("base64"));
  const nome = url.split("/").pop();
  assert.match(url, /^https:\/\/ofertas\.exemplo\.com\/fotos\/[a-f0-9]{40}\.jpg$/);
  assert.ok(NOME_FOTO.test(nome));
  assert.ok(fs.existsSync(path.join(process.env.PEGA_DADOS_DIR, "fotos", nome)));
});

test("conteudo que nao e imagem e recusado", () => {
  process.env.NEXT_PUBLIC_APP_URL = "https://ofertas.exemplo.com";
  assert.equal(salvarFotoBase64(Buffer.from("<html>oi</html>" + "x".repeat(30)).toString("base64")), "");
});

test("nome com caminho nao passa no filtro da rota", () => {
  assert.equal(NOME_FOTO.test("../../etc/passwd"), false);
});
