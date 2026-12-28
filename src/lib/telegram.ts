import { gerarId, getDb } from "./db";
import { cabeNaLegenda, chatDigitado, erroDoTelegram, paraTelegram, tokenDeBot } from "./telegram-texto";

// O bot do Telegram: liga com o token do @BotFather, acha os canais onde ele e administrador e posta neles.

const API = (process.env.PEGA_TELEGRAM_API || "https://api.telegram.org").replace(/\/+$/, "");

let pronta: unknown = null;
export function prepararTelegram() {
  const db = getDb();
  if (pronta !== db) {
    db.exec("CREATE TABLE IF NOT EXISTS telegram_bots (id TEXT PRIMARY KEY, token TEXT NOT NULL, nome TEXT NOT NULL DEFAULT '', usuario TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL)");
    pronta = db;
  }
  return db;
}

export interface BotTelegram {
  id: string;
  nome: string;
  usuario: string;
}
export class ErroTelegram extends Error {}

/** Sem o token: ele nunca volta para o navegador. */
export const listarBots = (): BotTelegram[] =>
  (prepararTelegram().prepare("SELECT id, nome, usuario FROM telegram_bots ORDER BY criado_em").all() as unknown as BotTelegram[]).map((b) => ({ ...b }));

const tokenDoBot = (id: string) => (prepararTelegram().prepare("SELECT token FROM telegram_bots WHERE id = ?").get(id) as { token: string } | undefined)?.token || "";

async function chamar<T>(token: string, metodo: string, corpo: Record<string, unknown> = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${API}/bot${token}/${metodo}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new ErroTelegram("O Telegram demorou e não confirmou.");
    // O erro original traz o endereco com o token dentro: nao pode ir para a tela nem para o historico
    throw new ErroTelegram("O Telegram não respondeu.");
  }
  const d = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string; parameters?: { retry_after?: number } };
  if (!r.ok || !d.ok) throw new ErroTelegram(erroDoTelegram(r.status, d.description || "", d.parameters?.retry_after));
  return d.result as T;
}

export async function ligarBot(token: string): Promise<BotTelegram> {
  const limpo = token.trim();
  if (!tokenDeBot(limpo)) throw new ErroTelegram("Isso não parece um token. Ele vem do @BotFather, com números, dois pontos e letras.");
  const eu = await chamar<{ id: number; first_name?: string; username?: string }>(limpo, "getMe");
  const bot = { id: String(eu.id), nome: eu.first_name || eu.username || "Bot", usuario: eu.username || "" };
  prepararTelegram()
    .prepare("INSERT INTO telegram_bots (id, token, nome, usuario, criado_em) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET token = excluded.token, nome = excluded.nome, usuario = excluded.usuario")
    .run(bot.id, limpo, bot.nome, bot.usuario, new Date().toISOString());
  return bot;
}

export const tirarBot = (id: string) => prepararTelegram().prepare("DELETE FROM telegram_bots WHERE id = ?").run(id);

/** Token salvo antes desta tela existir, na tabela de conexoes. O nome certo chega na primeira busca de canais. */
export function guardarBotAntigo(token: string, nome: string): string {
  const id = token.split(":")[0] || gerarId("bot");
  prepararTelegram()
    .prepare("INSERT OR IGNORE INTO telegram_bots (id, token, nome, usuario, criado_em) VALUES (?, ?, ?, '', ?)")
    .run(id, token, nome, new Date().toISOString());
  return id;
}

export interface CanalTelegram {
  id: string;
  nome: string;
}
interface Chat {
  id: number;
  type: string;
  title?: string;
  username?: string;
}

/** O bot consegue postar ai? Canal so aceita administrador com permissao de postar. */
async function conferirChat(token: string, botId: string, chat: string): Promise<CanalTelegram> {
  const c = await chamar<Chat>(token, "getChat", { chat_id: chat });
  if (c.type === "private") throw new ErroTelegram("Isso é uma pessoa. Escolha um canal ou grupo.");
  const eu = await chamar<{ status: string; can_post_messages?: boolean; can_send_messages?: boolean }>(token, "getChatMember", { chat_id: c.id, user_id: Number(botId) });
  const pode = c.type === "channel" ? eu.status === "creator" || (eu.status === "administrator" && eu.can_post_messages !== false) : !["left", "kicked"].includes(eu.status) && eu.can_send_messages !== false;
  if (!pode) throw new ErroTelegram(erroDoTelegram(403, "need administrator rights"));
  return { id: String(c.id), nome: c.title || c.username || "Canal" };
}

export async function acharCanal(botId: string, digitado: string): Promise<CanalTelegram> {
  const token = tokenDoBot(botId);
  if (!token) throw new ErroTelegram("Ligue o bot primeiro.");
  const chat = chatDigitado(digitado);
  if (!chat) throw new ErroTelegram("Cole o @ ou o link t.me do canal. Se ele é privado, use Procurar.");
  return conferirChat(token, botId, chat);
}

