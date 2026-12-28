import { abrirNomes, abrirPedidos } from "./busca";
import type { FichaLoja } from "./leitura-loja";
import { notaOferta, SEM_FATOS, type DadosNota, type Fatos, type Nota } from "./nota-oferta";
import { getDbQuebra, quebraLigada } from "./quebra";
import { prepararLinks } from "./link-proprio";
import { vendasDesde } from "./rastreio";
import { resumirHistorico, type Veredito } from "./veredito";

// Junta o que o painel sabe de cada oferta e da a nota. Funciona sem IA nenhuma: a IA so acerta a nota por cima.

export interface ConfigCuradoria {
  /** opina: a IA da a nota e o porque. decide: ela tambem escolhe onde cada oferta sai. */
  modo: "desligada" | "opina" | "decide";
  /** No "decide", nada abaixo dessa nota sai sozinho. */
  corte: number;
  /** Comissao em % que a pessoa informou, por loja. */
  comissoes: Record<string, number>;
}
const PADRAO: ConfigCuradoria = { modo: "desligada", corte: 60, comissoes: {} };
/** Com menos vendas que isso, a comissao real ainda engana. */
const VENDAS_PARA_SABER = 5;
/** Quanto a IA pode mexer na nota: ela ajusta, quem manda sao os fatos. */
const AJUSTE_DA_IA = 15;

let tabela: unknown = null;
export function getDbCuradoria() {
  const db = getDbQuebra();
  if (tabela === db) return db;
  prepararLinks();
  db.exec(`
    CREATE TABLE IF NOT EXISTS curadoria (
      oferta_id TEXT PRIMARY KEY,
      ajuste INTEGER NOT NULL DEFAULT 0,
      porque TEXT NOT NULL DEFAULT '',
      destinos TEXT NOT NULL DEFAULT '[]',
      em TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS escolhas (
      oferta_id TEXT PRIMARY KEY,
      sim INTEGER NOT NULL,
      titulo TEXT NOT NULL,
      preco REAL NOT NULL,
      loja TEXT NOT NULL,
      em TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_escolhas_em ON escolhas(em);
    CREATE TRIGGER IF NOT EXISTS oferta_apagada_sai_da_curadoria AFTER DELETE ON ofertas
      BEGIN DELETE FROM curadoria WHERE oferta_id = OLD.id; END;
  `);
  tabela = db;
  return db;
}

export function lerCuradoria(): ConfigCuradoria {
  const v = (getDbCuradoria().prepare("SELECT valor FROM configuracoes WHERE chave = 'curadoria'").get() as { valor: string } | undefined)?.valor;
  try {
    return { ...PADRAO, ...(JSON.parse(v || "{}") as Partial<ConfigCuradoria>) };
  } catch {
    return PADRAO;
  }
}

