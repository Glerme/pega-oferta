import { ehLojaBusca, LIMITES_BUSCA, type LojaBusca } from "./termos-busca";

/**
 * Regras puras (seguras para cliente e servidor, sem imports Node) da busca por termos:
 * - Preco-alvo em centavos (teto inclusivo; preco desconhecido nunca aprovado).
 * - Heranca de filtros do grupo para cada termo (campo omitido/null herda padrao).
 * - Validacao compartilhada entre API (400) e UI inline.
 */

export const LIMITE_PRECO_REAIS = 1_000_000;
export const LIMITE_PRECO_CENTAVOS = LIMITE_PRECO_REAIS * 100;

const formatadorBrl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarReais(valor: number): string {
  return formatadorBrl.format(valor);
}

export function formatarCentavos(centavos: number): string {
  return formatadorBrl.format(Math.round(centavos) / 100);
}

export function normalizarTermoChave(termo: string, limite: number = LIMITES_BUSCA.tamanhoTermo): string {
  return termo.trim().replace(/\s+/g, " ").toLowerCase().slice(0, limite);
}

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

export interface FiltrosPadraoGrupo {
  lojas: LojaBusca[];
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
  lojas?: LojaBusca[] | null;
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

/** "Voltar ao padrao do grupo": limpa sobrescritas do termo (por padrao limpa tambem preco_alvo). */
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

function validarNumeroFaixa(valor: number | null | undefined, min: number, max: number): boolean {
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
      mensagem: `O preço mínimo (${formatarReais(padrao.preco_min)}) não pode ser maior que o preço máximo (${formatarReais(padrao.preco_max)}).`,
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
      const validas = r.lojas.filter((l) => ehLojaBusca(l));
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
        mensagem: `O preço mínimo (${formatarReais(resolvido.preco_min)}) não pode ser maior que o preço máximo (${formatarReais(resolvido.preco_max)}).`,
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
        mensagem: `O preço-alvo (${formatarCentavos(resolvido.preco_alvo_centavos)}) está abaixo do preço mínimo (${formatarReais(resolvido.preco_min)}): nenhuma oferta atingirá o alvo.`,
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
        mensagem: `O teto máximo (${formatarReais(resolvido.preco_max)}) cortará ofertas antes do preço-alvo (${formatarCentavos(resolvido.preco_alvo_centavos)}).`,
      });
    }
  }

  return { valido: erros.length === 0, erros, avisos };
}
