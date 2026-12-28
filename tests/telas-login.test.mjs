// Telas do painel pedem login; vitrine, links, entrar, instalar e arquivos abrem para todos.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "pega-telas-"));
process.env.PEGA_DADOS_DIR = pasta;
process.env.NEXT_PUBLIC_APP_URL = "https://ofertas.pega.test";
await registrar();

const { getDb } = await import("../src/lib/db.ts");
const { criarContaInicial, estaInstalado } = await import("../src/lib/auth.ts");
const { middleware } = await import("../src/middleware.ts");
const { NextRequest } = await import("next/server.js");
const { default: InicioPage } = await import("../src/app/(painel)/page.tsx");

after(() => {
  getDb().close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

const raiz = fileURLToPath(new URL("../src/app/(painel)/", import.meta.url));
const arquivos = fs.readdirSync(raiz, { recursive: true }).filter((a) => /(^|\/)(page|layout|template|default)\.tsx$/.test(a));
const telas = arquivos.filter((a) => a.endsWith("page.tsx")).map((a) => `/${path.dirname(a)}`.replace(/\/\.$/, "/"));
const abrir = (rota, headers = {}) => middleware(new NextRequest(`https://ofertas.pega.test${rota}`, { headers: { host: "ofertas.pega.test", ...headers } }));
const passou = (r) => r.headers.get("x-middleware-next") === "1";
const destino = (r) => new URL(r.headers.get("location")).pathname;

/** Cookie no formato que o painel ja entrega hoje: sessoes abertas continuam valendo. */
function cookie(usuarioId) {
  const segredo = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = 'auth_secret'").get().valor;
  const hash = getDb().prepare("SELECT senha_hash FROM usuarios WHERE id = ?").get(usuarioId).senha_hash;
  const hmac = (v) => crypto.createHmac("sha256", segredo).update(v).digest("base64url");
  const corpo = Buffer.from(JSON.stringify({ uid: usuarioId, iat: Date.now(), sv: hmac(hash).slice(0, 16) })).toString("base64url");
  return `po_sessao=${corpo}.${hmac(corpo)}`;
}

test("sem conta criada, as telas levam para a primeira configuração", async () => {
  assert.equal(estaInstalado(), false);
  for (const tela of telas) assert.equal(destino(abrir(tela)), "/instalar", tela);
  await assert.rejects(InicioPage({ searchParams: Promise.resolve({}) }), (e) => /NEXT_REDIRECT.*\/instalar/.test(e.digest));
});

test("com conta criada, as telas pedem login e abrem para quem entrou", () => {
  assert.ok(
    telas.includes("/") &&
      telas.includes("/ofertas") &&
      telas.includes("/whatsapp") &&
      telas.includes("/telegram") &&
      telas.includes("/redes") &&
      telas.includes("/redes/contas") &&
      telas.includes("/landing")
  );
  const { id } = criarContaInicial({ nome: "Teste", operacao: "Teste", email: "teste@pega.test", senha: "senha-falsa" });
  abrir("/", { cookie: "po_sessao=a.b" }); // cria o segredo das sessoes
  const sessao = cookie(id);
  for (const tela of [...telas, "/tela-que-ainda-nao-existe"]) {
    for (const extra of [{}, { rsc: "1" }, { cookie: "po_sessao=a.b" }]) {
      const r = abrir(tela, extra);
      assert.equal(passou(r), false, tela);
      assert.equal(destino(r), "/entrar", tela);
    }
    assert.equal(passou(abrir(tela, { cookie: sessao })), true, tela);
  }
});

test("o que é público continua abrindo sem login", () => {
  for (const rota of ["/vitrine", "/bio", "/lp", "/lp/ir/whatsapp", "/lp/ir/telegram", "/l/abc1234", "/l/verificar", "/ir/oferta", "/fotos/a.jpg", "/entrar", "/entrar/campanha",
    "/instalar", "/instalar/whatsapp", "/termos", "/logos/amazon.svg", "/icon.svg", "/_next/static/chunks/a.js"]) {
    assert.equal(passou(abrir(rota)), true, rota);
  }
  for (const rota of ["/entrar-x", "/lpx", "/fotosx", "/_next/data/x/index.json"]) assert.equal(passou(abrir(rota)), false, rota);
});

test("tela do painel que roda no servidor começa por exigirLogin", () => {
  for (const arquivo of arquivos) {
    const fonte = fs.readFileSync(path.join(raiz, arquivo), "utf8");
    if (/^\s*["']use client["']/.test(fonte)) continue;
    assert.match(fonte, /export default async function \w+\([\s\S]*?\) \{\n  await exigirLogin\(\);\n/, arquivo);
  }
});

test("depois de entrar ou criar a conta, a próxima tela carrega a página inteira", () => {
  const pares = [
    ["entrar", "/", "src/components/comeco/entrar.tsx"],
    ["instalar", "/instalar/whatsapp", "src/components/comeco/conta.tsx"],
  ];
  for (const [arquivo, destino, componente] of pares) {
    const pagina = fs.readFileSync(path.join(raiz, "..", arquivo, "page.tsx"), "utf8");
    const cliente = fs.readFileSync(path.join(process.cwd(), componente), "utf8");
    assert.ok(cliente.includes(`window.location.assign("${destino}")`), arquivo);
    assert.ok(pagina.includes(`redirect(`) && pagina.includes(`"${destino}"`), arquivo);
    // Pelo router só vai quem ainda não tem acesso
    for (const [, para] of `${pagina}\n${cliente}`.matchAll(/router\.(?:push|replace)\((.*?)\);/g)) {
      assert.match(para, /^"\/(entrar|instalar)"$/, arquivo);
    }
  }
});

test("na primeira configuracao, Pular por agora usa link comum (<a>)", () => {
  const fonte = fs.readFileSync(path.join(raiz, "..", "instalar", "page.tsx"), "utf8");
  assert.match(fonte, /<a\s+href="\/"[^>]*>\s*Pular por agora\s*<\/a>/);
  assert.doesNotMatch(fonte, /<Link\s+href="\/"[^>]*>\s*Pular por agora\s*<\/Link>/);
});
