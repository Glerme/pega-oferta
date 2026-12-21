import { gerarId } from "./db";
import { getDbV3 } from "./db-v3";

/**
 * Preco-alvo, historico e prioridade da busca por termos. A regra de ranking e pura (testavel);
 * o resto le e grava no mesmo historico_precos que as outras fontes ja usam.
 */

export interface RankBusca {
  /** 0 = sem prioridade (ordem normal da fila), 2 = menor preco ja visto, 3 = preco-alvo atingido. */
  prioridade: 0 | 2 | 3;
  motivo: string;
  /** Queda em % sobre o menor preco anterior (0 sem historico). */
  queda: number;
}

const reais = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;

/**
 * Preco-alvo vale com `preco <= alvo` (inclusivo). "Menor preco" e estrito (`preco < menor anterior`)
 * e so existe com historico anterior: sem observacao antes, nunca vira "menor preco".
 */
export function classificarPreco(preco: number, anterior: number | null, alvo: number | null): RankBusca {
  const queda = anterior && anterior > preco ? Math.round(((anterior - preco) / anterior) * 10_000) / 100 : 0;
  const bateuAlvo = Boolean(alvo && alvo > 0 && preco > 0 && preco <= alvo);
  const novoMinimo = anterior !== null && preco > 0 && preco < anterior;
  if (bateuAlvo && novoMinimo) {
    return { prioridade: 3, queda, motivo: `Preço-alvo de ${reais(alvo!)} atingido (${reais(preco)}) e menor preço já visto (antes ${reais(anterior!)})` };
  }
  if (bateuAlvo) return { prioridade: 3, queda, motivo: `Preço-alvo de ${reais(alvo!)} atingido (${reais(preco)})` };
  if (novoMinimo) return { prioridade: 2, queda, motivo: `Menor preço já visto (${reais(preco)}, antes ${reais(anterior!)})` };
  return { prioridade: 0, queda: 0, motivo: "" };
}

/** Menor preco observado ANTES do instante dado (estritamente anterior), ou null sem historico. */
export function menorPrecoAnterior(hashDedup: string, antesDe: string): number | null {
  const row = getDbV3()
    .prepare("SELECT MIN(preco) AS menor FROM historico_precos WHERE hash_dedup = ? AND preco > 0 AND criado_em < ?")
    .get(hashDedup, antesDe) as { menor: number | null } | undefined;
  return row?.menor ?? null;
}

/** Toda oferta vista pela busca vira uma observacao, repetida ou nao: a fila nao muda por isso. */
export function registrarObservacaoBusca(hashDedup: string, preco: number, termo: string, quando: string) {
  if (!hashDedup || !(preco > 0)) return;
  getDbV3()
    .prepare("INSERT INTO historico_precos (id, hash_dedup, preco, criado_em, origem, termo) VALUES (?, ?, ?, ?, 'busca', ?)")
    .run(gerarId("hst"), hashDedup, preco, quando, termo);
}

export function gravarPrioridadeBusca(
  jid: string,
  ofertaId: string,
  rank: RankBusca,
  item: { desconto: number | null; vendas: number | null; avaliacao: number | null },
  termo: string,
  quando: string
) {
  if (!rank.prioridade || !jid) return;
  getDbV3()
    .prepare(
      `INSERT OR REPLACE INTO oferta_busca_rank (jid, oferta_id, prioridade, motivo, queda, desconto, vendas, avaliacao, termo, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(jid, ofertaId, rank.prioridade, rank.motivo, rank.queda, item.desconto ?? 0, item.vendas ?? 0, item.avaliacao ?? 0, termo, quando);
}

/**
 * Junta e ordena a fila (a consulta precisa ter o grupo_esteira como x: a prioridade e do grupo que buscou): quem nao tem prioridade tem tudo 0 e cai na ordem de sempre
 * (mais recente primeiro); o hash so desempata, para a ordem nao mudar de uma leitura para outra.
 */
export const JOIN_PRIORIDADE_BUSCA = "LEFT JOIN oferta_busca_rank rb ON rb.oferta_id = o.id AND rb.jid = x.jid";
export const ORDEM_PRIORIDADE_BUSCA =
  "COALESCE(rb.prioridade, 0) DESC, COALESCE(rb.queda, 0) DESC, COALESCE(rb.desconto, 0) DESC, COALESCE(rb.vendas, 0) DESC, COALESCE(rb.avaliacao, 0) DESC, o.criado_em DESC, o.hash_dedup ASC";
