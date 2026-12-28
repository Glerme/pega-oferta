// Rode com: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), "utf8");

test("declaracao de Node >=22.19 em package.json, README e instaladores", () => {
  const pkg = JSON.parse(ler("package.json"));
  const lock = JSON.parse(ler("package-lock.json"));
  const waPkg = JSON.parse(ler("servicos/whatsapp/package.json"));
  const waLock = JSON.parse(ler("servicos/whatsapp/package-lock.json"));

  assert.equal(pkg.engines?.node, ">=22.19");
  assert.equal(lock.packages?.[""]?.engines?.node, ">=22.19");
  assert.equal(waPkg.engines?.node, ">=22.19");
  assert.equal(waLock.packages?.[""]?.engines?.node, ">=22.19");

  const readme = ler("README.md");
  assert.match(readme, /Node\.js 22\.19\+/);
  assert.doesNotMatch(readme, /22\.5/);

  const sh = ler("instalar.sh");
  assert.match(sh, /22\.19/);
  assert.doesNotMatch(sh, /22\.5/);

  const bat = ler("instalar.bat");
  assert.match(bat, /22\.19/);
  assert.doesNotMatch(bat, /22\.5/);
});

test("D3: ausencia de playwright-core, scripts de instalacao novos e login no Mercado Livre", () => {
  for (const rel of [
    "package.json",
    "package-lock.json",
    "servicos/whatsapp/package.json",
    "servicos/whatsapp/package-lock.json",
    "next.config.ts",
  ]) {
    assert.doesNotMatch(ler(rel), /playwright-core/i, rel);
  }

  const pkg = JSON.parse(ler("package.json"));
  for (const hook of ["preinstall", "install", "postinstall", "prepare"]) {
    assert.equal(pkg.scripts?.[hook], undefined, `sem script ${hook} em package.json`);
  }

  for (const proibido of [
    "src/lib/mercado-livre.ts",
    "src/lib/navegador-local.ts",
    "src/components/mercado-livre-foto.tsx",
  ]) {
    assert.equal(fs.existsSync(path.join(raiz, proibido)), false, proibido);
  }

  // A rota /api/afiliados/mercadolivre mantem apenas OAuth oficial (sem login por navegador)
  const rotaMl = ler("src/app/api/afiliados/mercadolivre/route.ts");
  assert.doesNotMatch(rotaMl, /playwright|mercado-livre|navegador|chrome/i);
});
