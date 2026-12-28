// Contrato da tela /landing, navegação, cena, editor 2.0 e atalho em Convites.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

await registrar();

const raiz = path.resolve(import.meta.dirname, "..");
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), "utf8");

test("next.config.ts não redireciona mais /landing para /cascata", async () => {
  const { default: nextConfig } = await import("../next.config.ts");
  const redirects = await nextConfig.redirects();
  assert.equal(
    redirects.some((r) => r.source === "/landing"),
    false,
    "redirect de /landing deve ser removido",
  );
});

test("menu lateral inclui Landing Page (/landing) entre Vendas e Sua IA", async () => {
  const { MENU, telaDe, nomeDaTela } = await import("../src/components/layout/telas.ts");
  const idxVendas = MENU.findIndex((m) => m.href === "/rastreamento");
  const idxLanding = MENU.findIndex((m) => m.href === "/landing");
  const idxIa = MENU.findIndex((m) => m.href === "/ia");

  assert.ok(idxVendas >= 0, "Vendas deve existir no menu");
  assert.equal(idxLanding, idxVendas + 1, "Landing Page deve ficar logo abaixo de Vendas");
  assert.equal(idxIa, idxLanding + 1, "Sua IA deve ficar logo abaixo de Landing Page");
  assert.equal(MENU[idxLanding].nome, "Landing Page");
  assert.equal(telaDe("/landing")?.href, "/landing");
  assert.equal(nomeDaTela("/landing"), "Landing Page");
});

test("CENAS possui cena editorial registrada para /landing", () => {
  const cenasFonte = ler("src/components/galpao/cenas.tsx");
  assert.match(cenasFonte, /"\/landing":\s*\{[\s\S]*?\besq:/);
  assert.match(cenasFonte, /"\/landing":\s*\{[\s\S]*?\bdir:/);
});

test("telas e componentes de /landing não usam window.confirm nem token quebrado bg-acao", () => {
  const arquivos = [
    "src/app/(painel)/landing/page.tsx",
    "src/components/landing-painel.tsx",
    "src/components/landing-editor.tsx",
    "src/components/convites.tsx",
  ];
  for (const rel of arquivos) {
    const fonte = ler(rel);
    assert.doesNotMatch(fonte, /\b(?:window\.)?confirm\s*\(/, `${rel} não deve usar confirm() nativo`);
    assert.doesNotMatch(fonte, /\bbg-acao\b|\bacao-forte\b/, `${rel} não deve usar token quebrado bg-acao/acao-forte`);
  }
});

test("LandingEditor usa padrão 2.0 (chapa, Chave, editor-pecas, {{ofertas}}, troca e sandbox seguro)", () => {
  const fonte = ler("src/components/landing-editor.tsx");
  assert.doesNotMatch(fonte, /type="checkbox"/, "não deve usar checkbox cru");
  assert.doesNotMatch(fonte, /\bclassName="[^"]*\bcaixa\b/, "não deve usar classe legada .caixa");
  assert.match(fonte, /<Chave\b/);
  assert.match(fonte, /\{\{ofertas\}\}/);
  assert.match(fonte, /editor-pecas/);
  assert.match(fonte, /fn-bot is-forte/);
  assert.match(fonte, /fn-bot is-perigo/);
  assert.match(fonte, /sandbox="allow-scripts"/);
  assert.doesNotMatch(fonte, /sandbox="[^"]*allow-same-origin/);
  assert.match(fonte, /innerWidth < 768[\s\S]*?"celular"/);
});

test("Convites simplificado não embute LandingEditor e aponta para /landing", () => {
  const fonte = ler("src/components/convites.tsx");
  assert.doesNotMatch(fonte, /LandingEditor/);
  assert.match(fonte, /href="\/landing"/);
  assert.match(fonte, /Gerenciar em Landing Page/);
});

test("telas.css define os selos .lp-selo e .lp-selo.is-ativa", () => {
  const css = ler("src/app/telas.css");
  assert.match(css, /\.lp-selo\s*\{/);
  assert.match(css, /\.lp-selo\.is-ativa\s*\{/);
});
