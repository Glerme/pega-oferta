export type LojaBusca = "aliexpress" | "shopee";
export const LOJAS_BUSCA: LojaBusca[] = ["aliexpress", "shopee"];
export const NOMES_LOJAS = { aliexpress: "AliExpress", shopee: "Shopee" };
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