/** Canais e grupos onde o bot entrou nas ultimas 24 horas: e assim que canal privado aparece sem ninguem digitar numero. */
export async function procurarCanais(botId: string): Promise<CanalTelegram[]> {
  const token = tokenDoBot(botId);
  if (!token) throw new ErroTelegram("Ligue o bot primeiro.");
  const novidades = await chamar<Array<Record<string, { chat?: Chat }>>>(token, "getUpdates", { limit: 100, timeout: 0 });
  const chats = new Set<string>();
  for (const n of novidades) {
    for (const parte of Object.values(n)) if (parte?.chat && parte.chat.type !== "private") chats.add(String(parte.chat.id));
  }
  const achados = await Promise.all([...chats].slice(-20).map((id) => conferirChat(token, botId, id).catch(() => null)));
  return achados.filter((c) => c !== null);
}

export async function postarNoTelegram(botId: string, chat: string, texto: string, foto: string): Promise<{ ok: boolean; detalhe: string; msg_id: string }> {
  const token = tokenDoBot(botId);
  if (!token) return { ok: false, detalhe: "O bot deste canal foi desligado.", msg_id: "" };
  const html = paraTelegram(texto);
  try {
    if (foto && cabeNaLegenda(texto)) {
      try {
        const m = await chamar<{ message_id: number }>(token, "sendPhoto", { chat_id: chat, photo: foto, caption: html, parse_mode: "HTML" });
        return { ok: true, detalhe: "Postada no Telegram.", msg_id: String(m.message_id) };
      } catch (e) {
        // Foto que o Telegram nao conseguiu baixar: vai so o texto. Qualquer outro erro nao se resolve tentando de novo
        if (!(e instanceof ErroTelegram) || !/photo|image|http url|web page|file/i.test(e.message)) throw e;
      }
    }
    const m = await chamar<{ message_id: number }>(token, "sendMessage", { chat_id: chat, text: html.slice(0, 4096), parse_mode: "HTML" });
    return { ok: true, detalhe: "Postada no Telegram.", msg_id: String(m.message_id) };
  } catch (e) {
    return { ok: false, detalhe: e instanceof ErroTelegram ? e.message : "O Telegram não respondeu.", msg_id: "" };
  }
}

export const apagarNoTelegram = (botId: string, chat: string, msg: string) => chamar(tokenDoBot(botId), "deleteMessage", { chat_id: chat, message_id: Number(msg) });
export const responderNoTelegram = (botId: string, chat: string, msg: string, texto: string) =>
  chamar(tokenDoBot(botId), "sendMessage", { chat_id: chat, text: paraTelegram(texto), parse_mode: "HTML", reply_parameters: { message_id: Number(msg), allow_sending_without_reply: true } });

// ---------- Texto proprio do Telegram (horario e limite sao unicos em Horario e limites) ----------

export interface RegrasTelegram {
  horario_inicio: string;
  horario_fim: string;
  /** Mantido por compatibilidade; o limite diario e unico para todos os canais. */
  limite_dia: number;
  /** "" = o mesmo texto do WhatsApp. */
  texto: string;
}
const PADRAO: RegrasTelegram = { horario_inicio: "08:00", horario_fim: "22:00", limite_dia: 40, texto: "" };
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function lerRegrasTelegram(): RegrasTelegram {
  const l = prepararTelegram().prepare("SELECT valor FROM configuracoes WHERE chave = 'telegram_regras'").get() as { valor: string } | undefined;
  try {
    return { ...PADRAO, ...(l ? (JSON.parse(l.valor) as Partial<RegrasTelegram>) : {}) };
  } catch {
    return PADRAO;
  }
}

export function salvarRegrasTelegram(b: Partial<Record<keyof RegrasTelegram, unknown>>): RegrasTelegram {
  const atual = lerRegrasTelegram();
  const hora = (v: unknown, antes: string) => (typeof v === "string" && HORA.test(v) ? v : antes);
  const limite = Number(b.limite_dia);
  const novas: RegrasTelegram = {
    horario_inicio: hora(b.horario_inicio, atual.horario_inicio),
    horario_fim: hora(b.horario_fim, atual.horario_fim),
    limite_dia: b.limite_dia !== undefined && Number.isFinite(limite) ? Math.min(500, Math.max(0, Math.round(limite))) : atual.limite_dia,
    texto: typeof b.texto === "string" ? b.texto.slice(0, 4_000).trim() : atual.texto,
  };
  prepararTelegram()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES ('telegram_regras', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(JSON.stringify(novas));
  return novas;
}
