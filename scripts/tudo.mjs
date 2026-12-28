import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const filhos = [];
let encerrando = false;
const hora = () => new Date().toLocaleTimeString("pt-BR");
const NO_WINDOWS = process.platform === "win32";

/**
 * Sobe um servico e nao deixa ele ficar caido: morreu sozinho, volta em seguida (5s, 10s, 20s... ate 1 min; a espera zera
 * depois de 10 min de pe). Com `vivo`, tambem pergunta se ele responde: processo aberto e travado e derrubado e volta.
 */
function subir(nome, comando, args, cwd, vivo = "", quedas = 0) {
  const inicio = Date.now();
  // O node direto, sem npm no meio: derrubar o processo derruba ele mesmo, e nao so quem o abriu
  const proc = spawn(comando, args, { cwd, stdio: "inherit" });
  const vigia = vivo ? vigiar(nome, proc, vivo) : null;
  proc.on("error", (e) => console.log(`[${nome}] nao subiu: ${e.message}`));
  proc.on("close", (code, sinal) => {
    clearInterval(vigia);
    const i = filhos.indexOf(proc);
    if (i >= 0) filhos.splice(i, 1);
    console.log(`[${nome}] encerrado (codigo ${code ?? sinal ?? 0})`);
    if (encerrando) return;
    const seguidas = Date.now() - inicio > 10 * 60_000 ? 0 : quedas + 1;
    const espera = Math.min(60_000, 5_000 * 2 ** Math.max(0, seguidas - 1));
    console.log(`[${nome}] ${hora()} caiu; subindo de novo em ${espera / 1000}s...`);
    setTimeout(() => {
      if (!encerrando) subir(nome, comando, args, cwd, vivo, seguidas);
    }, espera);
  });
  filhos.push(proc);
}

/** Confere a cada 20s se o servico ainda responde. 6 vezes seguidas mudo (2 min) = travado. */
function vigiar(nome, proc, url) {
  let mudo = 0;
  let perguntando = false;
  const inicio = Date.now();
  return setInterval(async () => {
    if (encerrando || perguntando || Date.now() - inicio < 45_000) return;
    perguntando = true;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      mudo = r.status < 500 ? 0 : mudo + 1;
    } catch {
      mudo++;
    } finally {
      perguntando = false;
    }
    if (mudo < 6) return;
    mudo = 0;
    console.log(`[${nome}] ${hora()} parou de responder; reiniciando.`);
    proc.kill("SIGKILL");
  }, 20_000);
}

const raiz = process.cwd();
const waDir = path.join(raiz, "servicos", "whatsapp");
const PAINEL = `http://127.0.0.1:${process.env.PORT || 3000}/api/vivo`;
const ZAP = `http://127.0.0.1:${process.env.WHATSAPP_PORT || 4320}/status`;
/** So para mexer no codigo: recarrega sozinho, mas monta cada tela na hora do clique e fica bem mais lento. */
const desenvolvimento = process.argv.includes("--dev");
const modoProducao = process.argv.includes("--producao") || process.env.NODE_ENV === "production" || process.env.PEGA_PRODUCAO === "1";

/** A data mais nova entre os arquivos que entram na montagem. */
function maisNovo(alvo) {
  let info;
  try {
    info = fs.statSync(alvo);
  } catch {
    return 0;
  }
  if (!info.isDirectory()) return info.mtimeMs;
  return fs.readdirSync(alvo).reduce((m, nome) => Math.max(m, maisNovo(path.join(alvo, nome))), info.mtimeMs);
}

/** Monta o painel quando ainda nao foi montado ou quando o codigo mudou (atualizacao). Em producao ja montada, abre direto. */
function montarSePreciso() {
  const buildId = path.join(raiz, ".next", "BUILD_ID");
  if (modoProducao && fs.existsSync(buildId)) return true;
  const montado = maisNovo(buildId);
  const fontes = ["src", "public", "package-lock.json", "next.config.ts", "postcss.config.mjs", ".env", ".env.local", ".env.production"];
  if (montado && montado > Math.max(...fontes.map((f) => maisNovo(path.join(raiz, f))))) return true;
  console.log("[tudo] Preparando o painel (so na primeira vez e depois de atualizar; leva um ou dois minutos)...");
  const r = spawnSync("npm", ["run", "build"], { cwd: raiz, stdio: "inherit", shell: NO_WINDOWS });
  return r.status === 0;
}

const pronto = !desenvolvimento && montarSePreciso();
if (!desenvolvimento && !pronto) console.log("[tudo] Nao deu para preparar o painel. Subindo no modo de desenvolvimento, que e mais lento.");

// PEGA_HOST=0.0.0.0 no Docker: o proxy chega ao container por outra interface, nao por 127.0.0.1.
const hostWeb = process.env.PEGA_HOST || "127.0.0.1";
console.log(`[tudo] Subindo pega-oferta${pronto ? "" : " (desenvolvimento)"} em ${hostWeb}: painel + WhatsApp...`);
subir(
  "web",
  process.execPath,
  [path.join(raiz, "node_modules", "next", "dist", "bin", "next"), pronto ? "start" : "dev", "-H", hostWeb],
  raiz,
  pronto ? PAINEL : ""
);

// No Mac, o computador dormindo derruba o WhatsApp e para tudo. Enquanto o pega estiver rodando,
// o caffeinate impede o Mac de dormir sozinho (a tela ainda apaga). PEGA_DEIXAR_DORMIR=1 desliga.
if (process.platform === "darwin" && process.env.PEGA_DEIXAR_DORMIR !== "1") {
  const caf = spawn("caffeinate", ["-ims", "-w", String(process.pid)], { stdio: "ignore" });
  caf.on("error", () => {});
  caf.unref();
}

if (fs.existsSync(path.join(waDir, "node_modules"))) {
  subir("whatsapp", process.execPath, ["--import", "tsx", "src/index.ts"], waDir, ZAP);
} else {
  console.log("[tudo] servicos/whatsapp nao instalado. Rode: cd servicos/whatsapp && npm install");
}

// Busca, conferencia e envio rodam dentro do proprio painel (src/instrumentation-node.ts).

function encerrar() {
  encerrando = true;
  for (const p of filhos) {
    try {
      p.kill();
    } catch {
      /* ja encerrado */
    }
  }
  process.exit(0);
}

process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);
