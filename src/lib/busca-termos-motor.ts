import { formatarMoeda } from "./afiliado";
import { getDbV3, registrarPrecoHistorico } from "./db-v3";
import { notaOferta, type DadosNota } from "./nota-oferta";
import { ehLojaBusca, LOJAS_BUSCA, type LojaBusca } from "./termos-busca";
import {
  centavosParaReais,
  formatarCentavos,
  LIMITE_PRECO_CENTAVOS,
  LIMITE_PRECO_REAIS,
  limparSobrescritasTermo,
  normalizarTermoChave,
  precoAtendeTetoAlvo,
  reaisParaCentavos,
  resolverFiltrosTermo,
  validarFiltrosGrupoETermos,
  type CampoHerdavel,
  type FiltrosPadraoGrupo,
  type FiltrosResolvidosTermo,
  type MensagemValidacaoBusca,
  type RegraTermoBusca,
  type ResultadoValidacaoBusca,
} from "./busca-termos-regras";

export {
  centavosParaReais,
  formatarCentavos,
  LIMITE_PRECO_CENTAVOS,
  LIMITE_PRECO_REAIS,
  limparSobrescritasTermo,
  normalizarTermoChave,
  precoAtendeTetoAlvo,
  reaisParaCentavos,
  resolverFiltrosTermo,
  validarFiltrosGrupoETermos,
  type CampoHerdavel,
  type FiltrosPadraoGrupo,
  type FiltrosResolvidosTermo,
  type MensagemValidacaoBusca,
  type RegraTermoBusca,
  type ResultadoValidacaoBusca,
};

export type LojaBuscaExpandida = LojaBusca;
export const LOJAS_BUSCA_EXPANDIDA: readonly LojaBusca[] = LOJAS_BUSCA;
export const MIN_OBSERVACOES_HISTORICO = 2;

export const POLITICA_HISTORICO_LOJA: Record<
  LojaBusca,
  { permiteHistorico: boolean; motivoRestricao?: string }
> = {
  aliexpress: { permiteHistorico: true },
  shopee: { permiteHistorico: true },
  mercadolivre: { permiteHistorico: true },
  amazon: {
    permiteHistorico: false,
    motivoRestricao: "Histórico indisponível por política da Amazon Creators API (cache máximo de 24h, sem banco histórico).",
  },
};

export function ehLojaBuscaExpandida(loja: string): loja is LojaBusca {
  return ehLojaBusca(loja);
}

/** Respeita restricoes da API de origem (Amazon proibe banco de historico de precos). */
export function permiteHistoricoPreco(loja: string): boolean {
  if (!ehLojaBusca(loja)) return true;
  return POLITICA_HISTORICO_LOJA[loja].permiteHistorico;
}

export function motivoRestricaoHistorico(loja: string): string | null {
  if (!ehLojaBusca(loja)) return null;
  return POLITICA_HISTORICO_LOJA[loja].motivoRestricao || null;
}

/**
 * Identidade exata por produto e variante (quando informada pela API).
 * Sem variante, preserva o formato legado "<loja>:<id>" de historico_precos e hash_dedup.
 */
export function chaveIdentidadeProduto(loja: string, id: string, varianteId?: string | null): string {
  const lojaLimpa = loja.trim().toLowerCase();
  const idLimpo = id.trim();
  const varLimpa = (varianteId || "").trim();
  if (!lojaLimpa || !idLimpo) return "";
  return varLimpa ? `${lojaLimpa}:${idLimpo}:${varLimpa}` : `${lojaLimpa}:${idLimpo}`;
}

// ---------- Avaliacao de item buscado contra filtros + preco-alvo ----------

export interface ItemAvaliacaoBusca {
  loja: LojaBusca;
  titulo: string;
  preco: number | null | undefined;
  desconto: number | null;
  urlProduto: string;
  vendas: number | null;
  avaliacao: number | null;
}

export interface ResultadoAvaliacaoItem {
  aprovado: boolean;
  motivo:
    | null
    | "incompleto"
    | "loja"
    | "preco_desconhecido"
    | "preco_alvo"
    | "desconto"
    | "preco_min"
    | "preco_max"
    | "vendas"
    | "avaliacao";
  atingiu_alvo: boolean;
  preco_desconhecido: boolean;
}

