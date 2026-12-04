// Recuperar acesso ao painel quando a senha foi esquecida.
// Roda SO no computador/servidor onde o pega-oferta esta instalado: npm run resetar-conta
// Apaga apenas o login. Tags, conexoes, ofertas e WhatsApp continuam salvos.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { DatabaseSync } from "node:sqlite";

const dbPath = path.join(process.env.PEGA_DADOS_DIR || path.join(process.cwd(), "dados"), "pega-oferta.db");
if (!fs.existsSync(dbPath)) {
  console.error(`Banco nao encontrado em ${dbPath}. Rode este comando na pasta do pega-oferta.`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
const usuarios = db.prepare("SELECT email FROM usuarios").all();
if (usuarios.length === 0) {
  console.log("Nao ha conta cadastrada. Abra o painel em /instalar para criar uma.");
  process.exit(0);
}

console.log(`Conta(s) encontrada(s): ${usuarios.map((u) => u.email).join(", ")}`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const resposta = (await rl.question('Apagar o login e criar outro em /instalar? Digite "sim": ')).trim().toLowerCase();
rl.close();
if (resposta !== "sim") {
  console.log("Cancelado. Nada foi alterado.");
  process.exit(0);
}

db.prepare("DELETE FROM usuarios").run();
// Troca a chave das sessoes: quem estava logado (em qualquer navegador) sai.
db.prepare("DELETE FROM configuracoes WHERE chave = 'auth_secret'").run();
console.log("Pronto. Abra o painel em /instalar e crie a nova conta.");
