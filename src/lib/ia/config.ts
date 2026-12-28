import { getDbQuebra } from "../quebra";
import { chamar, custo, ErroIa, PROVEDORES, type MensagemIa, type ProvedorIa } from "./modelo";

export interface AcessoIa {
  provedor: ProvedorIa | "";
  chave: string;
  modelo: string;
  url: string;
}
export interface ConfigIa extends AcessoIa {
  /** Assume quando a principal falha. */
  reserva: AcessoIa | null;
  /** Na duvida: a IA so da a opiniao, ou ja libera e joga fora sozinha. */
  duvidosas: "opina" | "decide";
  titulos: boolean;
  /** Teto por dia, em dolar. */
  teto: number;
}

const PADRAO: ConfigIa = { provedor: "", chave: "", modelo: "", url: "", reserva: null, duvidosas: "opina", titulos: true, teto: 1 };
/** Modelo sem preco na tabela nao da para somar em dolar: o teto vira numero de chamadas. */
const CHAMADAS_SEM_PRECO = 200;

let tabela: unknown = null;
export function getDbIa() {
  const db = getDbQuebra();
  if (tabela === db) return db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS ia_gasto (
      dia TEXT NOT NULL,
      modelo TEXT NOT NULL,
      chamadas INTEGER NOT NULL DEFAULT 0,
      entrada INTEGER NOT NULL DEFAULT 0,
      saida INTEGER NOT NULL DEFAULT 0,
      usd REAL NOT NULL DEFAULT 0,
      sem_preco INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (dia, modelo)
    );
  `);
  tabela = db;
  return db;
}

export function lerIa(): ConfigIa {
  const v = (getDbIa().prepare("SELECT valor FROM configuracoes WHERE chave = 'ia'").get() as { valor: string } | undefined)?.valor;
  try {
    return { ...PADRAO, ...(v ? (JSON.parse(v) as Partial<ConfigIa>) : {}) };
  } catch {
    return PADRAO;
  }
}

export function salvarIa(c: Partial<ConfigIa>) {
  getDbIa()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES ('ia', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(JSON.stringify({ ...lerIa(), ...c }));
}

export const iaLigada = () => {
  const c = lerIa();
  return Boolean(c.provedor && c.modelo);
};

const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export function gastoDeHoje(): { usd: number; chamadas: number; semPreco: number } {
  const g = getDbIa()
    .prepare("SELECT COALESCE(SUM(usd), 0) AS usd, COALESCE(SUM(chamadas), 0) AS chamadas, COALESCE(SUM(sem_preco), 0) AS semPreco FROM ia_gasto WHERE dia = ?")
    .get(hoje()) as { usd: number; chamadas: number; semPreco: number };
  return { ...g };
}

export function passouDoTeto(c = lerIa()): boolean {
  const g = gastoDeHoje();
  return g.usd >= c.teto || g.semPreco >= CHAMADAS_SEM_PRECO;
}

/**
 * O que esta acontecendo com a IA agora. Fica no processo, e nao no modulo: o Next carrega uma copia deste arquivo para as
 * telas e outra para o que roda sozinho, e uma nao via o que a outra guardava.
 */
interface AgoraIa {
  erro: string;
  /** Deu erro: a rodada sozinha espera ate aqui. */
  descansaAte: number;
  /** A principal falhou: ate aqui responde a reserva, para nao esperar o erro dela a cada pergunta. */
  principalVoltaEm: number;
}
const processo = globalThis as typeof globalThis & { __pegaIa?: AgoraIa };
export const agoraIa = (processo.__pegaIa ??= { erro: "", descansaAte: 0, principalVoltaEm: 0 });
export const esquecerErro = () => void Object.assign(agoraIa, { erro: "", descansaAte: 0, principalVoltaEm: 0 });

/** O que a tela pode ver. A chave nunca volta para o navegador. */
export function iaParaTela() {
  const { chave, reserva, ...c } = lerIa();
  return { ...c, reserva: reserva?.provedor ? { nome: PROVEDORES[reserva.provedor].nome, modelo: reserva.modelo } : null, usando_reserva: Date.now() < agoraIa.principalVoltaEm, tem_chave: Boolean(chave), ligada: iaLigada(), nome: c.provedor ? PROVEDORES[c.provedor].nome : "", gasto: gastoDeHoje(), no_teto: iaLigada() && passouDoTeto() };
}

/** Pergunta para a IA ligada, respeita o teto e anota o gasto. Se ela falhar, a reserva responde. */
export async function perguntar(sistema: string, mensagens: MensagemIa[], maxTokens?: number): Promise<string> {
  const c = lerIa();
  if (!c.provedor || !c.modelo) throw new ErroIa("Ligue uma IA primeiro.");
  if (passouDoTeto(c)) throw new ErroIa("A IA chegou no teto de hoje. Amanhã ela volta, ou aumente o teto.");
  const reserva = c.reserva?.provedor ? c.reserva : null;
  let usada: AcessoIa = reserva && Date.now() < agoraIa.principalVoltaEm ? reserva : c;
  const pedir = () => chamar({ provedor: usada.provedor as ProvedorIa, chave: usada.chave, modelo: usada.modelo, url: usada.url, sistema, mensagens, maxTokens });
  const r = await pedir().catch((e) => {
    if (!reserva) throw e;
    console.error(`[ia] ${usada.modelo} falhou, indo para a outra:`, e instanceof Error ? e.message : e);
    if (usada === c) agoraIa.principalVoltaEm = Date.now() + 10 * 60_000;
    else agoraIa.principalVoltaEm = 0;
    usada = usada === c ? reserva : c;
    return pedir();
  });
  const usd = r.usd ?? custo(usada.provedor as ProvedorIa, usada.modelo, r.entrada, r.saida);
  getDbIa()
    .prepare(
      `INSERT INTO ia_gasto (dia, modelo, chamadas, entrada, saida, usd, sem_preco) VALUES (?, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(dia, modelo) DO UPDATE SET chamadas = chamadas + 1, entrada = entrada + excluded.entrada,
         saida = saida + excluded.saida, usd = usd + excluded.usd, sem_preco = sem_preco + excluded.sem_preco`
    )
    .run(hoje(), usada.modelo, r.entrada, r.saida, usd ?? 0, Number(usd == null));
  if (!r.texto) throw new ErroIa("A IA não respondeu nada. Tente de novo.");
  return r.texto;
}
