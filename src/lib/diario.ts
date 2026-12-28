import { lerCuradoria, salvarCuradoria } from "./curadoria";
import { gerarId } from "./db";
import { atualizarGrupo, getDbGrupos, type GrupoAuto } from "./grupos";
import { soltar } from "./pausas";

// O que foi feito por voce: a IA, o piloto e os agentes ligados pela API. Cada linha diz quem, o que e por que, e guarda como voltar.

type Linha = { jid: string; oferta_id: string; status: string | null; motivo: string; manual: number };
/** Como estava antes. So entra o que da para desfazer: mensagem que ja saiu nao volta. */
export interface Volta {
  esteira?: Linha[];
  corte?: number;
  grupo?: { jid: string; antes: Partial<Pick<GrupoAuto, "desconto_min" | "intervalo_envio_min">> };
  fonte?: string;
  pausa?: string;
}
export interface Anotacao {
  quem: string;
  fez: string;
  porque?: string;
  ofertaId?: string;
  volta?: Volta;
  /** Sugestao do piloto: o que fazer se voce aceitar. */
  sugestao?: unknown;
}
export interface LinhaDoDiario {
  id: string;
  em: string;
  quem: string;
  fez: string;
  porque: string;
  oferta_id: string;
  estado: "feito" | "desfeito" | "sugestao" | "recusado";
  volta: boolean;
}

let pronta: unknown = null;
export function getDbDiario() {
  const db = getDbGrupos();
  if (pronta !== db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS diario (
        id TEXT PRIMARY KEY,
        em TEXT NOT NULL,
        quem TEXT NOT NULL,
        fez TEXT NOT NULL,
        porque TEXT NOT NULL DEFAULT '',
        oferta_id TEXT NOT NULL DEFAULT '',
        estado TEXT NOT NULL DEFAULT 'feito',
        volta TEXT NOT NULL DEFAULT '',
        sugestao TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_diario_em ON diario(em);
    `);
    pronta = db;
  }
  return db;
}

export function anotar(a: Anotacao) {
  const db = getDbDiario();
  const agora = new Date();
  db.prepare("INSERT INTO diario (id, em, quem, fez, porque, oferta_id, estado, volta, sugestao) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    gerarId("dia"),
    agora.toISOString(),
    a.quem.slice(0, 60),
    a.fez.slice(0, 300),
    (a.porque || "").slice(0, 300),
    a.ofertaId || "",
    a.sugestao ? "sugestao" : "feito",
    a.volta ? JSON.stringify(a.volta) : "",
    a.sugestao ? JSON.stringify(a.sugestao) : ""
  );
  db.prepare("DELETE FROM diario WHERE em < ?").run(new Date(agora.getTime() - 60 * 86_400_000).toISOString());
}

export function lerDiario(quantas = 80): LinhaDoDiario[] {
  return (getDbDiario().prepare("SELECT id, em, quem, fez, porque, oferta_id, estado, volta != '' AS volta FROM diario ORDER BY em DESC, rowid DESC LIMIT ?").all(quantas) as unknown as LinhaDoDiario[]).map((l) => ({ ...l, volta: Boolean(l.volta) }));
}

/** Como cada oferta esta agora nesses destinos, para poder voltar. */
export function retratoDaEsteira(ofertas: string[], jids: string[]): Linha[] {
  const ler = getDbDiario().prepare("SELECT status, motivo, manual FROM grupo_esteira WHERE jid = ? AND oferta_id = ?");
  return ofertas.flatMap((oferta_id) =>
    jids.map((jid) => {
      const l = ler.get(jid, oferta_id) as Pick<Linha, "status" | "motivo" | "manual"> | undefined;
      return { jid, oferta_id, status: l?.status ?? null, motivo: l?.motivo || "", manual: Number(l?.manual) || 0 };
    })
  );
}

export function desfazer(id: string): { ok: boolean; detalhe: string } {
  const db = getDbDiario();
  const l = db.prepare("SELECT volta FROM diario WHERE id = ? AND estado = 'feito' AND volta != ''").get(id) as { volta: string } | undefined;
  if (!l) return { ok: false, detalhe: "Isso não dá mais para desfazer." };
  const v = JSON.parse(l.volta) as Volta;
  let saiu = 0;
  for (const e of v.esteira ?? []) {
    // Ja foi postada nesse meio tempo: nao volta para a fila, senao sairia duas vezes
    if ((db.prepare("SELECT status FROM grupo_esteira WHERE jid = ? AND oferta_id = ?").get(e.jid, e.oferta_id) as { status: string } | undefined)?.status === "enviada") {
      saiu++;
      continue;
    }
    if (e.status === null) db.prepare("DELETE FROM grupo_esteira WHERE jid = ? AND oferta_id = ?").run(e.jid, e.oferta_id);
    else db.prepare("UPDATE grupo_esteira SET status = ?, motivo = ?, manual = ?, atualizado_em = ? WHERE jid = ? AND oferta_id = ?").run(e.status, e.motivo, e.manual, new Date().toISOString(), e.jid, e.oferta_id);
  }
  if (v.corte !== undefined && v.corte !== lerCuradoria().corte) salvarCuradoria({ corte: v.corte });
  if (v.grupo) atualizarGrupo(v.grupo.jid, v.grupo.antes);
  if (v.fonte) db.prepare("UPDATE fontes SET ativa = 1 WHERE id = ?").run(v.fonte);
  if (v.pausa) soltar(v.pausa);
  db.prepare("UPDATE diario SET estado = 'desfeito' WHERE id = ?").run(id);
  return { ok: true, detalhe: saiu ? `Desfeito, menos ${saiu === 1 ? "1 que já saiu" : `${saiu} que já saíram`}.` : "Desfeito." };
}
