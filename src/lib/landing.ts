import { randomUUID } from "node:crypto";
import { getDb, getConfigOperacao, gerarId, type Oferta } from "@/lib/db";
import { formatarMoeda } from "@/lib/afiliado";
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
  const tabelaExiste = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'landing_pages'");
  if (tabelaExiste.get()) return db;
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!tabelaExiste.get()) {
      db.exec(`CREATE TABLE landing_pages (
        id TEXT PRIMARY KEY, nome TEXT NOT NULL, html TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 0,
        whatsapp_ativo INTEGER NOT NULL DEFAULT 0, whatsapp_modo TEXT NOT NULL DEFAULT 'manual',
        whatsapp_link TEXT NOT NULL DEFAULT '', cascata_slug TEXT NOT NULL DEFAULT '',
        telegram_ativo INTEGER NOT NULL DEFAULT 0, telegram_link TEXT NOT NULL DEFAULT '',
        cliques_whatsapp INTEGER NOT NULL DEFAULT 0, cliques_telegram INTEGER NOT NULL DEFAULT 0,
        criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL
      )`);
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
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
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

type OfertaLanding = { nome: string } & Pick<Oferta, "preco" | "preco_antigo" | "desconto_pct" | "imagem_url">;

// Prova social leve: 1-2 ofertas reais já enviadas (mesmo status/ordem da /vitrine), com preço antigo maior que o atual.
export function ofertasRecentesLanding(): OfertaLanding[] {
  const db = getDb();
  // nome_produto só existe após a migração v4, que a /lp não roda: só lê o esquema e cai para titulo.
  const temNome = (db.prepare("PRAGMA table_info(ofertas)").all() as { name: string }[]).some((c) => c.name === "nome_produto");
  return db.prepare(
    `SELECT ${temNome ? "COALESCE(NULLIF(TRIM(nome_produto), ''), titulo)" : "titulo"} AS nome, preco, preco_antigo, desconto_pct, imagem_url FROM ofertas
     WHERE status = 'enviada' AND exemplo = 0 AND preco > 0 AND preco_antigo > preco
     ORDER BY criado_em DESC LIMIT 2`
  ).all() as unknown as OfertaLanding[];
}

export function htmlOfertasLanding(ofertas: OfertaLanding[]) {
  if (!ofertas.length) return "";
  const cartoes = ofertas.map((o) => {
    const desconto = o.desconto_pct || Math.round((1 - o.preco / o.preco_antigo!) * 100);
    // Nunca data URI: só URL http(s) ou caminho local, carregada sem bloquear o CTA.
    const img = /^(https?:\/\/|\/(?!\/))/i.test(o.imagem_url || "")
      ? `<img src="${escapeHtml(o.imagem_url)}" alt="" width="56" height="56" loading="lazy" decoding="async">` : "";
    return `<div class="po-of">${img}<div><b>${escapeHtml(o.nome)}</b>` +
      `<s>${formatarMoeda(o.preco_antigo!)}</s><strong>${formatarMoeda(o.preco)}</strong><em>-${desconto}%</em></div></div>`;
  }).join("");
  return `<style>.po-ofertas{display:grid;gap:8px;margin-top:14px;text-align:left}.po-ofertas>p{font-size:12px;opacity:.75}` +
    `.po-of{display:flex;gap:10px;align-items:center;padding:10px;border:1px solid rgba(127,127,127,.3);border-radius:12px;background:rgba(127,127,127,.08)}` +
    `.po-of img{width:56px;height:56px;border-radius:8px;object-fit:cover;flex-shrink:0;background:#fff}` +
    `.po-of b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;line-height:1.3}` +
    `.po-of s{font-size:12px;opacity:.65}.po-of strong{font-size:16px;margin:0 6px}` +
    `.po-of em{font-style:normal;font-weight:800;font-size:12px;background:#facc15;color:#422006;padding:1px 6px;border-radius:99px}</style>` +
    `<div class="po-ofertas"><p>Últimas ofertas enviadas no grupo</p>${cartoes}</div>`;
}

export function renderLanding(
  html: string,
  page: LandingPage,
  ofertas: OfertaLanding[] = ofertasRecentesLanding(),
  utms?: URLSearchParams
) {
  html = semMetaPixelReimportado(html);
  const config = getConfigOperacao();
  const query = utms?.toString();
  const sufixo = query ? `?${query}` : "";
  const values: Record<string, string> = {
    nome: config.nome_vitrine?.trim() || "Promo Ninja",
    subtitulo: config.subtitulo_vitrine?.trim() || "Ofertas rápidas. Economia sempre.",
    // Sempre a logo estática: a configurada (PNG base64) deixava a página com ~550 KB.
    logo: "/logos/promo-ninja.webp",
    arroba: config.arroba_marca?.trim() || "@promoninja",
    whatsapp_link: page.whatsapp_ativo ? `/lp/ir/whatsapp${sufixo}` : "",
    telegram_link: page.telegram_ativo ? `/lp/ir/telegram${sufixo}` : "",
    vitrine_link: "/vitrine",
    ano: String(new Date().getFullYear()),
  };
  // HTML já salvo não tem {{ofertas}}: entra logo após o container .btns do primeiro CTA do WhatsApp
  // (sem div aninhada); sem esse container, logo após o próprio CTA (+ Telegram colado).
  if (!html.includes("{{ofertas}}")) {
    let feito = false;
    html = html.replace(/<div class="[^"]*\bbtns\b[^"]*">(?:(?!<div)[\s\S])*?<\/div>/g, (bloco) =>
      !feito && bloco.includes("{{#whatsapp}}") ? (feito = true, bloco + "{{ofertas}}") : bloco);
    if (!feito) html = html.replace(/\{\{#whatsapp\}\}[\s\S]*?\{\{\/whatsapp\}\}(\s*\{\{#telegram\}\}[\s\S]*?\{\{\/telegram\}\})?/, "$&{{ofertas}}");
  }
  let output = html.replace(/\{\{#(whatsapp|telegram)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, channel: string, content: string) =>
    (channel === "whatsapp" ? page.whatsapp_ativo : page.telegram_ativo) ? content : "");
  output = output.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? escapeHtml(values[key]!) : match);
  const blocoOfertas = htmlOfertasLanding(ofertas);
  return output.replaceAll("{{ofertas}}", () => blocoOfertas);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// Meta Pixel (dataset "Promo Ninja - LP"). Só a /lp pública chama isto: a prévia do editor não conta PageView.
const META_PIXEL_ID = "29885800564444230";
// O pixel só dispara na origem HTTPS configurada em NEXT_PUBLIC_APP_URL.
function origemPixel() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_URL || "");
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}
const META_PIXEL_BOOTSTRAP = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');`;
const META_PIXEL_INIT = `fbq('init','${META_PIXEL_ID}');`;

function hostDoPixel(host: string | null, origem: string) {
  return host?.toLowerCase().replace(/:443$/, "") === new URL(origem).host;
}

export function comMetaPixel(html: string, request: Request) {
  const origem = origemPixel();
  if (process.env.NODE_ENV !== "production" || !origem) return html;
  // O Caddy preserva Host e sobrescreve X-Forwarded-Host e X-Forwarded-Proto.
  // O upstream é interno, e o Next pode usar o endereço interno em request.url.
  const host = request.headers.get("host");
  const hostEncaminhado = request.headers.get("x-forwarded-host") ?? host;
  const protocolo = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.slice(0, -1);
  if (!hostDoPixel(host, origem) || !hostDoPixel(hostEncaminhado, origem) || protocolo !== "https") return html;

  const pixel = markupMetaPixel(origem, randomUUID(), randomUUID());
  return html.includes("</head>") ? html.replace("</head>", () => pixel + "</head>") : pixel + html;
}

function markupMetaPixel(origem: string, pageViewId: string, leadId: string) {
  return `<script>(function () {
      // location.origin reflete a URL mesmo com a origem opaca do sandbox da LP.
      if (window.location.protocol !== "https:" || window.location.origin !== "${origem}" ||
          window.location.pathname !== "/lp") return;
      ${META_PIXEL_BOOTSTRAP}
      ${META_PIXEL_INIT}
      fbq('track','PageView',{},{eventID:'${pageViewId}'});
${scriptLead(leadId)}${noscriptMetaPixel(pageViewId)}`;
}

function scriptLead(leadId: string) {
  return `      let enviado = false;
      let aguardando = false;

      function lead(e) {
        if (e.defaultPrevented || !e.target.closest) return;
        const a = e.target.closest('a[href="/lp/ir/whatsapp"]') || e.target.closest('a[href^="/lp/ir/whatsapp?"]');
        if (!a) return;

        const alvo = a.target || document.querySelector("base[target]")?.target || "_self";
        const cliqueNormal = e.button === 0 && e.detail > 0 &&
          !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey &&
          alvo.toLowerCase() === "_self" && !a.hasAttribute("download");

        if (aguardando) {
          if (cliqueNormal) e.preventDefault();
          return;
        }
        // O bootstrap define fbq.loaded antes de fbevents.js; callMethod só existe com a biblioteca pronta.
        if (enviado || typeof window.fbq?.callMethod !== "function") return;
        enviado = true;
        try {
          fbq('track','Lead',{content_name:'Promo Ninja WhatsApp'},{eventID:'${leadId}'});
        } catch {
          return;
        }
        if (!cliqueNormal) return;
        e.preventDefault();
        aguardando = true;
        setTimeout(function () {
          aguardando = false;
          a.click();
        }, 250);
      }

      document.addEventListener("click", lead);
      document.addEventListener("auxclick", function (e) { if (e.button === 1) lead(e); });
    })();</script>`;
}

function noscriptMetaPixel(pageViewId?: string) {
  const eid = pageViewId ? `&amp;eid=${pageViewId}` : "";
  return `<noscript><img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=${META_PIXEL_ID}&amp;ev=PageView${eid}&amp;noscript=1"/></noscript>`;
}

// Exige o bloco emitido pelo app, com script e noscript juntos. Somente os UUIDs
// e as quebras de linha do editor variam. O PageView atual tem o mesmo ID nos dois.
const UUID_PAGE_VIEW = "UUID_PAGE_VIEW";
const UUID_LEAD = "UUID_LEAD";
const UUID_V4 = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

const pixelLegado = `<script>${META_PIXEL_BOOTSTRAP}${META_PIXEL_INIT}fbq('track','PageView');
    (function () {
${scriptLead(UUID_LEAD)}${noscriptMetaPixel()}`;

const assinaturasMetaPixel = (origem: string) => [
  pixelLegado,
  markupMetaPixel(origem, UUID_PAGE_VIEW, UUID_LEAD),
].map((markup) => new RegExp(markup
  .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  .replaceAll("\n", "\\r?\\n")
  .replace(UUID_PAGE_VIEW, `(${UUID_V4})`)
  .replace(UUID_PAGE_VIEW, "\\1")
  .replace(UUID_LEAD, UUID_V4), "g"));

function semMetaPixelReimportado(html: string) {
  for (const assinatura of assinaturasMetaPixel(origemPixel() ?? "")) html = html.replace(assinatura, "");
  return html;
}

export function campanhasCascata() {
  return getDbV3().prepare("SELECT campanha_slug, campanha_nome FROM grupos_cascata GROUP BY campanha_slug ORDER BY campanha_nome").all();
}

export function getLandingAtiva() {
  return getLandingDb().prepare("SELECT * FROM landing_pages WHERE ativa = 1 LIMIT 1").get() as LandingPage | undefined;
}
