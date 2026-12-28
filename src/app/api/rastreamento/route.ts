import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { getDb, getConfigOperacao } from "@/lib/db";
import { canalDoDestino } from "@/lib/canais";
import { listarGrupos } from "@/lib/grupos";
import { urlPadraoDosLinks } from "@/lib/hosts";
import { credenciaisShopee } from "@/lib/shopee-api";
import { JID_BIO, lerLinkProprio, linkProprioAtivo, QUARTO, resumoDeCliques, salvarLinkProprio, testarLinkProprio } from "@/lib/link-proprio";
import { responderSeMudou } from "@/lib/versao";
import { rastreioDoDestino, salvarRastreio, sincronizarVendas, ultimaSincronizacao, vendasDesde } from "@/lib/rastreio";

export const dynamic = "force-dynamic";

const FUSO = process.env.PEGA_FUSO || "America/Sao_Paulo";
const fmtHora = new Intl.DateTimeFormat("en-US", { timeZone: FUSO, weekday: "short", hour: "2-digit", hourCycle: "h23" });
const fmtDia = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
const DIAS_SEMANA = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Momento = { dia: string; semana: number; hora: number };

/** Dia, dia da semana (0 = domingo) e hora no fuso do Brasil. O Intl e lento: cada quarto de hora passa por ele uma vez so. */
const momentos = new Map<string, Momento>();
function momento(quarto: string): Momento {
  let m = momentos.get(quarto);
  if (!m) {
    const d = new Date(`${quarto.slice(0, 14)}${String(Number(quarto.slice(14)) * 15).padStart(2, "0")}:00.000Z`);
    const p = fmtHora.formatToParts(d);
    m = {
      dia: fmtDia.format(d),
      semana: Math.max(0, DIAS_SEMANA.indexOf(p.find((x) => x.type === "weekday")?.value || "Sun")),
      hora: Number(p.find((x) => x.type === "hour")?.value) % 24,
    };
    if (momentos.size > 20_000) momentos.clear();
    momentos.set(quarto, m);
  }
  return m;
}
const quartoDe = (iso: string) => {
  const d = new Date(iso).toISOString();
  return d.slice(0, 14) + Math.floor(Number(d.slice(14, 16)) / 15);
};

