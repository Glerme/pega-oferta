/**
 * Regras das outras redes (Instagram, X, Threads...): o que entra na fila dos canais do Buffer.
 * Rede social pune quantidade; aqui a pessoa escolhe a qualidade: nota minima, nichos, lojas,
 * limite por dia, horario e quantos dias sem repetir o mesmo produto.
 */
import { getDb } from "./db";
import { NICHOS_POR_ID } from "./nichos";
import { ehLojaOficial, type LojaOficial } from "./afiliado";

export type NivelSelecao = "tudo" | "boas" | "bombas" | "personalizado";

export const NOTA_DO_NIVEL: Record<Exclude<NivelSelecao, "personalizado">, number> = { tudo: 0, boas: 60, bombas: 80 };

export interface RegrasRedes {
  nivel: NivelSelecao;
  nota_min: number;
  nichos: string[];
  lojas: LojaOficial[];
  desconto_min: number;
  preco_min: number;
  preco_max: number;
  /** Posts por dia em cada canal. 0 = sem limite (so as travas gerais). */
  limite_dia: number;
  horario_inicio: string;
  horario_fim: string;
  /** Dias sem repetir o mesmo produto no mesmo canal. 0 = pode repetir. */
  nao_repetir_dias: number;
}

export const REGRAS_PADRAO: RegrasRedes = {
  nivel: "boas",
  nota_min: 60,
  nichos: [],
  lojas: [],
  desconto_min: 0,
  preco_min: 0,
  preco_max: 0,
  limite_dia: 8,
  horario_inicio: "09:00",
  horario_fim: "22:00",
  nao_repetir_dias: 7,
};

const CHAVE = "regras_redes";
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validarRegras(bruto: unknown): { regras: RegrasRedes } | { erro: string } {
  const b = (bruto && typeof bruto === "object" ? bruto : {}) as Partial<Record<keyof RegrasRedes, unknown>>;
  const num = (v: unknown, padrao: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
  };
  const nivel: NivelSelecao = ["tudo", "boas", "bombas", "personalizado"].includes(String(b.nivel)) ? (b.nivel as NivelSelecao) : "boas";
  const inicio = typeof b.horario_inicio === "string" ? b.horario_inicio : REGRAS_PADRAO.horario_inicio;
  const fim = typeof b.horario_fim === "string" ? b.horario_fim : REGRAS_PADRAO.horario_fim;
  if (!RE_HORA.test(inicio) || !RE_HORA.test(fim)) return { erro: "Horário inválido. Use o formato 09:00." };
  const preco_min = num(b.preco_min, 0, 0, 1_000_000);
  const preco_max = num(b.preco_max, 0, 0, 1_000_000);
  if (preco_max > 0 && preco_max < preco_min) return { erro: "O preço máximo está abaixo do mínimo." };
  return {
    regras: {
      nivel,
      nota_min: nivel === "personalizado" ? num(b.nota_min, 60, 0, 100) : NOTA_DO_NIVEL[nivel],
      nichos: Array.isArray(b.nichos) ? Array.from(new Set(b.nichos.map(String).filter((n) => NICHOS_POR_ID.has(n)))) : [],
      lojas: Array.isArray(b.lojas) ? Array.from(new Set(b.lojas.map(String).filter((l): l is LojaOficial => ehLojaOficial(l)))) : [],
      desconto_min: num(b.desconto_min, 0, 0, 95),
      preco_min,
      preco_max,
      limite_dia: num(b.limite_dia, REGRAS_PADRAO.limite_dia, 0, 100),
      horario_inicio: inicio,
      horario_fim: fim,
      nao_repetir_dias: num(b.nao_repetir_dias, REGRAS_PADRAO.nao_repetir_dias, 0, 60),
    },
  };
}

export function lerRegrasRedes(): RegrasRedes {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(CHAVE) as { valor: string } | undefined;
  if (!row) return { ...REGRAS_PADRAO };
  try {
    const r = validarRegras(JSON.parse(row.valor));
    return "regras" in r ? r.regras : { ...REGRAS_PADRAO };
  } catch {
    return { ...REGRAS_PADRAO };
  }
}

export function salvarRegrasRedes(regras: RegrasRedes) {
  getDb()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(CHAVE, JSON.stringify(regras));
}
