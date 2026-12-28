/**
 * Link proprio: link curto no endereco da pessoa (oferta.seudominio.com/l/abc123) que conta
 * o clique e manda para a loja. So funciona se esse endereco abre na internet (Cloudflare
 * Tunnel ou VPS). A Amazon nunca passa por aqui.
 */
import crypto from "node:crypto";
import { getDb } from "./db";
import { fetchSeguro } from "./rede-segura";
import { destinoAfiliadoValido, destinoHistoricoValido } from "./destino-link";
import { LOJAS_LINK_PROPRIO, lojaDoLink, normalizarUrlPublica, type LojaLinkProprio } from "./rastreio-link";

export type ModoLinkProprio = "nenhum" | "tunel" | "vps";

export interface ConfigLinkProprio {
  modo: ModoLinkProprio;
  url: string;
  lojas: LojaLinkProprio[];
  /** Ultimo teste do endereco: quando e se abriu. */
  testado_em: string;
  teste_ok: boolean;
}

const PADRAO: ConfigLinkProprio = { modo: "nenhum", url: "", lojas: ["shopee", "aliexpress"], testado_em: "", teste_ok: false };
/** Codigo do link na bio (as visitas da pagina ficam na mesma tabela de cliques). */
export const CODIGO_BIO = "@bio";
export const JID_BIO = "bio";