/**
 * Avalia um item frente aos filtros resolvidos do termo.
 * Regra critica: preco desconhecido (<= 0 / null / NaN) NUNCA e aprovado.
 */
export function avaliarItemBusca(
  item: ItemAvaliacaoBusca,
  filtros: FiltrosResolvidosTermo
): ResultadoAvaliacaoItem {
  if (!item.titulo.trim() || !item.urlProduto.trim()) {
    return { aprovado: false, motivo: "incompleto", atingiu_alvo: false, preco_desconhecido: !(Number(item.preco) > 0) };
  }
  if (filtros.lojas.length > 0 && !filtros.lojas.includes(item.loja)) {
    return { aprovado: false, motivo: "loja", atingiu_alvo: false, preco_desconhecido: !(Number(item.preco) > 0) };
  }

  const preco = Number(item.preco);
  const precoValido = Number.isFinite(preco) && preco > 0;
  if (!precoValido) {
    return { aprovado: false, motivo: "preco_desconhecido", atingiu_alvo: false, preco_desconhecido: true };
  }

  const temAlvo = filtros.preco_alvo_centavos !== null && filtros.preco_alvo_centavos > 0;
  if (temAlvo && !precoAtendeTetoAlvo(preco, filtros.preco_alvo_centavos)) {
    return { aprovado: false, motivo: "preco_alvo", atingiu_alvo: false, preco_desconhecido: false };
  }
  if (filtros.desconto_min > 0 && (item.desconto || 0) < filtros.desconto_min) {
    return { aprovado: false, motivo: "desconto", atingiu_alvo: temAlvo, preco_desconhecido: false };
  }
  if (filtros.preco_min > 0 && Math.round(preco * 100) < Math.round(filtros.preco_min * 100)) {
    return { aprovado: false, motivo: "preco_min", atingiu_alvo: temAlvo, preco_desconhecido: false };
  }
  if (filtros.preco_max > 0 && Math.round(preco * 100) > Math.round(filtros.preco_max * 100)) {
    return { aprovado: false, motivo: "preco_max", atingiu_alvo: temAlvo, preco_desconhecido: false };
  }
  // Vendas e avaliacao so filtram quando a loja informa esses dados.
  if (filtros.vendas_min > 0 && item.vendas !== null && item.vendas < filtros.vendas_min) {
    return { aprovado: false, motivo: "vendas", atingiu_alvo: temAlvo, preco_desconhecido: false };
  }
  if (filtros.avaliacao_min > 0 && item.avaliacao !== null && item.avaliacao < filtros.avaliacao_min) {
    return { aprovado: false, motivo: "avaliacao", atingiu_alvo: temAlvo, preco_desconhecido: false };
  }

  return { aprovado: true, motivo: null, atingiu_alvo: temAlvo, preco_desconhecido: false };
}

// ---------- Historico de precos (reuso de historico_precos e db-v3) ----------

export interface ObservacaoPreco {
  preco: number;
  criado_em: string;
}

export interface ResumoHistoricoPreco {
  status: "suficiente" | "insuficiente" | "restrito_api";
  total_coletas: number;
  media_anterior: number | null;
  mediana_anterior: number | null;
  menor_anterior: number | null;
  menor_30d: number | null;
  variacao_media_pct: number | null;
  eh_menor_historico: boolean;
  texto: string;
}

function arredondar2(n: number): number {
  return Math.round(n * 100) / 100;
}

function mediana(valores: number[]): number {
  const ord = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ord.length / 2);
  return ord.length % 2 === 1 ? ord[meio] : (ord[meio - 1] + ord[meio]) / 2;
}

/**
 * Calcula referencia de preco usando APENAS observacoes anteriores do mesmo produto/variante.
 * Nunca inventa percentual quando o historico e insuficiente ou restrito pela API de origem.
 */
