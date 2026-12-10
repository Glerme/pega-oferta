// Rode com: npm test
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";

const dirTeste = fs.mkdtempSync(path.join(os.tmpdir(), "landing-"));
process.env.PEGA_DADOS_DIR = dirTeste;

// landing.ts importa "@/lib/x" sem extensão; este hook resolve para .ts só neste teste.
register(
  "data:text/javascript," +
    encodeURIComponent(`
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = ${JSON.stringify(path.resolve(import.meta.dirname, ".."))};
export async function resolve(spec, ctx, next) {
  let alvo = spec.startsWith("@/") ? raiz + "/src/" + spec.slice(2) : spec.startsWith(".") && ctx.parentURL?.startsWith("file:") ? new URL(spec, ctx.parentURL).pathname : null;
  if (alvo) for (const c of [alvo, alvo + ".ts"]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return next(pathToFileURL(c).href, ctx);
  return next(spec, ctx);
}`),
);

const { renderLanding, htmlOfertasLanding, ofertasRecentesLanding, comMetaPixel } = await import("../src/lib/landing.ts");
const { TEMPLATES_LANDING } = await import("../src/lib/landing-templates.ts");
const { salvarConfigOperacao, getDb } = await import("../src/lib/db.ts");

// Fecha o banco temporário e apaga só o diretório criado acima.
after(() => {
  getDb().close();
  fs.rmSync(dirTeste, { recursive: true, force: true });
});

const page = { whatsapp_ativo: 1, telegram_ativo: 0 };
// HTML já salvo no banco (antes do {{ofertas}} existir).
const salvo = TEMPLATES_LANDING[0].html.replace("{{ofertas}}", "");
const oferta = { nome: "Tênis <X>", preco: 55, preco_antigo: 113, desconto_pct: null, imagem_url: "https://img.exemplo/a.jpg" };

test("logo em data URI não vai para o HTML; usa a webp estática 60x60", () => {
  salvarConfigOperacao({ logo_data_url: "data:image/png;base64," + "A".repeat(500000) });
  const out = renderLanding(salvo, page, []);
  assert.ok(!out.includes("data:image"));
  assert.match(out, /<img class="logo" src="\/logos\/promo-ninja\.webp"[^>]*width="60" height="60"/);
  assert.ok(out.length < 10000, `HTML com ${out.length} bytes`);
});

test("logo HTTPS configurada também não substitui a webp estática", () => {
  salvarConfigOperacao({ logo_data_url: "https://cdn.exemplo/logo.png" });
  const out = renderLanding(salvo, page, []);
  assert.ok(!out.includes("cdn.exemplo"));
  assert.match(out, /<img class="logo" src="\/logos\/promo-ninja\.webp"/);
});

test("ofertas entram logo abaixo do CTA do WhatsApp no HTML salvo, escapadas e sem data URI", () => {
  const out = renderLanding(salvo, page, [oferta, { ...oferta, nome: "Copy", imagem_url: "data:image/png;base64,AAA" }]);
  const cta = out.indexOf("Entrar no Grupo do WhatsApp");
  const bloco = out.indexOf('class="po-ofertas"');
  assert.ok(cta > 0 && bloco > cta && bloco < out.indexOf('class="perks"'));
  assert.match(out, /<b>Tênis &lt;X&gt;<\/b><s>R\$\s113,00<\/s><strong>R\$\s55,00<\/strong><em>-51%<\/em>/);
  assert.match(out, /<b>Copy<\/b>/);
  assert.match(out, /src="https:\/\/img\.exemplo\/a\.jpg"[^>]*loading="lazy"/);
  assert.ok(!out.includes("data:"));
  assert.ok(!out.includes("{{ofertas}}"));
});

