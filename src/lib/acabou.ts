import { canalDoDestino, PREFIXO_TELEGRAM } from "./canais";
import { getConfigOperacao } from "./db";
import { dentroDaJanela } from "./disparador";
import { oQueEstaSeguro } from "./pausas";
import { getDbQuebra, lerLista, quebrar } from "./quebra";
import { apagarNoTelegram, responderNoTelegram } from "./telegram";
import { emReais, type Motivo } from "./veredito";
import { pedirAoZap } from "./zap";

// Oferta que ja foi para o grupo e acabou na loja: responde nela avisando, ou apaga. Comeca sem mexer em nada.

export type QuandoAcabar = "nada" | "avisa" | "apaga";

const ler = (chave: string) => (getDbQuebra().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined)?.valor || "";
export function lerQuandoAcabar(): QuandoAcabar {
  const v = ler("quando_acabar").split("|")[0];
  return v === "avisa" || v === "apaga" ? v : "nada";
}
/** Guarda junto o momento em que ligou: o que acabou antes disso nao vira enxurrada no grupo. */
export function salvarQuandoAcabar(v: QuandoAcabar) {
  getDbQuebra()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES ('quando_acabar', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(`${v}|${new Date().toISOString()}`);
}

interface Envio {
  id: string;
  oferta_id: string;
  destino: string;
  instancia: string;
  msg_id: string;
  mensagem: string;
  lida_em: string;
}
const MIN = 60_000;
/** No maximo um aviso a cada 10 minutos por grupo. */
const RESPIRO = 10 * MIN;

/** Uma por rodada. Antes de falar no grupo, le a loja mais uma vez: leitura errada nao pode virar aviso errado. */
export async function rodadaDoAcabou(): Promise<boolean> {
  const modo = lerQuandoAcabar();
  const cfg = getConfigOperacao();
  if (modo === "nada" || cfg.modo_teste || !dentroDaJanela(cfg.horario_inicio, cfg.horario_fim)) return false;
  const seguro = oQueEstaSeguro();
  if (seguro.tudo) return false;
  const db = getDbQuebra();
  const agora = Date.now();
  const iso = (atras: number) => new Date(agora - atras).toISOString();
  const desde = ler("quando_acabar").split("|")[1] || iso(0);
  const e = (
    db
      .prepare(
        `SELECT e.id, e.oferta_id, e.destino, e.instancia, e.msg_id, e.mensagem, q.lida_em FROM envios e JOIN quebra q ON q.oferta_id = e.oferta_id
         WHERE e.criado_em >= ? AND e.status = 'enviado' AND e.canal IN ('whatsapp_baileys', 'telegram') AND e.msg_id != '' AND e.avisado_em = '' AND e.destino NOT LIKE '%@newsletter'
           AND q.veredito = 'lixo' AND q.problema_link = 0 AND q.lida_em >= ? AND q.lida_em <= ?
           AND NOT EXISTS (SELECT 1 FROM envios x WHERE x.destino = e.destino AND x.avisado_em > ?)
         ORDER BY q.lida_em LIMIT 20`
      )
      .all(iso(24 * 60 * MIN), desde, iso(5 * MIN), iso(RESPIRO)) as unknown as Envio[]
  ).find((x) => !seguro.grupos.has(x.destino) && !seguro.canais.has(canalDoDestino(x.destino)));
  if (!e) return false;

  const q = await quebrar(e.oferta_id);
  if (!q || q.veredito !== "lixo" || q.lida_em === e.lida_em) return false;
  const motivo = lerLista<Motivo>(q.motivos)[0]?.texto || "";
  const texto = motivo.startsWith("A promoção acabou") && q.preco_loja > 0 ? `*O preço subiu.* Agora está ${emReais(q.preco_loja)} na loja.` : "*Acabou.* Essa oferta não vale mais.";
  const para = { instancia: e.instancia, jid: e.destino };
  // Marca antes: se a resposta se perder no caminho, o grupo nao recebe o mesmo aviso duas vezes
  db.prepare("UPDATE envios SET avisado_em = ? WHERE id = ?").run(new Date().toISOString(), e.id);
  if (e.destino.startsWith(PREFIXO_TELEGRAM)) {
    const chat = e.destino.slice(PREFIXO_TELEGRAM.length);
    if (modo === "apaga") await apagarNoTelegram(e.instancia, chat, e.msg_id);
    else await responderNoTelegram(e.instancia, chat, e.msg_id, texto);
  } else if (modo === "apaga") await pedirAoZap("/apagar", { ...para, id: e.msg_id });
  else await pedirAoZap("/responder", { ...para, texto, cita: { id: e.msg_id, texto: e.mensagem.slice(0, 300), minha: true } });
  return true;
}