export function resumoHistoricoPreco(
  observacoesAnteriores: ObservacaoPreco[],
  precoAtual: number,
  loja: string,
  agoraMs = Date.now()
): ResumoHistoricoPreco {
  if (!permiteHistoricoPreco(loja)) {
    return {
      status: "restrito_api",
      total_coletas: 0,
      media_anterior: null,
      mediana_anterior: null,
      menor_anterior: null,
      menor_30d: null,
      variacao_media_pct: null,
      eh_menor_historico: false,
      texto: motivoRestricaoHistorico(loja) || "Histórico indisponível por política da API da loja.",
    };
  }

  const validas = observacoesAnteriores.filter((o) => Number.isFinite(o.preco) && o.preco > 0);
  if (validas.length < MIN_OBSERVACOES_HISTORICO) {
    return {
      status: "insuficiente",
      total_coletas: validas.length,
      media_anterior: null,
      mediana_anterior: null,
      menor_anterior: null,
      menor_30d: null,
      variacao_media_pct: null,
      eh_menor_historico: false,
      texto:
        validas.length === 0
          ? "Histórico insuficiente (1ª coleta deste item — sem base de comparação anterior)."
          : "Histórico insuficiente (1 coleta anterior — precisa de pelo menos 2 coletas anteriores).",
    };
  }

  const precos = validas.map((o) => o.preco);
  const media = arredondar2(precos.reduce((s, p) => s + p, 0) / precos.length);
  const med = arredondar2(mediana(precos));
  const menor = arredondar2(Math.min(...precos));
  const limite30d = agoraMs - 30 * 86_400_000;
  const precos30d = validas
    .filter((o) => {
      const t = Date.parse(o.criado_em);
      return Number.isFinite(t) && t >= limite30d;
    })
    .map((o) => o.preco);
  const menor30d = precos30d.length ? arredondar2(Math.min(...precos30d)) : menor;

  const precoValido = Number.isFinite(precoAtual) && precoAtual > 0;
  const variacao = precoValido && media > 0 ? Math.round(((precoAtual - media) / media) * 100) : null;
  const ehMenor = precoValido && Math.round(precoAtual * 100) <= Math.round(menor * 100);

  let texto = `Na média anterior (${formatarMoeda(media)} em ${validas.length} coletas)`;
  if (variacao !== null && variacao < 0) {
    texto = `${Math.abs(variacao)}% abaixo da média anterior (${formatarMoeda(media)} em ${validas.length} coletas)`;
  } else if (variacao !== null && variacao > 0) {
    texto = `${variacao}% acima da média anterior (${formatarMoeda(media)} em ${validas.length} coletas)`;
  }
  if (menor30d > 0) {
    texto += ` · Menor em 30d: ${formatarMoeda(menor30d)}`;
  }

  return {
    status: "suficiente",
    total_coletas: validas.length,
    media_anterior: media,
    mediana_anterior: med,
    menor_anterior: menor,
    menor_30d: menor30d,
    variacao_media_pct: variacao,
    eh_menor_historico: ehMenor,
    texto,
  };
}

/**
 * Grava uma observacao valida em historico_precos (db-v3), respeitando politica da loja.
 * Pode ser chamada em itens repetidos para enriquecer historico sem reenfileirar duplicatas.
 */
export function registrarObservacaoPreco(loja: string, hashDedup: string, preco: number): boolean {
  if (!permiteHistoricoPreco(loja)) return false;
  if (!hashDedup || !Number.isFinite(preco) || preco <= 0) return false;
  registrarPrecoHistorico(hashDedup, preco);
  return true;
}

/** Le observacoes ANTERIORES do mesmo produto/variante em historico_precos (db-v3). */
export function lerObservacoesAnteriores(
  hashDedup: string,
  antesDeIso?: string
): ObservacaoPreco[] {
  if (!hashDedup) return [];
  const db = getDbV3();
  if (antesDeIso) {
    return db
      .prepare("SELECT preco, criado_em FROM historico_precos WHERE hash_dedup = ? AND criado_em < ? ORDER BY criado_em ASC")
      .all(hashDedup, antesDeIso) as unknown as ObservacaoPreco[];
  }
  return db
    .prepare("SELECT preco, criado_em FROM historico_precos WHERE hash_dedup = ? ORDER BY criado_em ASC")
    .all(hashDedup) as unknown as ObservacaoPreco[];
}

// ---------- Priorizacao explicavel apenas nas ofertas das buscas ----------

export type NivelPrioridade = "alta" | "media" | "baixa";

export interface PrioridadeBusca {
  pontuacao: number;
  nota_base: number;
  ajuste_historico: number;
  ajuste_alvo: number;
  prioridade: NivelPrioridade;
  atingiu_alvo: boolean;
  motivos: string[];
}

