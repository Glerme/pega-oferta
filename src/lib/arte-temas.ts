/**
 * Temas das artes "Achado" (story e posts): paleta de 5 cores e arte de fundo opcional.
 * Puro (sem banco), para a tela e os testes usarem; quem grava e le e o arte-story.tsx.
 */

export interface Paleta {
  fundo: string;
  destaque: string;
  texto: string;
  texto_2: string;
  cartao: string;
}

export interface TemaArte {
  id: string;
  nome: string;
  paleta: Paleta;
  /** Arquivo em dados/artes (vazio = so a cor de fundo). */
  fundo_arte: string;
}

export interface Temas {
  padrao: string;
  temas: TemaArte[];
}

export const CAMPOS_PALETA: Array<[keyof Paleta, string]> = [
  ["fundo", "Fundo"],
  ["destaque", "Destaque"],
  ["texto", "Texto"],
  ["texto_2", "Texto de apoio"],
  ["cartao", "Cartão da foto"],
];

export const PALETAS_PRONTAS: Array<{ nome: string; paleta: Paleta }> = [
  { nome: "Noite vermelha", paleta: { fundo: "#0d0e12", destaque: "#e5242b", texto: "#ffffff", texto_2: "#9ca3af", cartao: "#ffffff" } },
  { nome: "Papel", paleta: { fundo: "#f7f5f0", destaque: "#b45309", texto: "#181614", texto_2: "#57524b", cartao: "#ffffff" } },
  { nome: "Oceano", paleta: { fundo: "#0b1b2b", destaque: "#22b8cf", texto: "#ffffff", texto_2: "#94a9bd", cartao: "#ffffff" } },
  { nome: "Mata", paleta: { fundo: "#0f1f17", destaque: "#2fbf71", texto: "#f2f7f4", texto_2: "#93a89b", cartao: "#ffffff" } },
  { nome: "Rosa", paleta: { fundo: "#fff1f5", destaque: "#db2777", texto: "#2a0f1c", texto_2: "#7a5566", cartao: "#ffffff" } },
  { nome: "Ouro", paleta: { fundo: "#111111", destaque: "#f5b301", texto: "#ffffff", texto_2: "#a3a3a3", cartao: "#ffffff" } },
];

export const TEMAS_INICIAIS: Temas = {
  padrao: "principal",
  temas: [{ id: "principal", nome: "Principal", paleta: { ...PALETAS_PRONTAS[0].paleta }, fundo_arte: "" }],
};

const RE_COR = /^#[0-9a-f]{6}$/i;
const RE_ID = /^[a-z0-9-]{1,40}$/;
/** Mesmo formato dos arquivos de dados/fotos: sha1 + extensao, sem caminho. */
export const RE_ARQUIVO_ARTE = /^[a-f0-9]{40}\.(jpg|png|webp)$/;
const MAX_TEMAS = 30;

/** Confere a lista vinda da tela. Devolve o erro em vez de salvar algo quebrado. */
export function validarTemas(bruto: unknown): { temas: Temas } | { erro: string } {
  const b = (bruto && typeof bruto === "object" ? bruto : {}) as { padrao?: unknown; temas?: unknown };
  if (!Array.isArray(b.temas) || b.temas.length === 0) return { erro: "Crie pelo menos um tema." };
  if (b.temas.length > MAX_TEMAS) return { erro: `No máximo ${MAX_TEMAS} temas.` };
  const temas: TemaArte[] = [];
  for (const item of b.temas as unknown[]) {
    const t = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const id = typeof t.id === "string" ? t.id : "";
    if (!RE_ID.test(id)) return { erro: "Tema com identificador inválido." };
    if (temas.some((x) => x.id === id)) return { erro: "Dois temas com o mesmo identificador." };
    const nome = typeof t.nome === "string" ? t.nome.trim().slice(0, 40) : "";
    if (!nome) return { erro: "Dê um nome a cada tema." };
    const p = (t.paleta && typeof t.paleta === "object" ? t.paleta : {}) as Record<string, unknown>;
    const paleta = {} as Paleta;
    for (const [campo, rotulo] of CAMPOS_PALETA) {
      const cor = typeof p[campo] === "string" ? (p[campo] as string).trim() : "";
      if (!RE_COR.test(cor)) return { erro: `${rotulo} do tema "${nome}" inválido. Use o formato #rrggbb.` };
      paleta[campo] = cor.toLowerCase();
    }
    const fundo = typeof t.fundo_arte === "string" ? t.fundo_arte : "";
    if (fundo && !RE_ARQUIVO_ARTE.test(fundo)) return { erro: `Arte de fundo do tema "${nome}" inválida.` };
    temas.push({ id, nome, paleta, fundo_arte: fundo });
  }
  const padrao = temas.some((t) => t.id === b.padrao) ? (b.padrao as string) : temas[0].id;
  return { temas: { padrao, temas } };
}

/** Id de tema novo. Sem crypto.randomUUID: ele nao existe no painel aberto por http com IP (contexto nao seguro). */
export function novoIdTema(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(0, 40);
}

/** Tema pedido, ou o padrao se o id nao existe. */
export function escolherTema(temas: Temas, id?: string | null): TemaArte {
  return temas.temas.find((t) => t.id === id) || temas.temas.find((t) => t.id === temas.padrao) || temas.temas[0];
}

/** Preto ou branco, o que ler melhor sobre a cor (luminancia relativa, WCAG). */
export function corSobre(hex: string): string {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
  return l > 0.4 ? "#111111" : "#ffffff";
}

/** Dia no fuso do Brasil (AAAA-MM-DD): o contador de achados zera a cada dia. */
export function diaBrasil(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
}

export interface ContadorAchados {
  dia: string;
  ids: string[];
}

/**
 * Numero do "ACHADO 0N" da oferta no dia: a mesma oferta sempre ganha o mesmo numero,
 * cada oferta nova ganha o proximo. Sem reservar (previa), so mostra qual seria.
 */
export function numerarAchado(
  contador: ContadorAchados | null,
  ofertaId: string | undefined,
  reservar: boolean,
  dia: string
): { numero: number; contador: ContadorAchados } {
  const atual = contador && contador.dia === dia && Array.isArray(contador.ids) ? contador : { dia, ids: [] };
  if (!ofertaId) return { numero: atual.ids.length + 1, contador: atual };
  const pos = atual.ids.indexOf(ofertaId);
  if (pos >= 0) return { numero: pos + 1, contador: atual };
  if (!reservar) return { numero: atual.ids.length + 1, contador: atual };
  const ids = [...atual.ids, ofertaId];
  return { numero: ids.length, contador: { dia, ids } };
}
