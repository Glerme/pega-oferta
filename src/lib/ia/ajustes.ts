// O que o piloto pode mudar. Tudo que a IA pede passa por aqui.

export type Ajuste =
  | { acao: "corte"; valor: number }
  | { acao: "intervalo" | "desconto"; alvo: string; valor: number }
  | { acao: "segurar"; alvo: string }
  | { acao: "fonte"; alvo: string };

interface Operacao {
  destinos: Array<{ jid: string; posts: number; cliques: number; vendas: number; intervalo_min: number; desconto_min: number }>;
  fontes: Array<{ id: string; lixo: number; total: number }>;
}

/** O que a IA pediu, conferido: so botao que existe, alvo que existe, passo pequeno e motivo que os numeros sustentam. */
export function conferirAjuste(r: { acao?: unknown; alvo?: unknown; valor?: unknown }, op: Operacao, c: { modo: string; corte: number }): Ajuste | null {
  const valor = Math.round(Number(r.valor));
  const n = Number(r.alvo) - 1;
  if (r.acao === "corte") {
    const novo = Math.min(85, Math.max(40, Math.min(c.corte + 10, Math.max(c.corte - 10, valor))));
    return c.modo === "decide" && Number.isFinite(valor) && novo !== c.corte ? { acao: "corte", valor: novo } : null;
  }
  if (r.acao === "fonte") {
    const f = op.fontes[n];
    return f && f.lixo * 10 >= f.total * 3 ? { acao: "fonte", alvo: f.id } : null;
  }
  const d = op.destinos[n];
  if (!d) return null;
  if (r.acao === "segurar") return d.posts >= 30 && !d.cliques && !d.vendas ? { acao: "segurar", alvo: d.jid } : null;
  if (r.acao === "intervalo" && Number.isFinite(valor)) {
    const novo = Math.min(240, Math.max(5, Math.min(Math.max(10, d.intervalo_min * 2), Math.max(Math.ceil(d.intervalo_min / 2), valor))));
    return novo !== d.intervalo_min ? { acao: "intervalo", alvo: d.jid, valor: novo } : null;
  }
  if (r.acao === "desconto" && Number.isFinite(valor)) {
    const novo = Math.min(60, Math.max(0, Math.min(d.desconto_min + 10, Math.max(d.desconto_min - 10, valor))));
    return novo !== d.desconto_min ? { acao: "desconto", alvo: d.jid, valor: novo } : null;
  }
  return null;
}
