import { NextResponse } from "next/server";
import { urlPadraoDosLinks } from "@/lib/hosts";
import { getDb } from "@/lib/db";
import { listarGrupos } from "@/lib/grupos";
import { credenciaisShopee } from "@/lib/shopee-api";
import { getConfigOperacao } from "@/lib/db";
import { CODIGO_BIO, JID_BIO, cliquesDesde, lerLinkProprio, linkProprioAtivo, salvarLinkProprio, testarLinkProprio } from "@/lib/link-proprio";
import { rastreioDoDestino, salvarRastreio, sincronizarVendas, ultimaSincronizacao, vendasDesde } from "@/lib/rastreio";

export const dynamic = "force-dynamic";

const FUSO = process.env.PEGA_FUSO || "America/Sao_Paulo";
const fmtHora = new Intl.DateTimeFormat("en-US", { timeZone: FUSO, weekday: "short", hour: "2-digit", hourCycle: "h23" });
const fmtDia = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
const DIAS_SEMANA = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Dia da semana (0 = domingo) e hora no fuso do Brasil. */
function diaEHora(iso: string): [number, number] {
  const p = fmtHora.formatToParts(new Date(iso));
  const dia = DIAS_SEMANA.indexOf(p.find((x) => x.type === "weekday")?.value || "Sun");
  return [Math.max(0, dia), Number(p.find((x) => x.type === "hour")?.value) % 24];
}

function painel(dias: number) {
  const db = getDb();
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const grupos = listarGrupos();
  const envios = db
    .prepare("SELECT destino, criado_em FROM envios WHERE status IN ('enviado', 'simulado') AND criado_em >= ? ORDER BY criado_em DESC LIMIT 50000")
    .all(desde) as Array<{ destino: string; criado_em: string }>;
  const vendas = vendasDesde(desde);
  const cliques = cliquesDesde(desde);
  const linkProprio = lerLinkProprio();
  const cliquesPorDestino = new Map<string, { total: number; unicos: number }>();
  for (const c of cliques) {
    if (!c.jid || c.codigo === CODIGO_BIO) continue;
    const atual = cliquesPorDestino.get(c.jid) || { total: 0, unicos: 0 };
    atual.total++;
    atual.unicos += c.unico;
    cliquesPorDestino.set(c.jid, atual);
  }
  const cliquesOferta = cliques.filter((c) => c.codigo !== CODIGO_BIO);

  const postsPorDestino = new Map<string, number>();
  for (const e of envios) postsPorDestino.set(e.destino, (postsPorDestino.get(e.destino) || 0) + 1);

  const lista = [...grupos.map((g) => ({ jid: g.jid, nome: g.nome, instancia: g.instancia }))];
  // A pagina de link na bio entra como um canal quando o link proprio esta ligado ou ja teve visita
  if (linkProprio.modo !== "nenhum" || cliquesPorDestino.has(JID_BIO)) lista.push({ jid: JID_BIO, nome: "Link na bio", instancia: "bio" });
  const canais = lista.map((g) => {
    const r = rastreioDoDestino(g.jid, g.nome);
    const minhas = vendas.filter((v) => v.subid && v.subid === r.subid);
    const posts = postsPorDestino.get(g.jid) || 0;
    const comissao = minhas.reduce((t, v) => t + v.comissao, 0);
    return {
      jid: g.jid,
      nome: g.nome || g.jid,
      tipo: g.jid === JID_BIO ? "bio" : g.jid.startsWith("buffer:") ? "rede" : "whatsapp",
      rede: g.jid === JID_BIO ? "bio" : g.jid.startsWith("buffer:") ? g.instancia : "whatsapp",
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

  // Mapa de calor: dia da semana x hora
  const calorPosts = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  const calorVendas = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  const calorCliques = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const c of cliquesOferta) {
    const [d, h] = diaEHora(c.criado_em);
    calorCliques[d][h]++;
  }
  for (const e of envios) {
    const [d, h] = diaEHora(e.criado_em);
    calorPosts[d][h]++;
  }
  for (const v of vendas) {
    const [d, h] = diaEHora(v.comprado_em);
    calorVendas[d][h]++;
  }

  // Serie por dia: posts e comissao
  const serie = new Map<string, { dia: string; posts: number; comissao: number; vendas: number; cliques: number }>();
  for (let i = dias - 1; i >= 0; i--) {
    const dia = fmtDia.format(new Date(Date.now() - i * 86_400_000));
    serie.set(dia, { dia, posts: 0, comissao: 0, vendas: 0, cliques: 0 });
  }
  for (const c of cliquesOferta) {
    const s = serie.get(fmtDia.format(new Date(c.criado_em)));
    if (s) s.cliques++;
  }
  for (const e of envios) {
    const s = serie.get(fmtDia.format(new Date(e.criado_em)));
    if (s) s.posts++;
  }
  for (const v of vendas) {
    const s = serie.get(fmtDia.format(new Date(v.comprado_em)));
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
      posts: envios.length,
      vendas: vendas.length,
      comissao: vendas.reduce((t, v) => t + v.comissao, 0),
      valor: vendas.reduce((t, v) => t + v.valor, 0),
      sem_canal: semCanal.length,
      cliques: cliquesOferta.length,
      unicos: cliquesOferta.reduce((t, c) => t + c.unico, 0),
      celular: cliquesOferta.filter((c) => c.aparelho === "celular").length,
      visitas_bio: cliques.length - cliquesOferta.length,
    },
    ao_vivo: aoVivo(cliquesOferta),
    campeas: campeas(cliquesOferta, lista),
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
    cliques_de_grupo: Boolean(urlPadraoDosLinks() && grupos.some((g) => !g.jid.startsWith("buffer:"))),
    link_proprio: { ...linkProprio, ativo: linkProprioAtivo(linkProprio) },
  };
}

/** Ultima hora em 12 fatias de 5 minutos. */
function aoVivo(cliques: Array<{ criado_em: string }>) {
  const agora = Date.now();
  const fatias = Array(12).fill(0) as number[];
  let total = 0;
  for (const c of cliques) {
    const min = (agora - Date.parse(c.criado_em)) / 60_000;
    if (min >= 60) break; // vem do mais novo para o mais velho
    fatias[11 - Math.min(11, Math.floor(min / 5))]++;
    total++;
  }
  return { total, fatias, ultimo: cliques[0]?.criado_em || "" };
}

/** As ofertas com mais cliques e o canal que mais levou clique em cada uma. */
function campeas(cliques: Array<{ oferta_id: string; jid: string; unico: number }>, canais: Array<{ jid: string; nome: string }>) {
  const por = new Map<string, { total: number; unicos: number; canais: Map<string, number> }>();
  for (const c of cliques) {
    if (!c.oferta_id) continue;
    const a = por.get(c.oferta_id) || { total: 0, unicos: 0, canais: new Map<string, number>() };
    a.total++;
    a.unicos += c.unico;
    a.canais.set(c.jid, (a.canais.get(c.jid) || 0) + 1);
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
  return NextResponse.json(painel(dias));
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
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
  };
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
    // Endereco novo ou mudado: ja testa, para o envio so encurtar quando abre de verdade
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
