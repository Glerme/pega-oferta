/**
 * Liga as regras das outras redes aos canais do Buffer na esteira, e calcula a previa
 * ("com essas regras, quantas ofertas passariam") para a tela de regras.
 */
import { getDb } from "./db";
import { atualizarGrupo, classificarOfertasPendentes, ehDestinoRede, listarGrupos, motivoDescarte } from "./grupos";
import { notaOferta } from "./nota-oferta";
import type { RegrasRedes } from "./regras-redes";

/** Passa os filtros das regras para um canal (refaz a fila dele na hora). */
export function aplicarRegrasNoCanal(jid: string, regras: RegrasRedes) {
  atualizarGrupo(jid, {
    nichos: regras.nichos,
    lojas: regras.lojas,
    desconto_min: regras.desconto_min,
    preco_min: regras.preco_min,
    preco_max: regras.preco_max,
  });
}

export function aplicarRegrasEmTodos(regras: RegrasRedes): number {
  const canais = listarGrupos().filter((g) => ehDestinoRede(g.jid));
  for (const g of canais) aplicarRegrasNoCanal(g.jid, regras);
  return canais.length;
}

export interface PreviaRegras {
  analisadas: number;
  passariam: number;
  /** Media de posts por dia que as regras deixariam passar (ultimos 3 dias). */
  por_dia: number;
  motivos: Array<{ motivo: string; n: number }>;
  melhores: Array<{ id: string; titulo: string; loja: string; preco: number; imagem_url: string; nota: number; desconto: number }>;
  faixas: number[];
}

/** Roda as regras nas ofertas dos ultimos 3 dias, sem salvar nada. */
export function previaDasRegras(regras: RegrasRedes): PreviaRegras {
  classificarOfertasPendentes();
  const desde = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const ofertas = getDb()
    .prepare(
      `SELECT id, titulo, loja, preco, preco_antigo, imagem_url, desconto_pct, cupom, url_afiliado, nichos,
              (SELECT m.mercadolivre_tag FROM marcas m WHERE m.id = ofertas.marca_id) AS ml_tag
       FROM ofertas WHERE exemplo = 0 AND status != 'descartada' AND criado_em >= ? ORDER BY criado_em DESC LIMIT 1500`
    )
    .all(desde) as unknown as Array<{
    id: string;
    titulo: string;
    loja: string;
    preco: number;
    preco_antigo: number | null;
    imagem_url: string;
    desconto_pct: number | null;
    cupom: string;
    url_afiliado: string;
    nichos: string | null;
    ml_tag: string | null;
  }>;
  const canal = {
    nichos: regras.nichos,
    lojas: regras.lojas,
    desconto_min: regras.desconto_min,
    preco_min: regras.preco_min,
    preco_max: regras.preco_max,
  };
  const motivos = new Map<string, number>();
  const passaram: PreviaRegras["melhores"] = [];
  // Quantas ofertas em cada faixa de nota (0-9, 10-19 ... 90-100), para o grafico
  const faixas = Array.from({ length: 10 }, () => 0);
  for (const o of ofertas) {
    const { nota } = notaOferta(o);
    faixas[Math.min(9, Math.floor(nota / 10))]++;
    const motivo = motivoDescarte(canal, o, regras);
    if (motivo) {
      // Agrupa "Nota 42 (minimo 60)" e parecidos num motivo so
      const chave = motivo.replace(/^Nota \d+ .*/, "Nota abaixo do mínimo").replace(/^Desconto \d+% .*/, "Desconto abaixo do mínimo")
        .replace("Fora do nicho do grupo", "Fora dos nichos escolhidos")
        .replace(/ desmarcada no grupo$/, " desmarcada");
      motivos.set(chave, (motivos.get(chave) || 0) + 1);
    } else {
      passaram.push({ id: o.id, titulo: o.titulo, loja: o.loja, preco: o.preco, imagem_url: o.imagem_url, nota, desconto: Number(o.desconto_pct) || 0 });
    }
  }
  passaram.sort((a, b) => b.nota - a.nota);
  return {
    analisadas: ofertas.length,
    passariam: passaram.length,
    por_dia: Math.round(passaram.length / 3),
    motivos: Array.from(motivos, ([motivo, n]) => ({ motivo, n })).sort((a, b) => b.n - a.n).slice(0, 5),
    melhores: passaram.slice(0, 8),
    faixas,
  };
}
