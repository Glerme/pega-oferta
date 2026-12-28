import { anexarFoto, conversaDo, conversasLigadas, getDbConversas, ofertasParecidas, ofertasPedidas, ofertasRecentes, receberMensagem, type EventoZap, type OfertaCurta } from "./conversas";
import { getDb } from "./db";
import { emModoTeste } from "./disparador";
import { iaLigada, passouDoTeto } from "./ia/config";
import { ErroIa } from "./ia/modelo";
import { atenderComIa } from "./ia/tarefas";
import { proximaDaFila, type Pronta } from "./mandar";
import { oQueEstaSeguro } from "./pausas";
import { lerPedido } from "./pedido-zap";
import { conviteLivre, gruposComVaga } from "./vagas";
import { ErroZap, pedirAoZap } from "./zap";

// Responde quem chama no WhatsApp. Comeca desligado e nunca puxa assunto. Resumo e comandos nao passam por aqui: ver zap-dono.

export interface ConfigResponder {
  ligado: boolean;
  /** pedidos: so link do grupo e oferta. ia: responde qualquer mensagem. */
  modo: "pedidos" | "ia";
  /** Ordem dos grupos do convite. null = todos. */
  grupos: string[] | null;
  /** O que a IA pode contar sobre o grupo. */
  sobre: string;
}
const PADRAO: ConfigResponder = { ligado: false, modo: "pedidos", grupos: null, sobre: "" };
const HORA = 3600_000;
const VALE_POR = 10 * 60_000;
/** Limites que protegem o numero: respostas por pessoa e mensagens no total. */
const POR_PESSOA_DIA = { pedidos: 15, ia: 30 };
const POR_HORA = 60;
const DE_NOVO = 12 * HORA;
const VOCE_NA_CONVERSA = 2 * HORA;
/** A pessoa escreve em pedacos: a IA espera ela terminar. */
const JUNTAR = 3_500;

const desde = (ms: number) => new Date(Date.now() - ms).toISOString();

