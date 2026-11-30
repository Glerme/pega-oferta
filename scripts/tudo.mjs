import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Segredo das chamadas internas (coletor -> API); os filhos herdam pelo env
process.env.PEGA_OFERTA_INTERNO ||= crypto.randomBytes(24).toString("hex");

const filhos = [];

function subir(nome, comando, args, cwd) {
  const proc = spawn(comando, args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  proc.on("exit", (code) => {
    console.log(`[${nome}] encerrado (codigo ${code ?? 0})`);
  });
  filhos.push(proc);
}

const raiz = process.cwd();
const waDir = path.join(raiz, "servicos", "whatsapp");
const appUrl = (process.env.APP_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");

console.log("[tudo] Subindo pega-oferta (Web + WhatsApp QR + Coletor 20s + Piloto Automatico)...");
// Em producao (Docker ja roda npm run build) usa next start: o next dev compila sob demanda e quebra com o coletor batendo no boot
subir("web", "npm", ["run", process.env.NODE_ENV === "production" ? "start" : "dev"], raiz);

if (fs.existsSync(path.join(waDir, "node_modules"))) {
  subir("whatsapp", "npm", ["start"], waDir);
} else {
  console.log("[tudo] servicos/whatsapp nao instalado. Rode: cd servicos/whatsapp && npm install");
}

// Coletor continuo de todas as fontes ativas a cada 20 segundos (sem duplicar)
let coletandoFontes = false;
async function rodarColetorContinuo() {
  if (coletandoFontes) return;
  coletandoFontes = true;
  try {
    const res = await fetch(`${appUrl}/api/fontes/coletar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-pega-interno": process.env.PEGA_OFERTA_INTERNO },
      body: JSON.stringify({ automatico: true }),
    });
    if (!res.ok) return;
    const out = await res.json().catch(() => ({}));
    if (out?.novas > 0) {
      console.log(`[coletor-20s] +${out.novas} novas ofertas (${out.duplicadas || 0} duplicadas barradas)`);
    }
  } catch {
    /* servidor ainda subindo */
  } finally {
    coletandoFontes = false;
  }
}

const inicioColetor = setTimeout(() => {
  rodarColetorContinuo();
}, 6_000);

const timerColetor = setInterval(() => {
  rodarColetorContinuo();
}, 20_000);

// O Piloto Automatico agora roda dentro do proprio servidor (src/instrumentation.ts).

function encerrar() {
  clearTimeout(inicioColetor);
  clearInterval(timerColetor);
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