let pronto: unknown = null;
export function prepararLinks() {
  return db();
}
function db() {
  const d = getDb();
  if (pronto !== d) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS links_curtos (
        codigo TEXT PRIMARY KEY,
        oferta_id TEXT NOT NULL,
        jid TEXT NOT NULL,
        url TEXT NOT NULL,
        criado_em TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_links_oferta_jid ON links_curtos(oferta_id, jid);
      CREATE TABLE IF NOT EXISTS links_curtos_hosts (
        codigo TEXT NOT NULL REFERENCES links_curtos(codigo),
        host TEXT NOT NULL,
        PRIMARY KEY (codigo, host)
      );
      CREATE TABLE IF NOT EXISTS cliques (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        codigo TEXT NOT NULL,
        criado_em TEXT NOT NULL,
        aparelho TEXT NOT NULL DEFAULT '',
        visitante TEXT NOT NULL DEFAULT '',
        unico INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS idx_cliques_data ON cliques(criado_em);
      CREATE INDEX IF NOT EXISTS idx_cliques_codigo ON cliques(codigo, visitante);
    `);
    pronto = d;
  }
  return d;
}

export function lerLinkProprio(): ConfigLinkProprio {
  const v = (db().prepare("SELECT valor FROM configuracoes WHERE chave = 'link_proprio'").get() as { valor: string } | undefined)?.valor;
  if (!v) return { ...PADRAO };
  try {
    const c = JSON.parse(v) as Partial<ConfigLinkProprio>;
    return {
      modo: c.modo === "tunel" || c.modo === "vps" ? c.modo : "nenhum",
      url: normalizarUrlPublica(c.url || ""),
      lojas: (c.lojas || []).filter((l): l is LojaLinkProprio => (LOJAS_LINK_PROPRIO as readonly string[]).includes(l)),
      testado_em: c.testado_em || "",
      teste_ok: Boolean(c.teste_ok),
    };
  } catch {
    return { ...PADRAO };
  }
}

function gravar(c: ConfigLinkProprio) {
  db()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES ('link_proprio', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(JSON.stringify(c));
}

export function salvarLinkProprio(dados: { modo?: string; url?: string; lojas?: string[] }): string | null {
  const atual = lerLinkProprio();
  const modo: ModoLinkProprio = dados.modo === "tunel" || dados.modo === "vps" ? dados.modo : "nenhum";
  const url = dados.url !== undefined ? normalizarUrlPublica(dados.url) : atual.url;
  if (modo !== "nenhum" && !url) return "Informe o endereço público (ex.: https://oferta.seudominio.com). Endereço local (localhost, 127.0.0.1) não abre fora do seu computador.";
  const lojas = (dados.lojas ?? atual.lojas).filter((l): l is LojaLinkProprio => (LOJAS_LINK_PROPRIO as readonly string[]).includes(l));
  const mudouEndereco = url !== atual.url;
  gravar({ modo, url, lojas, testado_em: mudouEndereco ? "" : atual.testado_em, teste_ok: mudouEndereco ? false : atual.teste_ok });
  return null;
}

/** Abre o endereco publico de fora para dentro: se responder, o link curto vai funcionar para quem clica. */
export async function testarLinkProprio(): Promise<{ ok: boolean; detalhe: string }> {
  const c = lerLinkProprio();
  if (c.modo === "nenhum" || !c.url) return { ok: false, detalhe: "Escolha o Cloudflare Tunnel ou a VPS e informe o endereço." };
  let r: { ok: boolean; detalhe: string };
  try {
    const res = await fetchSeguro(`${c.url}/l/ping`, { signal: AbortSignal.timeout(10_000), redirect: "manual", cache: "no-store" });
    const texto = (await res.text().catch(() => "")).trim();
    r =
      texto === "pega-ok"
        ? { ok: true, detalhe: "O endereço abre na internet e chega no seu pega." }
        : { ok: false, detalhe: `O endereço respondeu ${res.status}, mas não é o seu pega. Confira se o túnel ou o proxy apontam para a porta do painel.` };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    r = { ok: false, detalhe: /timeout|abort/i.test(msg) ? "O endereço não respondeu em 10 segundos. O túnel está ligado?" : "Não deu para abrir o endereço. Confira o domínio e se o túnel está ligado." };
  }
  gravar({ ...c, testado_em: new Date().toISOString(), teste_ok: r.ok });
  return r;
}

export function linkProprioAtivo(c = lerLinkProprio()): boolean {
  return c.modo !== "nenhum" && Boolean(c.url) && c.teste_ok;
}

function novoCodigo(): string {
  const letras = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.randomBytes(7);
  return Array.from(b, (x) => letras[x % letras.length]).join("");
}

/** O mesmo link curto para a mesma oferta no mesmo canal (repetir o envio nao espalha codigos). */
export function codigoPara(ofertaId: string, jid: string, url: string, host = ""): string {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const anterior = d.prepare("SELECT codigo FROM links_curtos WHERE oferta_id = ? AND jid = ?").get(ofertaId, jid) as
      | { codigo: string }
      | undefined;
    let codigo = anterior?.codigo;
    if (codigo) {
      // Mantém os endereços já publicados, inclusive no host global legado.
      d.prepare(`INSERT OR IGNORE INTO links_curtos_hosts
        SELECT ?, '' WHERE NOT EXISTS (SELECT 1 FROM links_curtos_hosts WHERE codigo = ?)`).run(codigo, codigo);
      d.prepare("UPDATE links_curtos SET url = ? WHERE codigo = ? AND url != ?").run(url, codigo, url);
    } else {
      const inserir = d.prepare(`INSERT INTO links_curtos (codigo, oferta_id, jid, url, criado_em)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(codigo) DO NOTHING`);
      for (let i = 0; i < 5; i++) {
        const candidato = novoCodigo();
        if (inserir.run(candidato, ofertaId, jid, url, new Date().toISOString()).changes) {
          codigo = candidato;
          break;
        }
      }
    }
    if (!codigo) throw new Error("Não deu para criar o link curto.");
    d.prepare("INSERT OR IGNORE INTO links_curtos_hosts (codigo, host) VALUES (?, ?)").run(codigo, host);
    d.exec("COMMIT");
    return codigo;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

/**
 * Troca o link da loja pelo link curto quando o link proprio esta ligado e testado e a loja
 * esta marcada. Amazon e loja desconhecida passam direto.
 */
export function encurtarSeLigado(ofertaId: string, jid: string, url: string): string {
  const c = lerLinkProprio();
  if (!linkProprioAtivo(c)) return url;
  const loja = lojaDoLink(url);
  if (!loja || loja === "amazon" || !c.lojas.includes(loja) || !destinoAfiliadoValido(url)) return url;
  try {
    return `${c.url}/l/${codigoPara(ofertaId, jid, url)}`;
  } catch {
    return url;
  }
}

export function encurtarParaGrupo(ofertaId: string, jid: string, url: string, origem: string): string {
  if (!origem || lojaDoLink(url) === "amazon" || !destinoAfiliadoValido(url)) return url;
  try {
    return `${origem}/l/${codigoPara(ofertaId, jid, url, new URL(origem).hostname)}`;
  } catch {
    return url;
  }
}

export function destinoDoCodigo(codigo: string, host: string, ehPadrao: boolean, ehLegado: boolean): string | null {
  const linha = db().prepare(`
    SELECT url FROM links_curtos WHERE codigo = ? AND (
      ? = 1 OR EXISTS (SELECT 1 FROM links_curtos_hosts WHERE codigo = ? AND host = ?) OR
      (? = 1 AND (EXISTS (SELECT 1 FROM links_curtos_hosts WHERE codigo = ? AND host = '') OR
       NOT EXISTS (SELECT 1 FROM links_curtos_hosts WHERE codigo = ?)))
    )
  `).get(codigo, Number(ehPadrao), codigo, host, Number(ehLegado), codigo, codigo) as { url: string } | undefined;
  return linha && destinoHistoricoValido(linha.url) ? linha.url : null;
}

/** Visitante = hash do IP + navegador com um sal do dia: conta unicos sem guardar IP. */
function visitanteDe(ip: string, ua: string): string {
  const dia = new Date().toISOString().slice(0, 10);
  return crypto.createHash("sha256").update(`${dia}|${ip}|${ua}`).digest("base64url").slice(0, 16);
}

// Rota publica: sem limite, um robo enchia o banco de cliques. Grava no maximo 600 por minuto
// (bem acima de qualquer canal real) e ignora o mesmo visitante repetindo em menos de 30 s.
let janelaInicio = 0;
let gravadosNaJanela = 0;
const ultimoDoVisitante = new Map<string, number>();

export function registrarClique(codigo: string, ip: string, ua: string, aparelho: string) {
  const agoraMs = Date.now();
  if (agoraMs - janelaInicio > 60_000) {
    janelaInicio = agoraMs;
    gravadosNaJanela = 0;
    if (ultimoDoVisitante.size > 50_000) ultimoDoVisitante.clear();
  }
  if (gravadosNaJanela >= 600) return;
  const d = db();
  const visitante = visitanteDe(ip, ua);
  const chaveRepeticao = `${codigo}|${visitante}`;
  if (agoraMs - (ultimoDoVisitante.get(chaveRepeticao) || 0) < 30_000) return;
  ultimoDoVisitante.set(chaveRepeticao, agoraMs);
  gravadosNaJanela++;
  const desde = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const repetido = d.prepare("SELECT 1 FROM cliques WHERE codigo = ? AND visitante = ? AND criado_em >= ? LIMIT 1").get(codigo, visitante, desde);
  d.prepare("INSERT INTO cliques (codigo, criado_em, aparelho, visitante, unico) VALUES (?, ?, ?, ?, ?)").run(
    codigo,
    new Date().toISOString(),
    aparelho,
    visitante,
    repetido ? 0 : 1
  );
}

export interface CliqueComCanal {
  codigo: string;
  criado_em: string;
  aparelho: string;
  unico: number;
  jid: string;
  oferta_id: string;
}

export function cliquesDesde(desde: string): CliqueComCanal[] {
  return db()
    .prepare(
      `SELECT c.codigo, c.criado_em, c.aparelho, c.unico,
              COALESCE(l.jid, CASE WHEN c.codigo = '${CODIGO_BIO}' THEN '${JID_BIO}' ELSE '' END) AS jid,
              COALESCE(l.oferta_id, '') AS oferta_id
       FROM cliques c LEFT JOIN links_curtos l ON l.codigo = c.codigo
       WHERE c.criado_em >= ? ORDER BY c.criado_em DESC LIMIT 200000`
    )
    .all(desde) as unknown as CliqueComCanal[];
}

/** Quarto de hora em UTC ("2026-12-26T08:3"): pequeno o bastante para qualquer fuso, grande para nao ler clique a clique. */
export const QUARTO = (coluna: string) => `substr(${coluna}, 1, 14) || (CAST(substr(${coluna}, 15, 2) AS INTEGER) / 15)`;

/** Conta os cliques de uma oferta desde uma data (de um canal so, se vier o jid). */
export function contadorDeCliques(desde: string, jid?: string): (ofertaId: string) => number {
  const contar = db().prepare(
    `SELECT COUNT(*) AS n FROM links_curtos l JOIN cliques c ON c.codigo = l.codigo WHERE l.oferta_id = ? AND c.criado_em >= ?${jid ? " AND l.jid = ?" : ""}`
  );
  return (ofertaId) => (contar.get(...(jid ? [ofertaId, desde, jid] : [ofertaId, desde])) as { n: number }).n;
}

/** Tudo de clique que a tela de Vendas mostra, ja somado pelo banco. O + em codigo obriga a comecar pela data. */
export function resumoDeCliques(desde: string) {
  const d = db();
  const porOfertaECanal = d
    .prepare(
      `SELECT COALESCE(l.jid, '') AS jid, COALESCE(l.oferta_id, '') AS oferta_id, SUM(c.n) AS total, SUM(c.u) AS unicos, SUM(c.cel) AS celular, MAX(c.ultimo) AS ultimo
       FROM (SELECT codigo, COUNT(*) AS n, SUM(unico) AS u, SUM(aparelho = 'celular') AS cel, MAX(criado_em) AS ultimo
             FROM cliques WHERE criado_em >= ? AND codigo != '${CODIGO_BIO}' GROUP BY +codigo) c
       LEFT JOIN links_curtos l ON l.codigo = c.codigo GROUP BY 1, 2 ORDER BY ultimo DESC`
    )
    .all(desde) as Array<{ jid: string; oferta_id: string; total: number; unicos: number; celular: number; ultimo: string }>;
  const bio = (d.prepare(`SELECT COUNT(*) AS n FROM cliques WHERE codigo = '${CODIGO_BIO}' AND criado_em >= ?`).get(desde) as { n: number }).n;
  const porQuarto = d
    .prepare(`SELECT ${QUARTO("criado_em")} AS quarto, COUNT(*) AS n FROM cliques WHERE criado_em >= ? AND codigo != '${CODIGO_BIO}' GROUP BY 1`)
    .all(desde) as Array<{ quarto: string; n: number }>;
  const ultimaHora = d
    .prepare(`SELECT criado_em FROM cliques WHERE criado_em >= ? AND codigo != '${CODIGO_BIO}' ORDER BY criado_em DESC`)
    .all(new Date(Date.now() - 3_600_000).toISOString()) as Array<{ criado_em: string }>;
  const ultimo =
    (d.prepare(`SELECT criado_em FROM cliques WHERE criado_em >= ? AND codigo != '${CODIGO_BIO}' ORDER BY criado_em DESC LIMIT 1`).get(desde) as
      | { criado_em: string }
      | undefined)?.criado_em || "";
  return { porOfertaECanal, bio, porQuarto, ultimaHora, ultimo };
}
