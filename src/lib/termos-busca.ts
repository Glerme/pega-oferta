export type LojaBusca = "aliexpress" | "shopee" | "mercadolivre" | "amazon";
export const LOJAS_BUSCA: LojaBusca[] = ["aliexpress", "shopee", "mercadolivre", "amazon"];
/** Lojas de um grupo novo: Mercado Livre e Amazon so entram quando alguem as marca (e ha credencial). */
export const LOJAS_PADRAO: LojaBusca[] = ["aliexpress", "shopee"];
export const NOMES_LOJAS: Record<LojaBusca, string> = {
  aliexpress: "AliExpress", shopee: "Shopee", mercadolivre: "Mercado Livre", amazon: "Amazon",
};
export const LIMITES_BUSCA = {
  termos: 20,
  tamanhoTermo: 80,
  paginas: 3,
  porPagina: 50,
  intervaloMinHoras: 1,
  intervaloMaxHoras: 48,
} as const;

/** Uma busca por linha (ou virgula), sem repetir, minusculas. */
export function lerTermosBusca(texto: string): string[] {
  const vistos = new Set<string>();
  for (const t of texto.split(/[\n,]/)) {
    const termo = t.trim().replace(/\s+/g, " ").toLowerCase().slice(0, LIMITES_BUSCA.tamanhoTermo);
    if (termo) vistos.add(termo);
  }
  return Array.from(vistos).slice(0, LIMITES_BUSCA.termos);
}


/** Corpo do PUT: o ajuste que saiu do rascunho vai como null, porque o servidor guarda o que nao for mencionado. */
export function filtrosTermosParaSalvar<T>(salvos: Record<string, T>, rascunho: Record<string, T>): Record<string, T | null> {
  const apagados = Object.keys(salvos).filter((termo) => !(termo in rascunho)).map((termo) => [termo, null] as const);
  return { ...rascunho, ...Object.fromEntries(apagados) };
}
