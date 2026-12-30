import { canalDoDestino, resumirCanais, type Canal, type SituacaoNoCanal } from "./canais";
import { abrirNotas, anotarEscolha, type OfertaComNota } from "./curadoria";
import { inicioDoDiaISO } from "./disparador";
import { condicaoNaFila, destinosDaOferta, destinosDoFunil, type DestinoFunil } from "./funil";
import { enviarDoGrupo, getDbGrupos, limiteDaFilaISO, moverNaEsteira, triarTodos } from "./grupos";
import { oQueEstaSeguro } from "./pausas";
import { decidir, lerLista } from "./quebra";
import { ESPERA_VOCE } from "./quebra-banco";
import type { Motivo } from "./veredito";

// Tudo que chegou, uma vez so, com a situacao em cada canal do lado.

export type FiltroEstado = "todas" | "espera" | "fila" | "saiu" | "fora";

export interface OfertaNaTela {
  id: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  imagem_url: string;
  criado_em: string;
  /** O que a Sala de quebra achou: "espera" so anda com o ok da pessoa. */
  sala: "espera" | "lixo" | "conferindo" | "";
  motivo: string;
  nota: number;
  /** Quanto cai para voce por venda. 0 = nao se sabe. */
  ganho: number;
  /** O que a IA achou. */
  porque: string;
  canais: SituacaoNoCanal[];
}

export type OrdemOfertas = "novas" | "nota" | "ganho";
/** Para pôr em ordem de nota e preciso dar nota a todas: ate aqui ainda e instantaneo. */
const PARA_ORDENAR = 1_500;

const LIMITE = 60;

export function lerOfertas(f: { estado: FiltroEstado; dias: number; loja?: string; nicho?: string; busca?: string; quantas?: number; ordem?: OrdemOfertas }) {
  const db = getDbGrupos();
  triarTodos();
  const destinos = destinosDoFunil();
  const jids = destinos.map((d) => d.jid);
  const desde = f.dias <= 1 ? inicioDoDiaISO() : new Date(Date.now() - f.dias * 86_400_000).toISOString();
  const partes = ["o.exemplo = 0", "o.status != 'descartada'"];
  const v: string[] = [];
  const por = (sql: string, ...valores: string[]) => {
    partes.push(sql);
    v.push(...valores);
  };
  if (f.loja) por("o.loja = ?", f.loja);
  if (f.nicho) por("(',' || COALESCE(o.nichos, '') || ',') LIKE ?", `%,${f.nicho},%`);
  if (f.busca) por("(LOWER(o.titulo) LIKE ? OR LOWER(o.cupom) LIKE ?)", `%${f.busca.toLowerCase()}%`, `%${f.busca.toLowerCase()}%`);

  const naFila = condicaoNaFila(jids.length);
  const corteFila = limiteDaFilaISO();
  const saiu = "EXISTS (SELECT 1 FROM envios e WHERE e.oferta_id = o.id AND e.status IN ('enviado', 'simulado'))";
  // Fila e o que espera voce aparecem inteiros; o resto respeita o periodo
  const estados: Record<FiltroEstado, { sql: string; v: string[] }> = {
    todas: { sql: "o.criado_em >= ?", v: [desde] },
    espera: { sql: `COALESCE(${ESPERA_VOCE}, 0)`, v: [] },
    fila: { sql: naFila, v: [corteFila, ...jids] },
    saiu: { sql: `o.criado_em >= ? AND ${saiu}`, v: [desde] },
    fora: { sql: `o.criado_em >= ? AND q.passa IS NOT 0 AND COALESCE(q.veredito, 'x') != '' AND NOT ${naFila} AND NOT ${saiu}`, v: [desde, corteFila, ...jids] },
  };
  const de = (e: FiltroEstado) => `FROM ofertas o LEFT JOIN quebra q ON q.oferta_id = o.id WHERE ${partes.join(" AND ")} AND ${estados[e].sql}`;
  const total = Object.fromEntries(
    (Object.keys(estados) as FiltroEstado[]).map((e) => [e, (db.prepare(`SELECT COUNT(*) AS n ${de(e)}`).get(...v, ...estados[e].v) as { n: number }).n])
  ) as Record<FiltroEstado, number>;
  const quantas = Math.min(300, f.quantas || LIMITE);
  const linhas = db
    .prepare(
      `SELECT o.id, o.titulo, o.loja, o.preco, o.preco_antigo, o.desconto_pct, o.cupom, o.imagem_url, o.criado_em, q.veredito, q.passa, q.decisao, q.motivos
       ${de(f.estado)} ORDER BY o.criado_em DESC LIMIT ?`
    )
    .all(...v, ...estados[f.estado].v, f.ordem && f.ordem !== "novas" ? PARA_ORDENAR : quantas) as Array<Record<string, unknown>>;
  const notaDe = abrirNotas();
  const comNota = linhas.map((l) => ({ l, n: notaDe(l as unknown as OfertaComNota) }));
  if (f.ordem === "nota") comNota.sort((a, b) => b.n.nota - a.n.nota);
  if (f.ordem === "ganho") comNota.sort((a, b) => b.n.ganho - a.n.ganho || b.n.nota - a.n.nota);

  const seguro = oQueEstaSeguro();
  return {
    total,
    seguro: { tudo: seguro.tudo, canais: [...seguro.canais] },
    itens: comNota.slice(0, quantas).map(({ l, n }): OfertaNaTela => {
      const passa = l.passa == null ? null : Number(l.passa);
      const sala = l.veredito == null || passa === 1 ? "" : passa === null ? "conferindo" : l.veredito === "lixo" || l.decisao === "fora" ? "lixo" : "espera";
      return {
        id: String(l.id),
        titulo: String(l.titulo || ""),
        loja: String(l.loja || ""),
        preco: Number(l.preco) || 0,
        preco_antigo: l.preco_antigo == null ? null : Number(l.preco_antigo),
        desconto_pct: l.desconto_pct == null ? null : Number(l.desconto_pct),
        cupom: String(l.cupom || ""),
        imagem_url: String(l.imagem_url || ""),
        criado_em: String(l.criado_em || ""),
        sala,
        motivo: sala === "espera" || sala === "lixo" ? lerLista<Motivo>(String(l.motivos || "[]"))[0]?.texto || "" : "",
        nota: n.nota,
        ganho: n.ganho,
        porque: n.porque,
        canais: resumirCanais(destinosDaOferta(String(l.id), destinos, corteFila)),
      };
    }),
  };
}

