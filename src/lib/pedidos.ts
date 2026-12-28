import { ofertasDosPedidos } from "./busca";
import { mesmoTelefone } from "./comandos";
import { conversasLigadas, getDbConversas } from "./conversas";
import { getConfigOperacao } from "./db";
import type { CrmContato } from "./db-v3";
import { abrirNotas, type OfertaComNota } from "./curadoria";
import { anotar } from "./diario";
import { dentroDaJanela, emModoTeste } from "./disparador";
import { PASSOU_NA_QUEBRA } from "./grupos";
import { prepararOferta } from "./mandar";
import { oQueEstaSeguro } from "./pausas";
import { conferirAntesDeSair } from "./quebra";
import { responderNaConversa } from "./responder-sozinho";

// "Air fryer até 300": guarda o que a pessoa pediu e procura por ela. Avisar sozinho comeca desligado.

/** Limites que protegem o numero. */
const POR_DIA = 30;
const POR_PESSOA_HORAS = 24;

let pronta: unknown = null;
function banco() {
  const db = getDbConversas();
  if (pronta !== db) {
    db.exec("CREATE TABLE IF NOT EXISTS avisos_de_pedido (contato_id TEXT NOT NULL, oferta_id TEXT NOT NULL, em TEXT NOT NULL, PRIMARY KEY (contato_id, oferta_id)); CREATE INDEX IF NOT EXISTS idx_avisos_em ON avisos_de_pedido(em)");
    pronta = db;
  }
  return db;
}
export const avisaSozinho = () => (banco().prepare("SELECT valor FROM configuracoes WHERE chave = 'avisar_pedidos'").get() as { valor: string } | undefined)?.valor === "true";
export const salvarAvisaSozinho = (sim: boolean) =>
  void banco().prepare("INSERT INTO configuracoes (chave, valor) VALUES ('avisar_pedidos', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(String(sim));
/** Por que o aviso sozinho, ligado, esta parado. "" = andando. */
export function avisoParado(): string {
  const seguro = oQueEstaSeguro();
  if (!conversasLigadas()) return "Ligue as Conversas: sem elas não sei com quem falar";
  if (emModoTeste()) return "O modo teste está ligado";
  if (seguro.tudo) return "Você segurou tudo";
  return seguro.canais.has("whatsapp") ? "Você segurou o WhatsApp" : "";
}

/** Uma pessoa por volta. So quem ja escreveu para voce, no maximo um aviso por dia, e o pedido se cumpre quando ela e avisada. */
export async function rodadaDosPedidos(): Promise<boolean> {
  if (!avisaSozinho() || avisoParado()) return false;
  const cfg = getConfigOperacao();
  if (!dentroDaJanela(cfg.horario_inicio, cfg.horario_fim)) return false;
  const db = banco();
  const atras = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  if ((db.prepare("SELECT COUNT(*) AS n FROM avisos_de_pedido WHERE em >= ?").get(atras(24)) as { n: number }).n >= POR_DIA) return false;
  const contatos = db
    .prepare("SELECT * FROM crm_contatos c WHERE c.status = 'ativo' AND c.desejo_produto != '' AND c.telefone != '' AND NOT EXISTS (SELECT 1 FROM avisos_de_pedido a WHERE a.contato_id = c.id AND a.em >= ?) ORDER BY c.criado_em")
    .all(atras(POR_PESSOA_HORAS)) as unknown as CrmContato[];
  if (!contatos.length) return false;
  // Preco que a loja nao confirmou nao serve para chamar ninguem no privado
  const ofertas = db
    .prepare(
      `SELECT o.id, o.titulo, o.loja, o.preco, o.preco_antigo, o.desconto_pct, o.cupom FROM ofertas o JOIN quebra q ON q.oferta_id = o.id
       WHERE o.exemplo = 0 AND o.status != 'descartada' AND o.criado_em >= ? AND (q.veredito = 'boa' OR q.decisao = 'liberada') AND ${PASSOU_NA_QUEBRA}`
    )
    .all(atras(24)) as unknown as OfertaComNota[];
  const servem = ofertasDosPedidos(contatos, ofertas);
  const notaDe = abrirNotas();
  const ja = db.prepare("SELECT 1 FROM avisos_de_pedido WHERE contato_id = ? AND oferta_id = ?");
  const conversas = db.prepare("SELECT id, instancia, jid, telefone FROM conversas WHERE bloqueada = 0 AND telefone != '' AND EXISTS (SELECT 1 FROM mensagens m WHERE m.conversa = conversas.id AND m.minha = 0)").all() as Array<{ id: string; instancia: string; jid: string; telefone: string }>;
  for (const c of contatos) {
    const melhores = (servem.get(c.id) ?? []).filter((o) => !ja.get(c.id, o.id)).sort((a, b) => notaDe(b).nota - notaDe(a).nota || a.preco - b.preco);
    const conversa = melhores.length ? conversas.find((x) => mesmoTelefone(x.telefone, c.telefone)) : undefined;
    if (!conversa) continue;
    for (const o of melhores.slice(0, 3)) {
      if (await conferirAntesDeSair(o.id)) continue;
      const p = await prepararOferta(o.id).catch(() => null);
      // Conferir e baixar a foto leva alguns segundos: voce pode ter segurado ou desligado nesse meio tempo
      if (!p) continue;
      if (!avisaSozinho() || avisoParado()) return false;
      const nome = c.nome.trim().split(/\s+/)[0];
      const oi = /^(lead|contato)$/i.test(nome) || !nome ? "Oi!" : `Oi, ${nome}!`;
      // Marca antes: se a resposta se perder no caminho, a pessoa nao recebe duas vezes
      db.prepare("INSERT OR IGNORE INTO avisos_de_pedido (contato_id, oferta_id, em) VALUES (?, ?, ?)").run(c.id, o.id, new Date().toISOString());
      await responderNaConversa(
        { instancia: conversa.instancia, jid: conversa.jid, telefone: conversa.telefone },
        { texto: `${oi} Achei o que você pediu.\n\n${p.texto}\n\nSe não quiser mais aviso, responda *parar*.`, foto: p.foto.startsWith("data:image/avif") ? "" : p.foto },
        2
      );
      db.prepare("UPDATE crm_contatos SET status = 'avisado' WHERE id = ?").run(c.id);
      anotar({ quem: "Avisos de pedido", fez: `Avisou ${c.nome} sobre ${o.titulo}`, porque: `Pediu ${c.desejo_produto}${c.desejo_preco_max > 0 ? ` até R$ ${c.desejo_preco_max.toLocaleString("pt-BR")}` : ""}`, ofertaId: o.id });
      return true;
    }
  }
  return false;
}