export function lerResponder(): ConfigResponder {
  const v = (getDb().prepare("SELECT valor FROM configuracoes WHERE chave = 'zap_responder'").get() as { valor: string } | undefined)?.valor;
  try {
    return { ...PADRAO, ...(JSON.parse(v || "{}") as Partial<ConfigResponder>) };
  } catch {
    return PADRAO;
  }
}
export function salvarResponder(b: Record<string, unknown>) {
  const novo = lerResponder();
  if (typeof b.ligado === "boolean") novo.ligado = b.ligado;
  if (b.modo === "pedidos" || b.modo === "ia") novo.modo = b.modo;
  if (Array.isArray(b.grupos)) novo.grupos = [...new Set(b.grupos.filter((g): g is string => typeof g === "string").map((g) => g.slice(0, 200)))].slice(0, 200);
  if (typeof b.sobre === "string") novo.sobre = b.sobre.trim().slice(0, 1_500);
  if (b.ligado === true && !conversasLigadas()) throw new ErroZap("Ligue as Conversas primeiro.");
  if (b.modo === "ia" && !iaLigada()) throw new ErroZap("Ligue uma IA primeiro, no alto desta tela.");
  getDb().prepare("INSERT INTO configuracoes (chave, valor) VALUES ('zap_responder', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(JSON.stringify(novo));
}
/** O que a tela mostra. `preso`: ligado, mas alguma coisa nao deixa responder. */
export async function responderParaTela() {
  const c = lerResponder();
  const todos = (await gruposComVaga()).map(({ id, nome, pessoas, cabem, cheio }) => ({ id, nome, pessoas, cabem, cheio }));
  const dentro = c.grupos ? c.grupos.flatMap((id) => todos.filter((g) => g.id === id)) : todos;
  const preso = !c.ligado ? "" : !conversasLigadas() ? "conversas" : emModoTeste() ? "teste" : oQueEstaSeguro().tudo ? "tudo" : c.modo === "ia" && !iaLigada() ? "ia" : c.modo === "ia" && passouDoTeto() ? "teto" : "";
  return { ...c, grupos: [...dentro.map((g) => ({ ...g, usa: true })), ...todos.filter((g) => !dentro.includes(g)).map((g) => ({ ...g, usa: false }))], preso };
}
export type ResponderNaTela = Awaited<ReturnType<typeof responderParaTela>>;

type Resposta = { envios: Pronta[]; /** Repetir igual em poucas horas e incomodo. */ repetivel?: boolean };

// O que falta mostrar para cada pessoa que pediu oferta. Some em meia hora ou se o painel reiniciar
const filas = new Map<string, { ofertas: OfertaCurta[]; ate: number }>();
const dela = (e: EventoZap) => `${e.instancia}|${e.jid}`;
const naFila = (e: EventoZap) => {
  const f = filas.get(dela(e));
  return f && f.ate > Date.now() ? f.ofertas : [];
};
/** Manda a melhor agora e deixa as outras esperando a pessoa pedir mais. */
export async function comecarFila(e: EventoZap, ofertas: OfertaCurta[]): Promise<Pronta | null> {
  for (const [k, f] of filas) if (f.ate < Date.now()) filas.delete(k);
  const fila = [...ofertas];
  const p = await proximaDaFila(fila);
  if (fila.length) filas.set(dela(e), { ofertas: fila, ate: Date.now() + HORA / 2 });
  else filas.delete(dela(e));
  return p;
}

/** A resposta para um pedido claro, sem IA. null = nao e pedido ou nao tem o que mandar. */
export async function respostaPara(e: EventoZap): Promise<Resposta | null> {
  const p = lerPedido(e.texto || "");
  if (!p) return null;
  if (p.tipo === "grupo") {
    const texto = await conviteLivre(lerResponder().grupos, e, p.tema);
    return texto ? { envios: [{ texto, foto: "" }] } : null;
  }
  const oferta = await comecarFila(e, p.tipo === "mais" ? naFila(e) : ofertasPedidas(p.texto, 10));
  return oferta && { envios: [oferta], repetivel: p.tipo === "mais" };
}

const SEM_TEXTO: Record<string, string> = { imagem: "[mandou uma foto]", video: "[mandou um vídeo]", audio: "[mandou um áudio, que você não consegue ouvir]", figurinha: "[mandou uma figurinha]", documento: "[mandou um documento]" };

async function respostaDaIa(conversa: string, e: EventoZap): Promise<Resposta | null> {
  const linhas = (
    getDbConversas().prepare("SELECT minha, tipo, texto FROM mensagens WHERE conversa = ? AND apagada = 0 AND em > ? ORDER BY em DESC, rowid DESC LIMIT 12").all(conversa, desde(24 * HORA)) as Array<{ minha: number; tipo: string; texto: string }>
  ).reverse();
  const falas = linhas.map((m) => ({ de: m.minha ? ("voce" as const) : ("ela" as const), texto: [SEM_TEXTO[m.tipo], m.texto].filter(Boolean).join(" ") })).filter((f) => f.texto);
  const novas = falas.slice(falas.findLastIndex((f) => f.de === "voce") + 1);
  if (!novas.length) return null;
  const { grupos } = lerResponder();
  const parecidas = ofertasParecidas(novas.map((f) => f.texto).join(" "), 10);
  const ofertas = [...parecidas, ...ofertasRecentes(10).filter((o) => !parecidas.some((x) => x.id === o.id))];
  const r = await atenderComIa({ falas, ofertas, temGrupo: grupos?.length !== 0, sobre: lerResponder().sobre });
  const oferta = r.ofertas.length ? await comecarFila(e, r.ofertas.map((i) => ofertas[i])) : null;
  const convite = r.grupo ? await conviteLivre(grupos, e, novas.map((f) => f.texto).join(" ")) : "";
  const envios = [{ texto: r.texto, foto: "" }, oferta, { texto: convite, foto: "" }].filter((x): x is Pronta => Boolean(x?.texto));
  return envios.length ? { envios, repetivel: true } : null;
}

function podeResponder(conversa: string, modo: ConfigResponder["modo"]): boolean {
  const n = getDbConversas()
    .prepare(
      `SELECT COALESCE(SUM(conversa = ? AND robo = 0 AND em > ?), 0) AS voce, COALESCE(SUM(conversa = ? AND robo = 1), 0) AS dela, COALESCE(SUM(robo > 0 AND em > ?), 0) AS hora
       FROM mensagens WHERE minha = 1 AND em > ?`
    )
    .get(conversa, desde(VOCE_NA_CONVERSA), conversa, desde(HORA), desde(24 * HORA)) as { voce: number; dela: number; hora: number };
  return !n.voce && n.dela < POR_PESSOA_DIA[modo] && n.hora < POR_HORA;
}

const respondendo = new Set<string>();
const esperando = new Map<string, ReturnType<typeof setTimeout>>();

/** Mensagem ja guardada em Conversas. `dono`: veio do seu numero, entao pedir link ou oferta vale mesmo com tudo segurado. */
export async function atenderQuemChamou(e: EventoZap, dono = false): Promise<void> {
  if (e.minha || e.eu || !e.id || !(Date.now() - Date.parse(e.em || "") < VALE_POR)) return;
  const c = conversaDo(e);
  if (!c || c.bloqueada) return;
  const { ligado, modo } = lerResponder();
  const comIa = ligado && modo === "ia" && iaLigada() && !passouDoTeto() && !oQueEstaSeguro().tudo;
  if (e.tipo !== "texto" && !(comIa && SEM_TEXTO[e.tipo || ""])) return;
  // Pedido claro nao gasta IA; o resto espera a pessoa terminar de escrever
  const pedido = lerPedido(e.texto || "")?.tipo;
  if (!comIa || pedido === "grupo" || (pedido === "mais" && naFila(e).length)) {
    clearTimeout(esperando.get(c.id));
    esperando.delete(c.id);
    return responderAgora(c.id, e, dono, false);
  }
  const depois = () => {
    if (respondendo.has(c.id)) return void esperando.set(c.id, setTimeout(depois, JUNTAR));
    esperando.delete(c.id);
    responderAgora(c.id, e, dono, true).catch((erro) => console.error("[resposta]", erro instanceof Error ? erro.message : erro));
  };
  clearTimeout(esperando.get(c.id));
  esperando.set(c.id, setTimeout(depois, JUNTAR));
}

async function responderAgora(conversa: string, e: EventoZap, dono: boolean, comIa: boolean): Promise<void> {
  const modo = comIa ? "ia" : "pedidos";
  const pode = () => !emModoTeste() && ((dono && !comIa) || (lerResponder().ligado && !oQueEstaSeguro().tudo && podeResponder(conversa, lerResponder().modo)));
  if (respondendo.has(conversa) || !pode()) return;
  respondendo.add(conversa);
  try {
    let r: Resposta | null;
    try {
      r = modo === "ia" ? await respostaDaIa(conversa, e) : await respostaPara(e);
    } catch (erro) {
      // IA sem credito ou fora do ar: pelo menos o pedido claro continua sendo atendido
      if (!(erro instanceof ErroIa)) throw erro;
      console.error("[resposta]", erro.message);
      r = await respostaPara(e);
    }
    if (!r) return;
    const ja = !dono && !r.repetivel && getDbConversas().prepare("SELECT 1 FROM mensagens WHERE conversa = ? AND robo = 1 AND em > ? AND texto = ?").get(conversa, desde(DE_NOVO), r.envios[0].texto);
    // Enquanto a resposta era montada, voce pode ter escrito ou segurado tudo
    if (ja || !pode()) return;
    for (const [i, envio] of r.envios.entries()) await responderNaConversa(e, envio, i ? 2 : 1);
  } finally {
    respondendo.delete(conversa);
  }
}

/** Manda na mesma conversa, com foto quando tem. A resposta entra em Conversas marcada, e a conversa continua por ler. */
export async function responderNaConversa(e: EventoZap, { texto, foto }: Pronta, robo: 1 | 2 = 1) {
  const [, mime, base64] = /^data:([^;]+);base64,(.+)$/.exec(foto) ?? [];
  const { id } = await pedirAoZap<{ id: string }>(base64 ? "/enviar-arquivo" : "/responder", { instancia: e.instancia, jid: e.jid, texto, ...(base64 ? { base64, mime, nome: "oferta" } : {}) });
  // Na conversa com voce mesmo nada e guardado
  if (e.eu) return;
  receberMensagem({ ...e, id, texto, tipo: base64 ? "imagem" : "texto", minha: true, nome: "", cita: null, em: new Date().toISOString() }, robo);
  const c = base64 && conversaDo(e);
  if (c) anexarFoto(c.id, id, mime, Buffer.from(base64, "base64"));
}
