import { gerarId, getDb } from "./db";

export const JID_GRUPO_WHATSAPP = /^\d{1,20}(?:-\d{1,20})?@g\.us$/;

// A landing e a cascata guardam links de convite, sem associação com os JIDs da esteira.
// Configure PEGA_ANALYTICS_WHATSAPP_JIDS com os JIDs dos destinos da Promo Ninja, separados por vírgula.
function destinosMembership() {
  return [...new Set((process.env.PEGA_ANALYTICS_WHATSAPP_JIDS || "").split(",")
    .map((jid) => jid.trim())
    .filter((jid) => JID_GRUPO_WHATSAPP.test(jid)))];
}

const formatoDia = new Intl.DateTimeFormat("en-CA", {
  timeZone: process.env.PEGA_FUSO || "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

let inicializado = false;

function getDbAnalytics() {
  const db = getDb();
  if (inicializado) return db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS analytics_landing (
      dia TEXT NOT NULL,
      canal TEXT NOT NULL CHECK (canal IN ('', 'whatsapp', 'telegram')),
      utm_source TEXT NOT NULL,
      utm_campaign TEXT NOT NULL,
      utm_content TEXT NOT NULL,
      total INTEGER NOT NULL,
      PRIMARY KEY (dia, canal, utm_source, utm_campaign, utm_content)
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS analytics_cascata (
      dia TEXT NOT NULL,
      campanha_slug TEXT NOT NULL,
      grupo_id TEXT NOT NULL,
      utm_source TEXT NOT NULL,
      utm_campaign TEXT NOT NULL,
      utm_content TEXT NOT NULL,
      total INTEGER NOT NULL,
      PRIMARY KEY (dia, campanha_slug, grupo_id, utm_source, utm_campaign, utm_content)
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS analytics_membership (
      dia TEXT NOT NULL,
      group_jid TEXT NOT NULL,
      acao TEXT NOT NULL CHECK (acao IN ('add', 'remove')),
      total INTEGER NOT NULL,
      PRIMARY KEY (dia, group_jid, acao)
    ) WITHOUT ROWID;
  `);
  inicializado = true;
  return db;
}

type DimensoesUtm = [string, string, string];
type Canal = "whatsapp" | "telegram";

function incrementarLanding(canal: Canal | "", utms: DimensoesUtm) {
  getDbAnalytics().prepare(`
    INSERT INTO analytics_landing (dia, canal, utm_source, utm_campaign, utm_content, total)
    VALUES (?, ?, ?, ?, ?, 1)
    ON CONFLICT (dia, canal, utm_source, utm_campaign, utm_content)
    DO UPDATE SET total = total + 1
  `).run(formatoDia.format(), canal, ...utms);
}

export function registrarVisitaLanding(utms: DimensoesUtm) {
  incrementarLanding("", utms);
}

export function registrarCliqueLanding(landingId: string, canal: Canal, utms: DimensoesUtm) {
  const db = getDbAnalytics();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`UPDATE landing_pages SET cliques_${canal} = cliques_${canal} + 1 WHERE id = ?`).run(landingId);
    incrementarLanding(canal, utms);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function registrarCliqueCascata(slug: string, grupoId: string, utms: DimensoesUtm) {
  const db = getDbAnalytics();
  const agora = new Date();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE grupos_cascata SET cliques = cliques + 1 WHERE id = ?").run(grupoId);
    db.prepare(`
      INSERT INTO cliques_cascata (id, campanha_slug, grupo_id, utm_source, criado_em)
      VALUES (?, ?, ?, ?, ?)
    `).run(gerarId("clq"), slug, grupoId, (utms[0] || "direto").slice(0, 40), agora.toISOString());
    db.prepare(`
      INSERT INTO analytics_cascata (dia, campanha_slug, grupo_id, utm_source, utm_campaign, utm_content, total)
      VALUES (?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT (dia, campanha_slug, grupo_id, utm_source, utm_campaign, utm_content)
      DO UPDATE SET total = total + 1
    `).run(formatoDia.format(agora), slug, grupoId, ...utms);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function registrarMembership(groupJid: string, acao: "add" | "remove", quantidade: number) {
  if (!destinosMembership().includes(groupJid)) return;
  getDbAnalytics().prepare(`
    INSERT INTO analytics_membership (dia, group_jid, acao, total)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (dia, group_jid, acao)
    DO UPDATE SET total = total + excluded.total
  `).run(formatoDia.format(), groupJid, acao, quantidade);
}

export function lerAnalytics() {
  const db = getDbAnalytics();
  const destinos = destinosMembership();
  // Membership não traz evidência de convite: os totais de grupo ficam separados dos cliques UTM.
  const grupos = destinos.length ? db.prepare(`
    SELECT dia, group_jid, acao, total FROM analytics_membership
    WHERE group_jid IN (${destinos.map(() => "?").join(", ")})
    ORDER BY dia DESC, group_jid, acao
  `).all(...destinos).map((grupo) => ({ ...grupo, sem_atribuicao: true })) : [];
  return {
    landing: {
      visitas: db.prepare(`
        SELECT dia, utm_source, utm_campaign, utm_content, total
        FROM analytics_landing WHERE canal = ''
        ORDER BY dia DESC, utm_source, utm_campaign, utm_content
      `).all(),
      cliques: db.prepare(`
        SELECT dia, canal, utm_source, utm_campaign, utm_content, total
        FROM analytics_landing WHERE canal <> ''
        ORDER BY dia DESC, canal, utm_source, utm_campaign, utm_content
      `).all(),
    },
    grupos,
    cascata: db.prepare(`
      SELECT dia, campanha_slug, grupo_id, utm_source, utm_campaign, utm_content, total
      FROM analytics_cascata ORDER BY dia DESC, campanha_slug, grupo_id, utm_source, utm_campaign, utm_content
    `).all(),
  };
}
