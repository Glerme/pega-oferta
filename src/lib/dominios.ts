import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { getDb } from "./db";
import { HOSTS_LOCAIS, urlDoPainel, urlPadraoDosLinks } from "./hosts";
import { prefixoTxt, VERIFICACAO_PENDENTE, verificarDominio, type VerificacaoDominio } from "./verificar-dominio";

const REVERIFICAR_MS = 5 * 60_000;
const pendentes = new Map<string, Promise<void>>();

type LinhaDominio = {
  host: string;
  token: string;
  pausado: number;
  verificado_em: string;
  verificacao: string;
};

function db() {
  const d = getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS dominios_links (
    host TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    pausado INTEGER NOT NULL DEFAULT 0,
    verificado_em TEXT NOT NULL DEFAULT '',
    verificacao TEXT NOT NULL DEFAULT ''
  )`);
  return d;
}

export function normalizarDominio(valor: string): string {
  const host = valor.trim().toLowerCase().replace(/\.$/, "");
  if (host.length + prefixoTxt.length > 253 || isIP(host) || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$/.test(host)) return "";
  if (/\.(localhost|local|internal|invalid|test|example|onion|arpa)$/.test(host)) return "";
  return host;
}

function ler(host: string): LinhaDominio | undefined {
  return db().prepare("SELECT * FROM dominios_links WHERE host = ?").get(host) as LinhaDominio | undefined;
}

function apresentar(linha: LinhaDominio) {
  const { host, token, pausado, verificacao, verificado_em } = linha;
  const etapas: VerificacaoDominio = verificacao ? JSON.parse(verificacao) : VERIFICACAO_PENDENTE;
  const estado = pausado ? "pausado"
    : etapas.https === "ok" ? "ativo"
    : verificado_em ? "indisponivel" : "pendente";
  return { host, token, estado, etapas, verificado_em } as const;
}

export function listarDominios() {
  return (db().prepare("SELECT * FROM dominios_links ORDER BY host").all() as LinhaDominio[]).map(apresentar);
}

export function cadastrarDominio(host: string) {
  if (!urlPadraoDosLinks() || host !== normalizarDominio(host) || !host ||
      host === urlDoPainel()?.hostname || HOSTS_LOCAIS.has(host)) return false;
  return db().prepare("INSERT INTO dominios_links (host, token) VALUES (?, ?) ON CONFLICT(host) DO NOTHING")
    .run(host, randomBytes(24).toString("base64url")).changes > 0;
}

export function tokenDoDominio(host: string): string | undefined {
  return ler(host)?.token;
}

export function dominioAtivo(host: string): boolean {
  const linha = ler(host);
  return Boolean(linha && apresentar(linha).estado === "ativo");
}

export function pausarDominio(host: string): boolean {
  return db().prepare("UPDATE dominios_links SET pausado = 1 WHERE host = ?").run(host).changes > 0;
}

export async function checarDominio(host: string, reativar = false): Promise<void> {
  const anterior = pendentes.get(host);
  if (anterior) {
    await anterior;
    if (!reativar || !ler(host)?.pausado) return;
  }
  const linha = ler(host);
  if (!linha || (linha.pausado && !reativar)) return;
  // Reativação explícita reinicia a saúde antes de checar. Uma pausa concorrente prevalece.
  if (linha.pausado) {
    db().prepare("UPDATE dominios_links SET pausado = 0, verificacao = '', verificado_em = '' WHERE host = ?").run(host);
  }
  const tarefa = (async () => {
    const resultado = await verificarDominio(host, linha.token);
    db().prepare("UPDATE dominios_links SET verificacao = ?, verificado_em = ? WHERE host = ? AND pausado = 0")
      .run(JSON.stringify(resultado), new Date().toISOString(), host);
  })();
  pendentes.set(host, tarefa);
  try {
    await tarefa;
  } finally {
    pendentes.delete(host);
  }
}

export async function origemDosLinksDoGrupo(host: string): Promise<string> {
  const padrao = urlPadraoDosLinks();
  if (!host || !padrao) return padrao;
  const linha = ler(host);
  if (!linha || linha.pausado || !linha.verificado_em) return padrao;
  if (Date.now() - Date.parse(linha.verificado_em) >= REVERIFICAR_MS) await checarDominio(host);
  return dominioAtivo(host) ? `https://${host}` : padrao;
}