/** Quando saiu em cada destino, para a oferta aberta. */
export function saidasDaOferta(ofertaId: string): Record<string, { em: string; vezes: number }> {
  const linhas = getDbGrupos()
    .prepare("SELECT destino, MAX(criado_em) AS em, COUNT(*) AS vezes FROM envios WHERE oferta_id = ? AND status IN ('enviado', 'simulado') GROUP BY destino")
    .all(ofertaId) as Array<{ destino: string; em: string; vezes: number }>;
  return Object.fromEntries(linhas.map((l) => [l.destino, { em: l.em, vezes: l.vezes }]));
}

/**
 * Uma decisao que vale para um canal ou para os tres. "mandar" sai agora no que der; o que a trava segurar (intervalo do
 * WhatsApp, horario, limite do dia) fica na fila daquele destino.
 */
export async function decidirNosCanais(ofertaId: string, acao: "mandar" | "fila" | "tirar", canal?: Canal): Promise<{ ok: boolean; detalhe: string }> {
  // Pedir para mandar e o ok da pessoa: a Sala de quebra deixa de segurar
  if (acao !== "tirar") decidir(ofertaId, "liberada");
  if (!canal || acao !== "tirar") anotarEscolha(ofertaId, acao !== "tirar");
  const meus = (d: DestinoFunil) => (!canal || canalDoDestino(d.jid) === canal) && d.status !== "enviada";
  const alvos = destinosDaOferta(ofertaId).filter(meus);
  if (!alvos.length) return { ok: false, detalhe: destinosDoFunil(canal).length ? "Ela já saiu em todos." : "Nenhum destino ligado." };
  if (acao === "tirar") {
    for (const d of alvos) moverNaEsteira(d.jid, ofertaId, "descartada");
    return { ok: true, detalhe: canal ? "Tirada da fila." : "Tirada de todos os canais." };
  }
  const estado = getDbGrupos().prepare("SELECT status FROM grupo_esteira WHERE jid = ? AND oferta_id = ?");
  let sairam = 0;
  let ficaram = 0;
  let motivo = "";
  for (const d of alvos) {
    moverNaEsteira(d.jid, ofertaId, "fila");
    if (acao === "mandar") {
      const r = await enviarDoGrupo(d.jid, { ofertaId });
      if (r.enviadas) {
        sairam++;
        continue;
      }
      motivo ||= r.detalhe;
      // Link sem a tag da pessoa sai da fila sozinho: ali nao adianta esperar
      if ((estado.get(d.jid, ofertaId) as { status: string } | undefined)?.status !== "fila") continue;
    }
    ficaram++;
  }
  const naFila = ficaram === 1 ? "Na fila de 1 destino." : `Na fila de ${ficaram} destinos.`;
  if (acao === "fila") return { ok: true, detalhe: naFila };
  const saiu = sairam ? `Saiu em ${sairam === 1 ? "1 destino" : `${sairam} destinos`}.` : "";
  return { ok: sairam > 0, detalhe: [saiu, ficaram && naFila, motivo].filter(Boolean).join(" ") };
}