test("ofertas ficam fora do container .btns: Promo Ninja e Captação salvos", () => {
  for (const t of TEMPLATES_LANDING) {
    const out = renderLanding(t.html.replace("{{ofertas}}", ""), { whatsapp_ativo: 1, telegram_ativo: 1 }, [oferta]);
    const btns = out.indexOf('<div class="btns">');
    const fim = out.indexOf("</div>", btns);
    const bloco = out.indexOf('class="po-ofertas"');
    assert.ok(btns > 0 && bloco > fim, t.nome);
    assert.ok(out.startsWith("</div><style>", fim), t.nome); // bloco começa colado ao fim do .btns
    assert.equal(out.match(/po-ofertas"/g).length, 1, t.nome);
  }
});

test("sem container .btns, mantém o fallback logo após o CTA", () => {
  const out = renderLanding('<main>{{#whatsapp}}<a href="{{whatsapp_link}}">x</a>{{/whatsapp}}<p>fim</p></main>', page, [oferta]);
  assert.ok(out.indexOf("</a>") < out.indexOf("po-ofertas") && out.indexOf("po-ofertas") < out.indexOf("<p>fim"));
});

test("sem ofertas, placeholder some; {{ofertas}} explícito é respeitado", () => {
  assert.equal(htmlOfertasLanding([]), "");
  const out = renderLanding("<p>topo</p>{{ofertas}}{{#whatsapp}}<a href=\"{{whatsapp_link}}\">x</a>{{/whatsapp}}", page, [oferta]);
  assert.ok(out.indexOf("po-ofertas") < out.indexOf("/lp/ir/whatsapp"));
  assert.equal(out.match(/po-ofertas"/g).length, 1);
});

// Mesmo banco temporário: primeiro sem nome_produto (esquema base), depois com a coluna.
test("busca só enviadas reais com preço antigo maior, mais recentes primeiro, no máximo 2; sem nome_produto usa titulo", () => {
  const db = getDb();
  const ins = db.prepare("INSERT INTO ofertas (id,marca_id,titulo,loja,url_original,url_afiliado,preco,preco_antigo,status,exemplo,hash_dedup,criado_em,enviada_em) VALUES (?,?,?,'outra','','',?,?,?,?,?,?,?)");
  const linha = (id, status, exemplo, antigo, criado) => ins.run(id, "m", id, 10, antigo, status, exemplo, id, criado, null);
  linha("velha", "enviada", 0, 20, "2026-01-01");
  linha("nova", "enviada", 0, 20, "2026-01-03");
  linha("meio", "enviada", 0, 20, "2026-01-02");
  linha("exemplo", "enviada", 1, 20, "2026-01-09");
  linha("fila", "nova", 0, 20, "2026-01-09");
  linha("sem-antigo", "enviada", 0, null, "2026-01-09");
  assert.ok(!db.prepare("PRAGMA table_info(ofertas)").all().some((c) => c.name === "nome_produto"));
  assert.deepEqual(ofertasRecentesLanding().map((o) => o.nome), ["nova", "meio"]);
});

test("com nome_produto existente, usa o nome quando preenchido e cai para titulo quando vazio", () => {
  const db = getDb();
  db.exec("ALTER TABLE ofertas ADD COLUMN nome_produto TEXT NOT NULL DEFAULT ''"); // só no banco temporário do teste
  db.prepare("UPDATE ofertas SET nome_produto = 'Tênis Nike Revolution' WHERE id = 'nova'").run();
  db.prepare("UPDATE ofertas SET nome_produto = '   ' WHERE id = 'meio'").run();
  assert.deepEqual(ofertasRecentesLanding().map((o) => o.nome), ["Tênis Nike Revolution", "meio"]);
});

test("Meta Pixel entra uma vez no <head>, com Lead só no CTA do WhatsApp", () => {
  const out = comMetaPixel(renderLanding(salvo, { whatsapp_ativo: 1, telegram_ativo: 1 }, []));
  const head = out.slice(0, out.indexOf("</head>"));
  assert.equal(out.split("fbq('init','29885800564444230')").length, 2);
  assert.ok(head.includes("fbq('track','PageView')") && head.includes("tr?id=29885800564444230&amp;ev=PageView"));
  assert.ok(head.includes(`closest('a[href="/lp/ir/whatsapp"]')`) && !head.includes("/lp/ir/telegram"));
  assert.ok(out.length < 9000, `HTML com ${out.length} bytes`);
});
