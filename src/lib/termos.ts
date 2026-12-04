import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db";

/** Mude quando o TERMOS.md mudar: todo mundo e convidado a aceitar de novo. */
export const TERMOS_VERSAO = "2026-11-29";

function ler(chave: string): string | undefined {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as
    | { valor: string }
    | undefined;
  return row?.valor;
}

function gravar(chave: string, valor: string) {
  getDb()
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
    )
    .run(chave, valor);
}

export function termosAceitos(): boolean {
  return ler("termos_versao_aceita") === TERMOS_VERSAO;
}

export function registrarAceiteTermos() {
  gravar("termos_versao_aceita", TERMOS_VERSAO);
  gravar("termos_aceitos_em", new Date().toISOString());
}

export function lerTermosMarkdown(): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), "TERMOS.md"), "utf8");
  } catch {
    return "# Termos de uso\n\nO arquivo TERMOS.md nao foi encontrado na pasta do pega-oferta.";
  }
}

// ---------- Fontes de sites de terceiros (agregadores) ----------

const AGREGADORES = /(^|\.)(promobit\.com\.br|pechinchou\.com\.br)$/i;

export function ehFonteDeTerceiro(url: string | null | undefined): boolean {
  try {
    return AGREGADORES.test(new URL(url || "").hostname);
  } catch {
    return false;
  }
}

/**
 * Fontes de terceiros so coletam se o usuario ligou, assumindo a responsabilidade.
 * Instalacao nova: desligado. Quem ja usava antes desta versao: continua ligado
 * (e aceita os termos novos ao abrir o painel).
 */
export function fontesTerceirosLiberadas(): boolean {
  const valor = ler("fontes_terceiros_liberadas");
  if (valor !== undefined) return valor === "true";
  const jaUsava = getDb()
    .prepare(
      "SELECT 1 FROM fontes WHERE (url LIKE '%promobit.com.br%' OR url LIKE '%pechinchou.com.br%') AND ultima_coleta IS NOT NULL LIMIT 1"
    )
    .get();
  gravar("fontes_terceiros_liberadas", jaUsava ? "true" : "false");
  return Boolean(jaUsava);
}

export function definirFontesTerceiros(liberar: boolean) {
  gravar("fontes_terceiros_liberadas", liberar ? "true" : "false");
  gravar("fontes_terceiros_decidido_em", new Date().toISOString());
}
