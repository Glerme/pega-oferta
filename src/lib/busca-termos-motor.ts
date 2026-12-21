import { formatarMoeda } from "./afiliado";
import { getDbV3, registrarPrecoHistorico } from "./db-v3";
import { notaOferta, type DadosNota } from "./nota-oferta";

/**
 * Motor puro + utilitarios de historico (db-v3) para a busca por termos (ENG-23):
 * - Identidade exata por produto/variante e politica de historico por loja (Amazon bloqueada por contrato).
 * - Preco-alvo opcional em centavos (teto inclusivo; preco desconhecido nunca aprovado com teto/faixa).
 * - Filtros por termo com heranca de padroes omitidos do grupo e validacao compartilhada servidor/UI.
 * - Resumo de historico anterior (ou historico insuficiente / restrito pela API).
 * - Priorizacao explicavel exclusivamente nas posicoes de ofertas vindas da busca, preservando demais fontes.
 */

export type LojaBuscaExpandida = "aliexpress" | "shopee" | "mercadolivre" | "amazon";
export const LOJAS_BUSCA_EXPANDIDA: readonly LojaBuscaExpandida[] = [
  "aliexpress",
  "shopee",
  "mercadolivre",
  "amazon",
];

export const MIN_OBSERVACOES_HISTORICO = 2;
export const LIMITE_PRECO_REAIS = 1_000_000;
export const LIMITE_PRECO_CENTAVOS = LIMITE_PRECO_REAIS * 100;

export const POLITICA_HISTORICO_LOJA: Record<
  LojaBuscaExpandida,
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

export function ehLojaBuscaExpandida(loja: string): loja is LojaBuscaExpandida {
  return (LOJAS_BUSCA_EXPANDIDA as readonly string[]).includes(loja);
}

/** Respeita restricoes da API de origem (Amazon proibe banco de historico de precos). */
export function permiteHistoricoPreco(loja: string): boolean {
  if (!ehLojaBuscaExpandida(loja)) return true;
  return POLITICA_HISTORICO_LOJA[loja].permiteHistorico;
}

export function motivoRestricaoHistorico(loja: string): string | null {
  if (!ehLojaBuscaExpandida(loja)) return null;
  return POLITICA_HISTORICO_LOJA[loja].motivoRestricao || null;
}

