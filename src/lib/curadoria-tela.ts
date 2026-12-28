import { NOMES_LOJAS, type LojaDetectada } from "./afiliado";
import { abrirNotas, comissoesReais, getDbCuradoria, lerCuradoria, totalDeEscolhas, type OfertaComNota } from "./curadoria";
import { inicioDoDiaISO } from "./disparador";
import { PASSOU_NA_QUEBRA } from "./grupos";

const LOJAS: LojaDetectada[] = ["amazon", "mercadolivre", "shopee", "aliexpress"];

/** O assunto Curadoria em Sua IA. */
export function curadoriaParaTela() {
  const { modo, corte, comissoes } = lerCuradoria();
  const reais = comissoesReais();
  const notaDe = abrirNotas();
  const hoje = getDbCuradoria()
    .prepare(
      `SELECT o.id, o.titulo, o.loja, o.preco, o.preco_antigo, o.desconto_pct, o.cupom, o.imagem_url FROM ofertas o
       WHERE o.exemplo = 0 AND o.status IN ('nova', 'aprovada') AND o.criado_em >= ? AND ${PASSOU_NA_QUEBRA} ORDER BY o.criado_em DESC LIMIT 400`
    )
    .all(inicioDoDiaISO()) as unknown as Array<OfertaComNota & { imagem_url: string }>;
  return {
    modo,
    corte,
    escolhas: totalDeEscolhas(),
    lojas: LOJAS.map((id) => ({ id, nome: NOMES_LOJAS[id] || id, informada: comissoes[id] || 0, real: reais[id] || 0 })),
    melhores: hoje
      .map((o) => ({ ...o, ...notaDe(o) }))
      .sort((a, b) => b.nota - a.nota)
      // O mesmo produto por duas fontes aparece uma vez so
      .filter((o, i, todas) => todas.findIndex((x) => x.titulo.toLowerCase() === o.titulo.toLowerCase()) === i)
      .slice(0, 5)
      .map(({ id, titulo, preco, imagem_url, nota, ganho, porque }) => ({ id, titulo, preco, imagem_url, nota, ganho, porque })),
  };
}
export type CuradoriaNaTela = ReturnType<typeof curadoriaParaTela>;
