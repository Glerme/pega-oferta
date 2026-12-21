import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

process.env.PEGA_DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "pega-guia-"));
process.env.NEXT_PUBLIC_APP_URL = "https://painel-real.teste";
await registrar();

const { cadastrarDominio, listarDominios } = await import("../src/lib/dominios.ts");
const { GuiaDominios } = await import("../src/components/guia-dominios.tsx");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");

test("o guia é genérico mesmo com domínio cadastrado", () => {
  assert.ok(cadastrarDominio("links.dono-real.com.br"));
  const [dominio] = listarDominios();
  const html = renderToStaticMarkup(createElement(GuiaDominios));
  for (const real of [dominio.host, dominio.token, "dono-real", "painel-real.teste"]) assert.ok(!html.includes(real), `vazou ${real}`);
  for (const exemplo of ["painel.exemplo.com.br", "links.meudominio.com.br", "203.0.113.10"]) assert.ok(html.includes(exemplo));
  assert.ok(html.includes("EasyPanel") && html.includes("Registro.br"));
});
