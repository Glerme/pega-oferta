import type { EventoZap } from "./conversas";
import { getDb } from "./db";
import { gruposParaMandar, linkDoGrupo } from "./mandar";
import { NICHOS_POR_ID, lerListaNichos } from "./nichos";
import { ErroZap, pedirAoZap } from "./zap";

// Qual grupo mandar para quem pediu o link: o primeiro da ordem com vaga, que a pessoa ainda nao esta e que da para convidar.

/** Lotacao maxima de um grupo do WhatsApp. */
const CABEM = 1024;
/** Convite ja mandado ainda vira gente entrando: para um pouco antes de lotar. */
const FOLGA = 10;

export interface GrupoComVaga {
  id: string;
  nome: string;
  /** 0 = nao deu para contar. */
  pessoas: number;
  cabem: number;
  cheio: boolean;
  dentro: boolean;
  nichos: string;
}

export async function gruposComVaga(e?: Pick<EventoZap, "jid" | "telefone">): Promise<GrupoComVaga[]> {
  const agora = await pedirAoZap<{ grupos: Array<{ jid: string; total: number; dentro: boolean }> }>("/vagas", { jid: e?.jid, telefone: e?.telefone }, 8_000).then((r) => r.grupos, () => []);
  const nichosDe = getDb().prepare("SELECT nichos FROM grupos_auto WHERE jid = ?");
  const colado = getDb().prepare("SELECT membros_atuais, limite_membros FROM grupos_cascata WHERE id = ? OR LOWER(TRIM(nome_grupo)) = ? ORDER BY id = ? DESC LIMIT 1");
  return gruposParaMandar().map(({ id, nome }) => {
    // O mesmo grupo em dois numeros: basta um deles ver a pessoa la dentro
    const vistos = agora.filter((g) => g.jid === id);
    const c = colado.get(id, nome.trim().toLowerCase(), id) as { membros_atuais: number; limite_membros: number } | undefined;
    const pessoas = vistos.length ? Math.max(...vistos.map((g) => g.total)) : c?.membros_atuais || 0;
    const cabem = Math.min(c?.limite_membros || CABEM, CABEM);
    const nichos = lerListaNichos((nichosDe.get(id) as { nichos: string } | undefined)?.nichos || "");
    return { id, nome, pessoas, cabem, cheio: pessoas >= cabem - (cabem > 100 ? FOLGA : 0), dentro: vistos.some((g) => g.dentro), nichos: nichos.map((n) => NICHOS_POR_ID.get(n)?.nome || "").join(" ") };
  });
}

const limpo = (t: string) => ` ${t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")}`;

/** Poe na frente os que falam do assunto pedido. A ordem escolhida continua valendo dentro de cada parte. */
export function porAssunto<T extends { nome: string; nichos: string }>(grupos: T[], tema: string): T[] {
  const palavras = limpo(tema).split(" ").filter((p) => p.length > 3 && !/^(ofertas?|promoc|cupo|whats|desconto)/.test(p)).map((p) => ` ${p.replace(/s$/, "")}`);
  const fala = (g: T) => palavras.some((p) => limpo(`${g.nome} ${g.nichos}`).includes(p));
  return palavras.length ? [...grupos.filter(fala), ...grupos.filter((g) => !fala(g))] : grupos;
}

/** O texto com nome e link, ou "" se nao tem grupo nenhum para mandar. */
export async function conviteLivre(ordem: string[] | null, e: Pick<EventoZap, "jid" | "telefone">, tema = ""): Promise<string> {
  const todos = await gruposComVaga(e);
  const escolhidos = ordem ? ordem.flatMap((id) => todos.filter((g) => g.id === id)) : todos;
  if (!escolhidos.length) return "";
  const comVaga = porAssunto(escolhidos.filter((g) => !g.cheio), tema);
  const avisar = (quando: string) =>
    getDb().prepare("INSERT INTO configuracoes (chave, valor) VALUES ('convite_travado', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(quando);
  if (!comVaga.length) {
    avisar(new Date().toISOString());
    return "O grupo está cheio agora.";
  }
  // Quem ja esta em um recebe o proximo; se esta em todos, recebe o primeiro (deve ser para passar adiante)
  for (const g of [...comVaga.filter((x) => !x.dentro), ...comVaga.filter((x) => x.dentro)]) {
    try {
      const texto = await linkDoGrupo(g.id);
      avisar("");
      return texto;
    } catch (erro) {
      // Nao e admin, grupo apagado, link revogado: tenta o seguinte
      if (!(erro instanceof ErroZap)) throw erro;
    }
  }
  avisar(new Date().toISOString());
  return "";
}
