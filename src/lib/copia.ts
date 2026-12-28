import fs from "node:fs";
import path from "node:path";
import * as sqlite from "node:sqlite";
import { getDb, pastaDados } from "./db";

// Uma copia do banco por dia, guardando as ultimas 7. Se o banco estragar, o painel abre com a mais nova que presta.

const GUARDA = 7;
export const pastaDasCopias = () => path.join(pastaDados(), "copias");
const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export async function copiaDoDia(): Promise<string | null> {
  const pasta = pastaDasCopias();
  const destino = path.join(pasta, `pega-oferta-${hoje()}.db`);
  if (fs.existsSync(destino)) return null;
  fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
  // So ganha o nome certo depois de pronta: copia pela metade nunca vira a copia do dia
  const meia = `${destino}.meia`;
  fs.rmSync(meia, { force: true });
  const { backup } = sqlite as unknown as { backup?: (db: unknown, para: string) => Promise<number> };
  if (backup) await backup(getDb(), meia);
  else getDb().prepare("VACUUM INTO ?").run(meia);
  if (process.platform !== "win32") fs.chmodSync(meia, 0o600);
  fs.renameSync(meia, destino);
  const velhas = fs.readdirSync(pasta).filter((f) => /^pega-oferta-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -GUARDA);
  for (const f of velhas) fs.rmSync(path.join(pasta, f), { force: true });
  return destino;
}
