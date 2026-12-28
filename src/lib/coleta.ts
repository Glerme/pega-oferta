import { coletarFonteRss, type ResultadoColeta } from "./coletor";
import { escolherDaVez, esperaMs, folgaNoSiteMs, intervaloMs, siteDaFonte } from "./coleta-ritmo";
import { getDb, type Fonte } from "./db";
import { getConfigAutomacao, lerBuscaMin } from "./db-v4";
import { ehSemInternet } from "./rede-segura";

// O unico lugar que busca oferta nas fontes: uma pagina por site de cada vez, no ritmo certo. Site que barra descansa
// inteiro, e a tela Fontes mostra o motivo.

interface Site {
  site: string;
  erro: string;
  bloqueou: number;
  falhas: number;
  ate: string;
}

let pronta: unknown = null;
function banco() {
  const db = getDb();
  if (pronta !== db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS fontes_vez (fonte_id TEXT PRIMARY KEY, proxima_em TEXT NOT NULL DEFAULT '', erro TEXT NOT NULL DEFAULT '', falhas INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS fontes_sites (site TEXT PRIMARY KEY, erro TEXT NOT NULL, bloqueou INTEGER NOT NULL, falhas INTEGER NOT NULL, ate TEXT NOT NULL);
      CREATE TRIGGER IF NOT EXISTS fonte_apagada_sai_da_vez AFTER DELETE ON fontes BEGIN DELETE FROM fontes_vez WHERE fonte_id = OLD.id; END;
    `);
    pronta = db;
  }
  return db;
}

const sitesParados = () => banco().prepare("SELECT * FROM fontes_sites").all() as unknown as Site[];
/** So na memoria: quando o site foi aberto pela ultima vez. */
const ultimaNoSite = new Map<string, number>();
const abrindo = new Set<string>();

async function coletarUma(f: Fonte): Promise<ResultadoColeta> {
  const db = banco();
  const site = siteDaFonte(f.url);
  abrindo.add(site);
  let r: ResultadoColeta;
  try {
    r = await coletarFonteRss(f);
  } catch (e) {
    r = { fonte_id: f.id, fonte_nome: f.nome, lidas: 0, novas: 0, duplicadas: 0, filtradas: 0, erro: e instanceof Error ? e.message : "Erro inesperado na coleta." };
  } finally {
    abrindo.delete(site);
    ultimaNoSite.set(site, Date.now());
  }
  const daqui = (ms: number) => new Date(Date.now() + ms).toISOString();
  const vez = (proxima: string, erro: string, falhas: number) =>
    db
      .prepare("INSERT INTO fontes_vez (fonte_id, proxima_em, erro, falhas) VALUES (?, ?, ?, ?) ON CONFLICT(fonte_id) DO UPDATE SET proxima_em = excluded.proxima_em, erro = excluded.erro, falhas = excluded.falhas")
      .run(f.id, proxima, erro, falhas);
  const guardou = () => db.prepare("UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?").run(new Date().toISOString(), r.novas, f.id);

  if (r.bloqueou) {
    const antes = sitesParados().find((s) => s.site === site)?.falhas || 0;
    db.prepare("INSERT INTO fontes_sites (site, erro, bloqueou, falhas, ate) VALUES (?, ?, 1, ?, ?) ON CONFLICT(site) DO UPDATE SET erro = excluded.erro, falhas = excluded.falhas, ate = excluded.ate").run(
      site,
      r.erro || "O site barrou a leitura.",
      antes + 1,
      daqui(esperaMs(true, antes + 1))
    );
    if (r.novas) guardou();
    return r;
  }
  // Sem internet a culpa nao e da fonte: tenta logo e nao conta como falha
  if (r.erro && ehSemInternet(r.erro)) {
    vez(daqui(2 * 60_000), r.erro, 0);
    return r;
  }
  if (r.erro) {
    const falhas = ((db.prepare("SELECT falhas FROM fontes_vez WHERE fonte_id = ?").get(f.id) as { falhas: number } | undefined)?.falhas || 0) + 1;
    vez(daqui(esperaMs(false, falhas)), r.erro, falhas);
    return r;
  }
  db.prepare("DELETE FROM fontes_sites WHERE site = ?").run(site);
  vez(daqui(intervaloMs(site, lerBuscaMin())), "", 0);
  guardou();
  return r;
}

/** Uma volta do relogio: no maximo uma pagina de cada site. Respeita Busca automatica (D6). */
export async function rodadaDaColeta(forcar = false): Promise<ResultadoColeta[]> {
  if (!forcar) {
    const auto = getConfigAutomacao();
    if (!auto.ativo || !auto.coletar_rss) return [];
  }
  const fontes = banco()
    .prepare("SELECT f.*, COALESCE(v.proxima_em, '') AS proxima_em FROM fontes f LEFT JOIN fontes_vez v ON v.fonte_id = f.id WHERE f.tipo = 'rss' AND f.ativa = 1")
    .all() as unknown as Array<Fonte & { proxima_em: string }>;
  const descansa = new Map(sitesParados().map((s) => [s.site, Date.parse(s.ate)]));
  for (const [site, em] of ultimaNoSite) descansa.set(site, Math.max(descansa.get(site) || 0, em + folgaNoSiteMs(site)));
  for (const site of abrindo) descansa.set(site, Infinity);
  return Promise.all(escolherDaVez(fontes, descansa).map(coletarUma));
}

/** "Buscar novas": todas ficam na vez e a primeira volta sai agora. Site que barrou continua descansando. */
export async function buscarAgora() {
  const db = banco();
  db.exec("UPDATE fontes_vez SET proxima_em = '' WHERE falhas = 0");
  const resultados = await rodadaDaColeta(true);
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM fontes WHERE tipo = 'rss' AND ativa = 1").get() as { n: number };
  return { novas: resultados.reduce((t, r) => t + r.novas, 0), fontes: n, parados: sitesParados().filter((s) => Date.parse(s.ate) > Date.now()).map((s) => s.site) };
}

/** O que a tela Fontes mostra: quem parou, por que e quando tenta de novo. */
export function comoEstaoAsFontes(): { sites: Array<{ site: string; erro: string; volta_em: string; fontes: number }>; fontes: Record<string, { erro: string; volta_em: string }> } {
  const db = banco();
  const urls = (db.prepare("SELECT url FROM fontes WHERE tipo = 'rss' AND ativa = 1").all() as Array<{ url: string }>).map((f) => siteDaFonte(f.url));
  const vezes = db
    .prepare("SELECT v.fonte_id, v.erro, v.proxima_em FROM fontes_vez v JOIN fontes f ON f.id = v.fonte_id WHERE v.erro != '' AND f.ativa = 1")
    .all() as Array<{ fonte_id: string; erro: string; proxima_em: string }>;
  return {
    sites: sitesParados()
      .map((s) => ({ site: s.site, erro: s.erro, volta_em: s.ate, fontes: urls.filter((u) => u === s.site).length }))
      .filter((s) => s.fontes > 0),
    fontes: Object.fromEntries(vezes.map((v) => [v.fonte_id, { erro: v.erro, volta_em: v.proxima_em }])),
  };
}
