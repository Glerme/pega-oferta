import { getDb, getConfigOperacao, gerarId } from "@/lib/db";
import { getDbV3 } from "@/lib/db-v3";
import { TEMPLATES_LANDING } from "@/lib/landing-templates";

export const PROMO_NINJA_WHATSAPP_PADRAO = "https://chat.whatsapp.com/LPjphkH7aBOJgUtoc2X0ys";

export type LandingPage = {
  id: string; nome: string; html: string; ativa: number; whatsapp_ativo: number;
  whatsapp_modo: "manual" | "cascata"; whatsapp_link: string; cascata_slug: string;
  telegram_ativo: number; telegram_link: string; cliques_whatsapp: number;
  cliques_telegram: number; criado_em: string; atualizado_em: string;
};

export function getLandingDb() {
  const db = getDb();
  const tableExists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'landing_pages'").get();
  db.exec(`CREATE TABLE IF NOT EXISTS landing_pages (
    id TEXT PRIMARY KEY, nome TEXT NOT NULL, html TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 0,
    whatsapp_ativo INTEGER NOT NULL DEFAULT 0, whatsapp_modo TEXT NOT NULL DEFAULT 'manual',
    whatsapp_link TEXT NOT NULL DEFAULT '', cascata_slug TEXT NOT NULL DEFAULT '',
    telegram_ativo INTEGER NOT NULL DEFAULT 0, telegram_link TEXT NOT NULL DEFAULT '',
    cliques_whatsapp INTEGER NOT NULL DEFAULT 0, cliques_telegram INTEGER NOT NULL DEFAULT 0,
    criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL
  )`);
  if (!tableExists) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const now = new Date().toISOString();
      const insert = db.prepare(
        "INSERT INTO landing_pages (id,nome,html,ativa,whatsapp_ativo,whatsapp_modo,whatsapp_link,criado_em,atualizado_em) VALUES (?,?,?,?,?,?,?,?,?)"
      );
      for (const template of TEMPLATES_LANDING) {
        const ativa = template.padraoAtiva ? 1 : 0;
        insert.run(
          gerarId("lp"),
          template.nome,
          template.html,
          ativa,
          ativa,
          "manual",
          ativa ? PROMO_NINJA_WHATSAPP_PADRAO : "",
          now,
          now
        );
      }
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  return db;
}

export function validarLink(value: unknown, canal: "whatsapp" | "telegram"): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const link = value.trim();
  try {
    const url = new URL(/^(https?:)?\/\//i.test(link) ? (link.startsWith("//") ? `https:${link}` : link) : `https://${link}`);
    const host = url.hostname.toLowerCase();
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password ||
      !host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "::1") return "";
    if (canal === "whatsapp" && (host === "wa.me" || host === "chat.whatsapp.com" || host === "api.whatsapp.com")) return url.href;
    if (canal === "telegram" && (host === "t.me" || host === "telegram.me")) return url.href;
  } catch { /* link inválido */ }
  return "";
}

export function getDestino(page: LandingPage, canal: "whatsapp" | "telegram") {
  if (canal === "whatsapp" && page.whatsapp_modo === "cascata" && page.cascata_slug) return `/entrar/${encodeURIComponent(page.cascata_slug)}`;
  return validarLink(canal === "whatsapp" ? page.whatsapp_link : page.telegram_link, canal);
}

export function renderLanding(html: string, page: LandingPage) {
  const config = getConfigOperacao();
  const whatsapp = page.whatsapp_ativo ? "/lp/ir/whatsapp" : "";
  const telegram = page.telegram_ativo ? "/lp/ir/telegram" : "";
  const values: Record<string, string> = {
    nome: config.nome_vitrine?.trim() || "Promo Ninja",
    subtitulo: config.subtitulo_vitrine?.trim() || "Ofertas rápidas. Economia sempre.",
    logo: config.logo_data_url || "/logos/promo-ninja.webp",
    arroba: config.arroba_marca?.trim() || "@promoninja",
    whatsapp_link: whatsapp,
    telegram_link: telegram,
    vitrine_link: "/vitrine",
    ano: String(new Date().getFullYear()),
  };
  let output = html.replace(/\{\{#(whatsapp|telegram)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, channel: string, content: string) =>
    (channel === "whatsapp" ? page.whatsapp_ativo : page.telegram_ativo) ? content : "");
  output = output.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? escapeHtml(values[key]!) : match);
  return output;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function campanhasCascata() {
  return getDbV3().prepare("SELECT campanha_slug, campanha_nome FROM grupos_cascata GROUP BY campanha_slug ORDER BY campanha_nome").all();
}

export function getLandingAtiva() {
  return getLandingDb().prepare("SELECT * FROM landing_pages WHERE ativa = 1 LIMIT 1").get() as LandingPage | undefined;
}
