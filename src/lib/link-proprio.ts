/**
 * Link proprio: link curto no endereco da pessoa (oferta.seudominio.com/l/abc123) que conta
 * o clique e manda para a loja. So funciona se esse endereco abre na internet (Cloudflare
 * Tunnel ou VPS). A Amazon nunca passa por aqui.
 */
import crypto from "node:crypto";
import { getDb } from "./db";
import { fetchSeguro } from "./rede-segura";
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

let pronto = false;
function db() {
  const d = getDb();
  if (!pronto) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS links_curtos (
        codigo TEXT PRIMARY KEY,
        oferta_id TEXT NOT NULL,
        jid TEXT NOT NULL,
        url TEXT NOT NULL,
        criado_em TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_links_oferta_jid ON links_curtos(oferta_id, jid);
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
    pronto = true;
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
export function codigoPara(ofertaId: string, jid: string, url: string): string {
  const d = db();
  const existe = d.prepare("SELECT codigo, url FROM links_curtos WHERE oferta_id = ? AND jid = ?").get(ofertaId, jid) as
    | { codigo: string; url: string }
    | undefined;
  if (existe) {
    if (existe.url !== url) d.prepare("UPDATE links_curtos SET url = ? WHERE codigo = ?").run(url, existe.codigo);
    return existe.codigo;
  }
  for (let i = 0; i < 5; i++) {
    const codigo = novoCodigo();
    try {
      d.prepare("INSERT INTO links_curtos (codigo, oferta_id, jid, url, criado_em) VALUES (?, ?, ?, ?, ?)").run(codigo, ofertaId, jid, url, new Date().toISOString());
      return codigo;
    } catch {
      /* codigo repetido: tenta outro */
    }
  }
  throw new Error("Não deu para criar o link curto.");
}

/**
 * Troca o link da loja pelo link curto quando o link proprio esta ligado e testado e a loja
 * esta marcada. Amazon e loja desconhecida passam direto.
 */
export function encurtarSeLigado(ofertaId: string, jid: string, url: string): string {
  const c = lerLinkProprio();
  if (!linkProprioAtivo(c)) return url;
  const loja = lojaDoLink(url);
  if (!loja || loja === "amazon" || !c.lojas.includes(loja)) return url;
  try {
    return `${c.url}/l/${codigoPara(ofertaId, jid, url)}`;
  } catch {
    return url;
  }
}

export function destinoDoCodigo(codigo: string): string | null {
  return (db().prepare("SELECT url FROM links_curtos WHERE codigo = ?").get(codigo) as { url: string } | undefined)?.url || null;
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