export function avaliarPrioridadeBusca(entrada: {
  oferta: DadosNota;
  historico: ResumoHistoricoPreco;
  preco_alvo_centavos?: number | null;
  vendas?: number | null;
  avaliacao?: number | null;
}): PrioridadeBusca {
  const { nota: notaBase } = notaOferta(entrada.oferta);
  const motivos: string[] = [];
  let ajusteAlvo = 0;
  let ajusteHistorico = 0;

  const temAlvo = entrada.preco_alvo_centavos !== undefined && entrada.preco_alvo_centavos !== null && entrada.preco_alvo_centavos > 0;
  const atingiuAlvo = temAlvo && precoAtendeTetoAlvo(entrada.oferta.preco, entrada.preco_alvo_centavos);

  if (atingiuAlvo && entrada.preco_alvo_centavos) {
    ajusteAlvo = 25;
    const igual = Math.round(entrada.oferta.preco * 100) === Math.round(entrada.preco_alvo_centavos);
    motivos.push(
      igual
        ? `bateu o teto inclusivo (${formatarMoeda(entrada.oferta.preco)} ≤ ${formatarCentavos(entrada.preco_alvo_centavos)})`
        : `abaixo do preço-alvo (${formatarMoeda(entrada.oferta.preco)} ≤ ${formatarCentavos(entrada.preco_alvo_centavos)})`
    );
  }

  if (entrada.historico.status === "suficiente") {
    const variacao = entrada.historico.variacao_media_pct ?? 0;
    if (entrada.historico.eh_menor_historico) {
      ajusteHistorico = 20;
      motivos.push("menor preço registrado");
    } else if (variacao <= -15) {
      ajusteHistorico = 15;
      motivos.push(`${Math.abs(variacao)}% abaixo do histórico`);
    } else if (variacao <= -5) {
      ajusteHistorico = 8;
      motivos.push(`${Math.abs(variacao)}% abaixo do histórico`);
    } else if (variacao >= 10) {
      ajusteHistorico = -10;
      motivos.push(`${variacao}% acima do histórico`);
    }
  } else if (entrada.historico.status === "insuficiente") {
    motivos.push("histórico insuficiente");
  } else {
    motivos.push("histórico indisponível pela API");
  }

  if (entrada.oferta.desconto_pct && entrada.oferta.desconto_pct > 0) {
    motivos.push(`${Math.round(entrada.oferta.desconto_pct)}% OFF`);
  }
  if (entrada.avaliacao !== undefined && entrada.avaliacao !== null && entrada.avaliacao > 0) {
    motivos.push(`nota ${entrada.avaliacao.toFixed(1).replace(".", ",")}★`);
  }
  if (entrada.vendas !== undefined && entrada.vendas !== null && entrada.vendas > 0) {
    motivos.push(`${entrada.vendas} vendas`);
  }
  if (motivos.length === 0) {
    motivos.push(`nota da oferta ${notaBase}`);
  }

  const pontuacao = Math.max(0, Math.min(150, notaBase + ajusteAlvo + ajusteHistorico));
  const prioridade: NivelPrioridade = atingiuAlvo || pontuacao >= 75 ? "alta" : pontuacao >= 45 ? "media" : "baixa";

  return {
    pontuacao,
    nota_base: notaBase,
    ajuste_historico: ajusteHistorico,
    ajuste_alvo: ajusteAlvo,
    prioridade,
    atingiu_alvo: atingiuAlvo,
    motivos,
  };
}

export interface ItemOrdenavelFila {
  id: string;
  criado_em: string;
  ehBusca: boolean;
  pontuacaoBusca: number;
  notaBase: number;
}

/**
 * Reordena EXCLUSIVAMENTE os slots das ofertas vindas da busca por termos.
 * Demais fontes (RSS, Promobit, Pechinchou, Telegram, Espelho) permanecem exatamente nas posicoes
 * e ordem originais. Desempate estavel e deterministico: pontuacao -> notaBase -> criado_em -> id.
 */
export function ordenarFilaComPrioridadeBusca<T extends ItemOrdenavelFila>(itens: readonly T[]): T[] {
  const buscas = itens.filter((i) => i.ehBusca).sort(
    (a, b) =>
      b.pontuacaoBusca - a.pontuacaoBusca ||
      b.notaBase - a.notaBase ||
      b.criado_em.localeCompare(a.criado_em) ||
      a.id.localeCompare(b.id)
  );
  let idxBusca = 0;
  return itens.map((item) => (item.ehBusca ? buscas[idxBusca++] : item));
}