/** Normaliza o termo para chave estavel (mesma regra de lerTermosBusca). */
export function normalizarTermoChave(termo: string, limite = 80): string {
  return termo.trim().replace(/\s+/g, " ").toLowerCase().slice(0, limite);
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

// ---------- Centavos e preco-alvo inclusivo ----------

export function reaisParaCentavos(valor: number | null | undefined): number | null {
  if (valor === null || valor === undefined) return null;
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

export function centavosParaReais(centavos: number | null | undefined): number | null {
  if (centavos === null || centavos === undefined) return null;
  const n = Number(centavos);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n) / 100;
}

export function formatarCentavos(centavos: number): string {
  return formatarMoeda(Math.round(centavos) / 100);
}

/**
 * Teto inclusivo em centavos (ex.: alvo R$ 40,00 = 4000 centavos aceita R$ 40,00 e rejeita R$ 40,01).
 * Preco desconhecido (null, NaN, <= 0) NUNCA e aprovado quando existe teto.
 */
export function precoAtendeTetoAlvo(
  precoReais: number | null | undefined,
  precoAlvoCentavos: number | null | undefined
): boolean {
  if (precoAlvoCentavos === null || precoAlvoCentavos === undefined || precoAlvoCentavos <= 0) return true;
  if (precoReais === null || precoReais === undefined) return false;
  const n = Number(precoReais);
  if (!Number.isFinite(n) || n <= 0) return false;
  return Math.round(n * 100) <= Math.round(precoAlvoCentavos);
}

// ---------- Filtros por termo e grupo com heranca ----------

export interface FiltrosPadraoGrupo {
  lojas: LojaBuscaExpandida[];
  desconto_min: number;
  preco_min: number;
  preco_max: number;
  vendas_min: number;
  avaliacao_min: number;
}

export interface RegraTermoBusca {
  termo: string;
  /** Preco-alvo opcional em centavos (null/undefined = sem alvo). */
  preco_alvo_centavos?: number | null;
  /** null/undefined em qualquer campo abaixo = herda o padrao do grupo. */
  lojas?: LojaBuscaExpandida[] | null;
  desconto_min?: number | null;
  preco_min?: number | null;
  preco_max?: number | null;
  vendas_min?: number | null;
  avaliacao_min?: number | null;
}

export type CampoHerdavel = "lojas" | "desconto_min" | "preco_min" | "preco_max" | "vendas_min" | "avaliacao_min";

export interface FiltrosResolvidosTermo extends FiltrosPadraoGrupo {
  termo: string;
  preco_alvo_centavos: number | null;
  personalizado: boolean;
  campos_herdados: Record<CampoHerdavel, boolean>;
}

/** Resolve filtros efetivos de um termo herdando qualquer campo omitido/null do padrao do grupo. */
export function resolverFiltrosTermo(
  padrao: FiltrosPadraoGrupo,
  regra?: Partial<RegraTermoBusca> | null
): FiltrosResolvidosTermo {
  const temLojas = regra?.lojas !== undefined && regra?.lojas !== null;
  const temDesconto = regra?.desconto_min !== undefined && regra?.desconto_min !== null;
  const temPrecoMin = regra?.preco_min !== undefined && regra?.preco_min !== null;
  const temPrecoMax = regra?.preco_max !== undefined && regra?.preco_max !== null;
  const temVendas = regra?.vendas_min !== undefined && regra?.vendas_min !== null;
  const temAvaliacao = regra?.avaliacao_min !== undefined && regra?.avaliacao_min !== null;
  const alvo =
    regra?.preco_alvo_centavos !== undefined && regra?.preco_alvo_centavos !== null && regra.preco_alvo_centavos > 0
      ? Math.round(regra.preco_alvo_centavos)
      : null;

  const campos_herdados: Record<CampoHerdavel, boolean> = {
    lojas: !temLojas,
    desconto_min: !temDesconto,
    preco_min: !temPrecoMin,
    preco_max: !temPrecoMax,
    vendas_min: !temVendas,
    avaliacao_min: !temAvaliacao,
  };

  return {
    termo: normalizarTermoChave(regra?.termo || ""),
    lojas: temLojas ? [...regra!.lojas!] : [...padrao.lojas],
    desconto_min: temDesconto ? Number(regra!.desconto_min) : padrao.desconto_min,
    preco_min: temPrecoMin ? Number(regra!.preco_min) : padrao.preco_min,
    preco_max: temPrecoMax ? Number(regra!.preco_max) : padrao.preco_max,
    vendas_min: temVendas ? Number(regra!.vendas_min) : padrao.vendas_min,
    avaliacao_min: temAvaliacao ? Number(regra!.avaliacao_min) : padrao.avaliacao_min,
    preco_alvo_centavos: alvo,
    personalizado: Object.values(campos_herdados).some((herdado) => !herdado) || alvo !== null,
    campos_herdados,
  };
}

/** "Voltar ao padrao do grupo": limpa sobrescritas do termo (por padrao limpa tambem preco_alvo, configuravel). */
export function limparSobrescritasTermo(
  regra: RegraTermoBusca,
  opcoes: { manterPrecoAlvo?: boolean } = {}
): RegraTermoBusca {
  return {
    termo: normalizarTermoChave(regra.termo),
    preco_alvo_centavos: opcoes.manterPrecoAlvo ? (regra.preco_alvo_centavos ?? null) : null,
    lojas: null,
    desconto_min: null,
    preco_min: null,
    preco_max: null,
    vendas_min: null,
    avaliacao_min: null,
  };
}

export interface MensagemValidacaoBusca {
  escopo: "grupo" | "termo";
  termo?: string;
  campo: "lojas" | "desconto_min" | "preco_min" | "preco_max" | "preco_alvo_centavos" | "vendas_min" | "avaliacao_min";
  mensagem: string;
}

export interface ResultadoValidacaoBusca {
  valido: boolean;
  erros: MensagemValidacaoBusca[];
  avisos: MensagemValidacaoBusca[];
}

function validarNumeroFaixa(
  valor: number | null | undefined,
  min: number,
  max: number
): boolean {
  if (valor === null || valor === undefined) return true;
  return typeof valor === "number" && Number.isFinite(valor) && valor >= min && valor <= max;
}

/** Validacao compartilhada entre API (400) e UI inline (bloqueia Salvar quando ha erro). */
export function validarFiltrosGrupoETermos(
  padrao: FiltrosPadraoGrupo,
  regras: RegraTermoBusca[] = []
): ResultadoValidacaoBusca {
  const erros: MensagemValidacaoBusca[] = [];
  const avisos: MensagemValidacaoBusca[] = [];

  if (!validarNumeroFaixa(padrao.desconto_min, 0, 99)) {
    erros.push({ escopo: "grupo", campo: "desconto_min", mensagem: "Desconto mínimo do grupo deve ficar entre 0% e 99%." });
  }
  if (!validarNumeroFaixa(padrao.preco_min, 0, LIMITE_PRECO_REAIS)) {
    erros.push({ escopo: "grupo", campo: "preco_min", mensagem: "Preço mínimo do grupo inválido." });
  }
  if (!validarNumeroFaixa(padrao.preco_max, 0, LIMITE_PRECO_REAIS)) {
    erros.push({ escopo: "grupo", campo: "preco_max", mensagem: "Preço máximo do grupo inválido." });
  }
  if (padrao.preco_min > 0 && padrao.preco_max > 0 && padrao.preco_min > padrao.preco_max) {
    erros.push({
      escopo: "grupo",
      campo: "preco_min",
      mensagem: `O preço mínimo (${formatarMoeda(padrao.preco_min)}) não pode ser maior que o preço máximo (${formatarMoeda(padrao.preco_max)}).`,
    });
  }
  if (!validarNumeroFaixa(padrao.vendas_min, 0, 10_000_000)) {
    erros.push({ escopo: "grupo", campo: "vendas_min", mensagem: "Vendas mínimas do grupo inválidas." });
  }
  if (!validarNumeroFaixa(padrao.avaliacao_min, 0, 5)) {
    erros.push({ escopo: "grupo", campo: "avaliacao_min", mensagem: "Nota mínima do grupo deve ficar entre 0 e 5,0." });
  }

  for (const r of regras) {
    const termo = normalizarTermoChave(r.termo);
    if (!termo) continue;

    if (r.lojas !== undefined && r.lojas !== null) {
      const validas = r.lojas.filter((l) => ehLojaBuscaExpandida(l));
      if (validas.length === 0 || validas.length !== r.lojas.length) {
        erros.push({
          escopo: "termo",
          termo,
          campo: "lojas",
          mensagem: "Escolha pelo menos uma loja válida para o termo ou volte ao padrão do grupo.",
        });
      }
    }
    if (!validarNumeroFaixa(r.desconto_min, 0, 99)) {
      erros.push({ escopo: "termo", termo, campo: "desconto_min", mensagem: "Desconto do termo deve ficar entre 0% e 99%." });
    }
    if (!validarNumeroFaixa(r.preco_min, 0, LIMITE_PRECO_REAIS)) {
      erros.push({ escopo: "termo", termo, campo: "preco_min", mensagem: "Preço mínimo do termo inválido." });
    }
    if (!validarNumeroFaixa(r.preco_max, 0, LIMITE_PRECO_REAIS)) {
      erros.push({ escopo: "termo", termo, campo: "preco_max", mensagem: "Preço máximo do termo inválido." });
    }
    if (!validarNumeroFaixa(r.vendas_min, 0, 10_000_000)) {
      erros.push({ escopo: "termo", termo, campo: "vendas_min", mensagem: "Vendas mínimas do termo inválidas." });
    }
    if (!validarNumeroFaixa(r.avaliacao_min, 0, 5)) {
      erros.push({ escopo: "termo", termo, campo: "avaliacao_min", mensagem: "Nota mínima do termo deve ficar entre 0 e 5,0." });
    }
    if (
      r.preco_alvo_centavos !== undefined &&
      r.preco_alvo_centavos !== null &&
      (!Number.isInteger(r.preco_alvo_centavos) || r.preco_alvo_centavos < 1 || r.preco_alvo_centavos > LIMITE_PRECO_CENTAVOS)
    ) {
      erros.push({
        escopo: "termo",
        termo,
        campo: "preco_alvo_centavos",
        mensagem: "Preço-alvo do termo deve ser um valor positivo em reais.",
      });
    }

    const resolvido = resolverFiltrosTermo(padrao, r);
    if (resolvido.preco_min > 0 && resolvido.preco_max > 0 && resolvido.preco_min > resolvido.preco_max) {
      erros.push({
        escopo: "termo",
        termo,
        campo: "preco_min",
        mensagem: `O preço mínimo (${formatarMoeda(resolvido.preco_min)}) não pode ser maior que o preço máximo (${formatarMoeda(resolvido.preco_max)}).`,
      });
    }
    if (
      resolvido.preco_alvo_centavos !== null &&
      resolvido.preco_min > 0 &&
      resolvido.preco_alvo_centavos < Math.round(resolvido.preco_min * 100)
    ) {
      erros.push({
        escopo: "termo",
        termo,
        campo: "preco_alvo_centavos",
        mensagem: `O preço-alvo (${formatarCentavos(resolvido.preco_alvo_centavos)}) está abaixo do preço mínimo (${formatarMoeda(resolvido.preco_min)}): nenhuma oferta atingirá o alvo.`,
      });
    }
    if (
      resolvido.preco_alvo_centavos !== null &&
      resolvido.preco_max > 0 &&
      resolvido.preco_alvo_centavos > Math.round(resolvido.preco_max * 100)
    ) {
      avisos.push({
        escopo: "termo",
        termo,
        campo: "preco_alvo_centavos",
        mensagem: `O teto máximo (${formatarMoeda(resolvido.preco_max)}) cortará ofertas antes do preço-alvo (${formatarCentavos(resolvido.preco_alvo_centavos)}).`,
      });
    }
  }

  return { valido: erros.length === 0, erros, avisos };
}

// ---------- Avaliacao de item buscado contra filtros + preco-alvo ----------

export interface ItemAvaliacaoBusca {
  loja: LojaBuscaExpandida;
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