function painel(dias: number) {
  const db = getDb();
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const grupos = listarGrupos();
  const enviosPorQuarto = db
    .prepare(`SELECT ${QUARTO("criado_em")} AS quarto, COUNT(*) AS n FROM envios WHERE status IN ('enviado', 'simulado') AND criado_em >= ? GROUP BY 1`)
    .all(desde) as Array<{ quarto: string; n: number }>;
  const postsPorDestino = new Map(
    (
      db
        .prepare("SELECT destino, COUNT(*) AS n FROM envios WHERE status IN ('enviado', 'simulado') AND criado_em >= ? GROUP BY destino")
        .all(desde) as Array<{ destino: string; n: number }>
    ).map((l) => [l.destino, l.n])
  );
  const vendas = vendasDesde(desde);
  const cliques = resumoDeCliques(desde);
  const linkProprio = lerLinkProprio();
  const cliquesPorDestino = new Map<string, { total: number; unicos: number }>();
  for (const c of cliques.porOfertaECanal) {
    if (!c.jid) continue;
    const atual = cliquesPorDestino.get(c.jid) || { total: 0, unicos: 0 };
    atual.total += c.total;
    atual.unicos += c.unicos;
    cliquesPorDestino.set(c.jid, atual);
  }
  const somar = (campo: "total" | "unicos" | "celular") => cliques.porOfertaECanal.reduce((t, c) => t + c[campo], 0);

  const lista = [...grupos.map((g) => ({ jid: g.jid, nome: g.nome, instancia: g.instancia }))];
  if (linkProprio.modo !== "nenhum" || cliquesPorDestino.has(JID_BIO)) lista.push({ jid: JID_BIO, nome: "Link na bio", instancia: "bio" });
  const canais = lista.map((g) => {
    const r = rastreioDoDestino(g.jid, g.nome);
    const minhas = vendas.filter((v) => v.subid && v.subid === r.subid);
    const posts = postsPorDestino.get(g.jid) || 0;
    const comissao = minhas.reduce((t, v) => t + v.comissao, 0);
    return {
      jid: g.jid,
      nome: g.nome || g.jid,
      tipo: g.jid === JID_BIO ? "bio" : canalDoDestino(g.jid),
      rede: g.jid === JID_BIO ? "bio" : canalDoDestino(g.jid) === "redes" ? g.instancia : canalDoDestino(g.jid),
      posts,
      cliques: cliquesPorDestino.get(g.jid)?.total || 0,
      unicos: cliquesPorDestino.get(g.jid)?.unicos || 0,
      vendas: minhas.length,
      comissao,
      por_post: posts ? comissao / posts : 0,
      rastreio: r,
    };
  });
  const subids = new Set(canais.map((c) => c.rastreio.subid));
  const semCanal = vendas.filter((v) => !v.subid || !subids.has(v.subid));

  const calorPosts = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  const calorVendas = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  const calorCliques = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const c of cliques.porQuarto) calorCliques[momento(c.quarto).semana][momento(c.quarto).hora] += c.n;
  for (const e of enviosPorQuarto) calorPosts[momento(e.quarto).semana][momento(e.quarto).hora] += e.n;
  for (const v of vendas) {
    const m = momento(quartoDe(v.comprado_em));
    calorVendas[m.semana][m.hora]++;
  }

  const serie = new Map<string, { dia: string; posts: number; comissao: number; vendas: number; cliques: number }>();
  for (let i = dias - 1; i >= 0; i--) {
    const dia = fmtDia.format(new Date(Date.now() - i * 86_400_000));
    serie.set(dia, { dia, posts: 0, comissao: 0, vendas: 0, cliques: 0 });
  }
  for (const c of cliques.porQuarto) {
    const s = serie.get(momento(c.quarto).dia);
    if (s) s.cliques += c.n;
  }
  for (const e of enviosPorQuarto) {
    const s = serie.get(momento(e.quarto).dia);
    if (s) s.posts += e.n;
  }
  for (const v of vendas) {
    const s = serie.get(momento(quartoDe(v.comprado_em)).dia);
    if (s) {
      s.comissao += v.comissao;
      s.vendas++;
    }
  }

  const cfg = getConfigOperacao();
  const awinId = (db.prepare("SELECT awin_id FROM marcas WHERE length(awin_id) > 0 LIMIT 1").get() as { awin_id: string } | undefined)?.awin_id;
  return {
    dias,
    totais: {
      posts: enviosPorQuarto.reduce((t, e) => t + e.n, 0),
      vendas: vendas.length,
      comissao: vendas.reduce((t, v) => t + v.comissao, 0),
      valor: vendas.reduce((t, v) => t + v.valor, 0),
      sem_canal: semCanal.length,
      cliques: somar("total"),
      unicos: somar("unicos"),
      celular: somar("celular"),
      visitas_bio: cliques.bio,
    },
    ao_vivo: aoVivo(cliques.ultimaHora, cliques.ultimo),
    campeas: campeas(cliques.porOfertaECanal, lista),
    canais: canais.sort((a, b) => b.comissao - a.comissao || b.posts - a.posts),
    serie: Array.from(serie.values()),
    calor: { posts: calorPosts, vendas: calorVendas, cliques: calorCliques },
    ultimas: vendas.slice(0, 12).map((v) => ({
      ...v,
      canal: canais.find((c) => c.rastreio.subid === v.subid)?.nome || "",
    })),
    lojas: {
      shopee: Boolean(credenciaisShopee()),
      awin: Boolean((cfg.awin_api_token || process.env.AWIN_API_TOKEN) && awinId),
    },
    ultima_sync: ultimaSincronizacao(),
    link_proprio: { ...linkProprio, ativo: linkProprioAtivo(linkProprio) },
    url_padrao_links: urlPadraoDosLinks() || "",
  };
}