export function salvarCuradoria(b: Record<string, unknown>) {
  const novo = { ...lerCuradoria() };
  if (b.modo === "desligada" || b.modo === "opina" || b.modo === "decide") novo.modo = b.modo;
  if (typeof b.corte === "number" && Number.isFinite(b.corte)) novo.corte = Math.min(95, Math.max(0, Math.round(b.corte)));
  if (b.comissoes && typeof b.comissoes === "object") {
    const lista = Object.entries(b.comissoes as Record<string, unknown>).slice(0, 20).map(([loja, v]) => [loja.slice(0, 30), Math.min(100, Math.max(0, Number(v) || 0))] as const);
    novo.comissoes = { ...novo.comissoes, ...Object.fromEntries(lista) };
  }
  getDbCuradoria().prepare("INSERT INTO configuracoes (chave, valor) VALUES ('curadoria', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(JSON.stringify(novo));
  fatosDeTodas = null;
}

/** O que cada loja paga de verdade nos ultimos 90 dias. Com poucas vendas, vale o que a pessoa informou. */
export function comissoesReais(vendas = vendasBoas()): Record<string, number> {
  const soma = new Map<string, { n: number; valor: number; comissao: number }>();
  for (const v of vendas) {
    if (!(v.valor > 0)) continue;
    const s = soma.get(v.loja) || { n: 0, valor: 0, comissao: 0 };
    soma.set(v.loja, { n: s.n + 1, valor: s.valor + v.valor, comissao: s.comissao + v.comissao });
  }
  return Object.fromEntries([...soma].filter(([, s]) => s.n >= VENDAS_PARA_SABER).map(([loja, s]) => [loja, Math.round((s.comissao / s.valor) * 1000) / 10]));
}
const vendasBoas = () => vendasDesde(new Date(Date.now() - 90 * 86_400_000).toISOString()).filter((v) => !/cancel|declin/i.test(v.status));

export type OfertaComNota = DadosNota & { id: string };
export interface NotaCompleta extends Nota {
  porque: string;
  /** Onde a IA mandaria. null = a IA ainda nao olhou. */
  destinos: string[] | null;
}

/** Vendas, pedidos, cliques e comissao: o mesmo para todas as ofertas e todos os destinos. */
function juntarFatos() {
  const db = getDbCuradoria();
  const vendas = vendasBoas();
  const vezes = new Map<string, number>();
  for (const v of vendas) if (v.produto) vezes.set(v.produto, (vezes.get(v.produto) || 0) + 1);
  const cliques = db
    .prepare("SELECT l.oferta_id AS id, COUNT(*) AS n FROM cliques c JOIN links_curtos l ON l.codigo = c.codigo WHERE c.unico = 1 AND c.criado_em >= ? GROUP BY l.oferta_id")
    .all(new Date(Date.now() - 30 * 86_400_000).toISOString()) as Array<{ id: string; n: number }>;
  return {
    comissoes: { ...lerCuradoria().comissoes, ...comissoesReais(vendas) },
    vezes,
    vendidos: abrirNomes([...vezes.keys()]),
    pedidosDe: abrirPedidos(
      db.prepare("SELECT desejo_produto AS quer, desejo_preco_max AS teto FROM crm_contatos WHERE status = 'ativo' AND desejo_produto != ''").all() as Array<{ quer: string; teto: number }>
    ),
    cliques: new Map(cliques.map((c) => [c.id, c.n])),
  };
}
let fatosDeTodas: (ReturnType<typeof juntarFatos> & { em: number }) | null = null;

/** Devolve quem da a nota. O que e igual para todas e juntado uma vez por minuto: com centenas de destinos, refazer a cada um travava o painel. */
export function abrirNotas(): (o: OfertaComNota) => NotaCompleta {
  const db = getDbCuradoria();
  if (!fatosDeTodas || Date.now() - fatosDeTodas.em > 60_000) fatosDeTodas = { ...juntarFatos(), em: Date.now() };
  const { comissoes, vezes, vendidos, pedidosDe, cliques } = fatosDeTodas;
  const sala = db.prepare("SELECT produto, veredito, decisao FROM quebra WHERE oferta_id = ?");
  const precos = db.prepare("SELECT preco, criado_em FROM historico_precos WHERE hash_dedup = ? ORDER BY criado_em");
  const ficha = db.prepare("SELECT dados FROM fichas WHERE produto = ?");
  const daIa = db.prepare("SELECT ajuste, porque, destinos FROM curadoria WHERE oferta_id = ?");
  return (o) => {
    const q = sala.get(o.id) as { produto: string; veredito: Veredito | ""; decisao: string } | undefined;
    const guardada = q?.produto ? (ficha.get(q.produto) as { dados: string } | undefined) : undefined;
    const fatos: Fatos = {
      ...SEM_FATOS,
      veredito: q?.veredito || "",
      liberada: q?.decisao === "liberada",
      historico: q?.produto ? resumirHistorico(precos.all(q.produto) as Array<{ preco: number; criado_em: string }>) : SEM_FATOS.historico,
      ficha: guardada ? (JSON.parse(guardada.dados) as FichaLoja) : null,
      comissao: comissoes[o.loja] || 0,
      vendas: vendidos(o.titulo).reduce((t, n) => t + vezes.get(n)!, 0),
      cliques: cliques.get(o.id) || 0,
      pedidos: pedidosDe(o.titulo).filter((p) => !p.teto || (o.preco > 0 && o.preco <= p.teto)).length,
    };
    const n = notaOferta(o, { ...fatos, conferenciaDesligada: !quebraLigada() });
    const ia = daIa.get(o.id) as { ajuste: number; porque: string; destinos: string } | undefined;
    // A IA nunca levanta uma oferta com problema de preco
    const preso = !fatos.liberada && (fatos.veredito === "lixo" || fatos.veredito === "duvidosa");
    const ajuste = ia ? Math.min(preso ? 0 : AJUSTE_DA_IA, Math.max(-AJUSTE_DA_IA, ia.ajuste)) : 0;
    return { ...n, nota: Math.min(100, Math.max(0, n.nota + ajuste)), porque: ia?.porque || "", destinos: ia ? (JSON.parse(ia.destinos) as string[]) : null };
  };
}

/** O que a loja diz do produto dessa oferta. */
export function fichaDa(ofertaId: string): FichaLoja | null {
  const f = getDbCuradoria().prepare("SELECT f.dados FROM fichas f JOIN quebra q ON q.produto = f.produto WHERE q.oferta_id = ?").get(ofertaId) as { dados: string } | undefined;
  return f ? (JSON.parse(f.dados) as FichaLoja) : null;
}

/** Voce mandou ou recusou uma oferta com a mao: e disso que a IA aprende. Fica mesmo depois que a oferta e apagada. */
export function anotarEscolha(ofertaId: string, sim: boolean) {
  getDbCuradoria()
    .prepare(
      `INSERT INTO escolhas (oferta_id, sim, titulo, preco, loja, em) SELECT id, ?, titulo, preco, loja, ? FROM ofertas WHERE id = ?
       ON CONFLICT(oferta_id) DO UPDATE SET sim = excluded.sim, em = excluded.em`
    )
    .run(Number(sim), new Date().toISOString(), ofertaId);
}
export const totalDeEscolhas = () => (getDbCuradoria().prepare("SELECT COUNT(*) AS n FROM escolhas").get() as { n: number }).n;

export function guardarOpiniao(ofertaId: string, o: { ajuste: number; porque: string; destinos: string[] }) {
  getDbCuradoria()
    .prepare("INSERT INTO curadoria (oferta_id, ajuste, porque, destinos, em) VALUES (?, ?, ?, ?, ?) ON CONFLICT(oferta_id) DO UPDATE SET ajuste = excluded.ajuste, porque = excluded.porque, destinos = excluded.destinos, em = excluded.em")
    .run(ofertaId, Math.round(o.ajuste), o.porque, JSON.stringify(o.destinos), new Date().toISOString());
}