function aoVivo(cliques: Array<{ criado_em: string }>, ultimo: string) {
  const agora = Date.now();
  const fatias = Array(12).fill(0) as number[];
  let total = 0;
  for (const c of cliques) {
    const min = (agora - Date.parse(c.criado_em)) / 60_000;
    if (min >= 60) break;
    fatias[11 - Math.min(11, Math.floor(min / 5))]++;
    total++;
  }
  return { total, fatias, ultimo };
}

function campeas(cliques: Array<{ oferta_id: string; jid: string; total: number; unicos: number }>, canais: Array<{ jid: string; nome: string }>) {
  const por = new Map<string, { total: number; unicos: number; canais: Map<string, number> }>();
  for (const c of cliques) {
    if (!c.oferta_id) continue;
    const a = por.get(c.oferta_id) || { total: 0, unicos: 0, canais: new Map<string, number>() };
    a.total += c.total;
    a.unicos += c.unicos;
    a.canais.set(c.jid, c.total);
    por.set(c.oferta_id, a);
  }
  const top = Array.from(por.entries()).sort((a, b) => b[1].total - a[1].total).slice(0, 8);
  const db = getDb();
  return top.map(([id, a]) => {
    const o = db.prepare("SELECT titulo, loja, preco, imagem_url FROM ofertas WHERE id = ?").get(id) as
      | { titulo: string; loja: string; preco: number; imagem_url: string }
      | undefined;
    const [jid] = Array.from(a.canais.entries()).sort((x, y) => y[1] - x[1])[0] || [""];
    return {
      id,
      titulo: o?.titulo || "Oferta removida",
      loja: o?.loja || "",
      preco: o?.preco || 0,
      imagem_url: o?.imagem_url || "",
      cliques: a.total,
      unicos: a.unicos,
      canal: canais.find((c) => c.jid === jid)?.nome || "",
    };
  });
}

export async function GET(req: Request) {
  const dias = Number(new URL(req.url).searchParams.get("dias")) === 7 ? 7 : Number(new URL(req.url).searchParams.get("dias")) === 90 ? 90 : 30;
  return responderSeMudou(req, () => painel(dias));
}

export async function POST(req: Request) {
  const body = await lerCorpo<{
    acao?: string;
    dias?: number;
    jid?: string;
    amazon_tag?: string;
    ml_link?: string;
    limpar_ml?: boolean;
    subid?: string;
    modo?: string;
    url?: string;
    lojas?: string[];
  }>(req, "acao", "jid", "amazon_tag", "ml_link", "subid", "modo", "url");
  const dias = body.dias === 7 ? 7 : body.dias === 90 ? 90 : 30;
  if (body.acao === "salvar_canal") {
    if (body.jid !== JID_BIO && !listarGrupos().some((g) => g.jid === body.jid)) return NextResponse.json({ erro: "Canal não encontrado." }, { status: 404 });
    const erro = salvarRastreio(String(body.jid), {
      amazon_tag: body.amazon_tag,
      ml_link: body.ml_link,
      limpar_ml: body.limpar_ml,
      subid: body.subid,
    });
    if (erro) return NextResponse.json({ erro }, { status: 400 });
    return NextResponse.json(painel(dias));
  }
  if (body.acao === "salvar_link_proprio") {
    const erro = salvarLinkProprio({ modo: body.modo, url: body.url, lojas: body.lojas });
    if (erro) return NextResponse.json({ erro }, { status: 400 });
    const teste = lerLinkProprio().modo !== "nenhum" ? await testarLinkProprio() : null;
    return NextResponse.json({ ...painel(dias), teste });
  }
  if (body.acao === "testar_link_proprio") {
    const teste = await testarLinkProprio();
    return NextResponse.json({ ...painel(dias), teste });
  }
  if (body.acao === "sincronizar") {
    const subids = new Set(listarGrupos().map((g) => rastreioDoDestino(g.jid, g.nome).subid));
    const sync = await sincronizarVendas(subids);
    return NextResponse.json({ ...painel(dias), sync });
  }
  return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
}
