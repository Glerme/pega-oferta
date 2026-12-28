/**
 * Conversas uma a uma. Este servico so leva e traz: quem decide se guarda e o painel (Conversas ligada ou nao).
 * Foto, video e audio so sao baixados se o painel pedir, e vao direto para dados/conversas.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  downloadMediaMessage,
  getBinaryNodeChild,
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  isJidStatusBroadcast,
  jidNormalizedUser,
  proto,
  USyncQuery,
  USyncUser,
  type AnyMessageContent,
  type BinaryNode,
  type MiscMessageGenerationOptions,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import { arquivoDa, citadaDa, lerMensagem } from "./leitor.js";

const log = pino({ level: "silent" });
const MAX_ARQUIVO = 30_000_000;
/** O painel renova a cada 40 s enquanto a conversa estiver aberta. */
const ACOMPANHA_MS = 70_000;
/** Mensagem que nao abriu costuma chegar de novo. Passou disso, avisa que ela existe. */
const ESPERA_SEGUNDA_VIA = 45_000;

export interface Linha {
  id: string;
  sock: WASocket | null;
}
interface Ligacao {
  avisar: (corpo: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  mandar: (linha: Linha, jid: string, conteudo: AnyMessageContent, extras?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
  ehNosso: (id: string) => boolean;
  /** D13: quando Conversas esta desligada, corta a entrega privada ja no servico do WhatsApp. */
  estaAtivo?: () => boolean;
  pasta: string;
}

/** Palavras de pedido de produto mantidas iguais no registro automatico do CRM (D13). */
export const PALAVRAS_PEDIDO_CRM = /(?:quero|procurando|me\s*avisa|avisa\s*quando|alerta\s*de|buscando)/i;

/**
 * Consulta somente-leitura em dados/pega-oferta.db se a aba Conversas foi ligada pelo dono.
 * Sem banco, sem tabela ou chave vazia -> false (desligado por padrao).
 */
export function criarVerificadorConversas(dadosDir: string, ttlMs = 2_000): () => boolean {
  let cache = { valor: false, em: 0 };
  return () => {
    const agora = Date.now();
    if (agora - cache.em < ttlMs) return cache.valor;
    const arquivo = path.join(dadosDir, "pega-oferta.db");
    let ativo = false;
    if (fsSync.existsSync(arquivo)) {
      let db: DatabaseSync | null = null;
      try {
        db = new DatabaseSync(arquivo, { readOnly: true });
        const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'conversas_desde'").get() as { valor?: string } | undefined;
        ativo = Boolean((row?.valor || "").trim());
      } catch {
        ativo = false;
      } finally {
        try { db?.close(); } catch { /* ignora */ }
      }
    }
    cache = { valor: ativo, em: agora };
    return ativo;
  };
}

const digitos = (s: string) => s.replace(/\D/g, "");
const numeroDo = (jid: string) => digitos(jid.split("@")[0]!.split(":")[0]!);
/** Conversa de gente: grupo, status, canal e lista de transmissao ficam de fora. */
export const pessoa = (jid?: string | null): jid is string =>
  Boolean(jid) && !isJidGroup(jid!) && !isJidBroadcast(jid!) && !isJidStatusBroadcast(jid!) && !isJidNewsletter(jid!);

export class Recusado extends Error {
  constructor(
    public status: number,
    mensagem: string
  ) {
    super(mensagem);
  }
}

/** O codigo interno (@lid) vira telefone pelo mapa que o WhatsApp manda. */
async function telefoneDoJid(s: WASocket, jid: string, alternativo?: string | null): Promise<string> {
  if (jid.endsWith("@s.whatsapp.net")) return numeroDo(jid);
  if (alternativo?.endsWith("@s.whatsapp.net")) return numeroDo(alternativo);
  const pn = await s.signalRepository.lidMapping.getPNForLID(jid).catch(() => null);
  return pn ? numeroDo(pn) : "";
}
export const telefoneDa = (s: WASocket, m: WAMessage) =>
  telefoneDoJid(s, m.key.remoteJid || "", (m.key as { remoteJidAlt?: string }).remoteJidAlt);

const souEu = (s: WASocket, jid: string) => [s.user?.id, s.user?.lid].some((eu) => eu && jidNormalizedUser(eu) === jidNormalizedUser(jid));

/** Celular do Brasil com e sem o nono digito. */
function variantes(telefone: string): string[] {
  const d = digitos(telefone);
  const com9 = d.match(/^55(\d{2})9(\d{8})$/);
  if (com9) return [d, `55${com9[1]}${com9[2]}`];
  const sem9 = d.match(/^55(\d{2})([6-9]\d{7})$/);
  return sem9 ? [d, `55${sem9[1]}9${sem9[2]}`] : [d];
}
/** O endereco que o WhatsApp aceita para esse numero. null = nao tem WhatsApp. */
export async function acharJid(s: WASocket, telefone: string): Promise<string | null> {
  for (const v of variantes(telefone)) {
    const r = await s.onWhatsApp(v);
    const achado = r?.find((x) => x.exists);
    if (achado) return achado.jid;
  }
  return null;
}

const EXTENSAO: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/3gpp": "3gp", "video/quicktime": "mov",
  "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/wav": "wav",
  "application/pdf": "pdf",
};

export function criarPrivado({ avisar, mandar, ehNosso, estaAtivo = () => false, pasta }: Ligacao) {
  const esperando = new Map<string, ReturnType<typeof setTimeout>>();
  const online = new Map<string, { s: WASocket; ate: number; relogio?: ReturnType<typeof setTimeout>; olhando: Set<string> }>();

  const gravar = async (nome: string, dados: Buffer) => {
    await fs.mkdir(pasta, { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(pasta, nome), dados, { mode: 0o600 });
    return nome;
  };
  const nomeDe = (...partes: string[]) => crypto.createHash("sha256").update(partes.join("|")).digest("hex").slice(0, 32);

  async function soAviso(linha: Linha, s: WASocket, m: WAMessage, tipo: "vista_unica" | "celular") {
    await mensagem(linha, s, m, { tipo, texto: "" });
  }

  async function mensagem(linha: Linha, s: WASocket, m: WAMessage, lida: NonNullable<ReturnType<typeof lerMensagem>>) {
    const jid = jidNormalizedUser(m.key.remoteJid!);
    const id = m.key.id!;
    const c = citadaDa(m.message);
    const ts = Number(m.messageTimestamp ?? 0);
    const resposta = await avisar({
      evento: "mensagem",
      instancia: linha.id,
      id,
      jid,
      telefone: await telefoneDa(s, m),
      eu: souEu(s, jid),
      minha: Boolean(m.key.fromMe),
      nome: m.key.fromMe ? "" : m.pushName || "",
      tipo: lida.tipo,
      texto: lida.texto,
      cita: c ? { id: c.id, texto: c.texto, minha: Boolean(c.de) && souEu(s, c.de) } : null,
      em: new Date(ts > 0 ? ts * 1000 : Date.now()).toISOString(),
    });
    const a = resposta?.quer_arquivo ? arquivoDa(m.message) : null;
    if (!a || a.tamanho > MAX_ARQUIVO) return;
    try {
      const dados = (await downloadMediaMessage({ ...m, message: a.no } as WAMessage, "buffer", {}, { logger: log, reuploadRequest: s.updateMediaMessage })) as Buffer;
      if (!dados.length || dados.length > MAX_ARQUIVO) return;
      const arquivo = await gravar(`${nomeDe(linha.id, id)}.${EXTENSAO[a.mime] || "bin"}`, dados);
      await avisar({ evento: "arquivo", instancia: linha.id, id, jid, arquivo });
    } catch (e) {
      console.error(`[whatsapp:${linha.id}] nao baixou ${a.tipo}:`, e instanceof Error ? e.message : e);
    }
  }

  /** Escuta a conversa particular deste numero. Grupo continua no caminho dele. */
  function ligar(linha: Linha, s: WASocket) {
    s.ev.on("messages.upsert", ({ messages }) => {
      if (!estaAtivo()) return;
      for (const m of messages) {
        const id = m.key.id;
        if (!id || !pessoa(m.key.remoteJid) || (m.key.fromMe && ehNosso(id))) continue;
        const soMarca = Boolean((m.key as { isViewOnce?: boolean }).isViewOnce);
        if (!m.message && !soMarca) {
          if (m.messageStubType !== proto.WebMessageInfo.StubType.CIPHERTEXT) continue;
          clearTimeout(esperando.get(id));
          esperando.set(id, setTimeout(() => { esperando.delete(id); if (estaAtivo()) void soAviso(linha, s, m, "celular"); }, ESPERA_SEGUNDA_VIA));
          continue;
        }
        clearTimeout(esperando.get(id));
        esperando.delete(id);
        const lida = soMarca ? { tipo: "vista_unica" as const, texto: "" } : lerMensagem(m.message);
        if (lida) void mensagem(linha, s, m, lida);
      }
    });
    s.ev.on("messages.reaction", (rs) => {
      if (!estaAtivo()) return;
      for (const r of rs) {
        if (r.key.id && pessoa(r.key.remoteJid)) void avisar({ evento: "mudou", instancia: linha.id, oque: "reacao", id: r.key.id, jid: jidNormalizedUser(r.key.remoteJid), emoji: r.reaction.text || "", minha: Boolean(r.reaction.key?.fromMe) });
      }
    });
    s.ev.on("messages.update", (us) => {
      if (!estaAtivo()) return;
      for (const u of us) {
        const id = u.key.id;
        if (!id || !pessoa(u.key.remoteJid)) continue;
        // So o dono da mensagem edita ou apaga a propria
        const base = { evento: "mudou", instancia: linha.id, id, jid: jidNormalizedUser(u.key.remoteJid), minha: Boolean(u.key.fromMe) };
        const editada = u.update.message?.editedMessage?.message;
        if (u.update.messageStubType === proto.WebMessageInfo.StubType.REVOKE) void avisar({ ...base, oque: "apagada" });
        else if (editada) {
          const texto = lerMensagem(editada)?.texto;
          if (texto) void avisar({ ...base, oque: "edicao", texto });
        } else if (u.key.fromMe && u.update.status != null) {
          const entrega = ({ 0: "falhou", 2: "enviada", 3: "entregue", 4: "lida", 5: "lida" } as Record<number, string>)[u.update.status];
          if (entrega) void avisar({ ...base, oque: "entrega", entrega });
        }
      }
    });
    s.ev.on("presence.update", async ({ id, presences }) => {
      if (!estaAtivo()) return;
      const p = Object.values(presences)[0];
      if (!p || !pessoa(id)) return;
      const jid = jidNormalizedUser(id);
      // A conversa pode estar guardada pelo numero ou pelo codigo interno: vao os dois
      const mapa = s.signalRepository.lidMapping;
      const outro = await (jid.endsWith("@lid") ? mapa.getPNForLID(jid) : mapa.getLIDForPN(jid)).catch(() => null);
      const estado = ({ available: "online", paused: "online", composing: "digitando", recording: "gravando" } as Record<string, string>)[p.lastKnownPresence] || "";
      void avisar({ evento: "presenca", jids: [jid, ...(outro ? [jidNormalizedUser(outro)] : [])], estado, visto: p.lastSeen ? new Date(p.lastSeen * 1000).toISOString() : "" });
    });
  }

  /**
   * So da para ver quem digita estando online, e com um aparelho online o celular para de apitar.
   * Por isso e por pouco tempo: acabou o prazo, volta a offline.
   */
  async function ficarOnline(linha: Linha, s: WASocket, ms: number) {
    let o = online.get(linha.id);
    if (o?.s !== s) {
      clearTimeout(o?.relogio);
      online.set(linha.id, (o = { s, ate: 0, olhando: new Set() }));
      await s.sendPresenceUpdate("available");
    }
    o.ate = Math.max(o.ate, Date.now() + ms);
    clearTimeout(o.relogio);
    o.relogio = setTimeout(() => {
      online.delete(linha.id);
      void s.sendPresenceUpdate("unavailable").catch(() => {});
    }, o.ate - Date.now());
    return o;
  }

  async function foto(s: WASocket, jid: string): Promise<string> {
    let url: string | undefined;
    try {
      url = (await s.profilePictureUrl(jid, "image", 10_000)) ?? (await s.profilePictureUrl(jid, "preview", 10_000));
    } catch (e) {
      const codigo = Number((e as { data?: unknown }).data ?? (e as { output?: { statusCode?: number } }).output?.statusCode);
      // Sem foto, ou so os contatos veem
      if ([401, 403, 404].includes(codigo)) return "";
      throw new Recusado(503, "O WhatsApp não respondeu à consulta da foto.");
    }
    if (!url || !/^https:\/\/[a-z0-9.-]+\.whatsapp\.net\//i.test(url)) return "";
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "error" });
    if (!r.ok) return "";
    const dados = Buffer.from(await r.arrayBuffer());
    return dados.length && dados.length < 5_000_000 ? gravar(`foto-${nomeDe(jid)}.jpg`, dados) : "";
  }

  /** Nome registrado da empresa e o selo de verificada. */
  async function empresa(s: WASocket, telefone: string): Promise<{ comercial: string; verificado: boolean }> {
    const nada = { comercial: "", verificado: false };
    if (!telefone) return nada;
    const consulta = new USyncQuery().withContext("interactive").withMode("query").withUser(new USyncUser().withId(`${telefone}@s.whatsapp.net`));
    consulta.protocols.push({
      name: "business",
      getQueryElement: () => ({ tag: "business", attrs: {}, content: [{ tag: "verified_name", attrs: {} }] }),
      getUserElement: () => null,
      parser: (no: BinaryNode) => {
        const v = getBinaryNodeChild(no, "verified_name");
        if (!v) return nada;
        const cert = v.content instanceof Uint8Array ? proto.VerifiedNameCertificate.decode(v.content) : null;
        const dados = cert?.details ? proto.VerifiedNameCertificate.Details.decode(cert.details) : null;
        return { comercial: dados?.verifiedName || "Conta comercial", verificado: v.attrs.verified_level === "high" };
      },
    });
    const r = await s.executeUSyncQuery(consulta).catch(() => null);
    return (r?.list[0]?.business as typeof nada | undefined) ?? nada;
  }

  async function perfil(s: WASocket, jid: string) {
    const f = await foto(s, jid);
    if (isJidGroup(jid)) return { foto: f, recado: "", comercial: "", verificado: false };
    const st = await s.fetchStatus(jid).catch(() => null);
    const recado = (st?.[0] as { status?: { status?: string | null } } | undefined)?.status?.status || "";
    return { foto: f, recado: recado.trim().slice(0, 300), ...(await empresa(s, await telefoneDoJid(s, jid))) };
  }

  /** Pedidos do painel sobre conversas. undefined = a rota nao e daqui. */
  async function atender(rota: string, linha: Linha | undefined, b: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
    if (!ROTAS.has(rota)) return undefined;
    const s = linha?.sock;
    if (!linha || !s) throw new Recusado(503, "O WhatsApp está desligado. Ligue em Números.");
    const texto = String(b.texto ?? "").trim();
    if (rota === "/achar") {
      const jid = await acharJid(s, String(b.telefone || ""));
      return { ok: true, jid: jid || "", instancia: linha.id };
    }
    const jid = String(b.jid || "");
    if (!/^[\d-]+@(s\.whatsapp\.net|lid|g\.us)$/.test(jid)) throw new Recusado(400, "Conversa inválida.");
    const id = String(b.id || "").slice(0, 120);
    const chave = { remoteJid: jid, id, fromMe: b.minha === true };
    const c = b.cita as { id?: string; texto?: string; minha?: boolean } | null | undefined;
    const quoted = c?.id
      ? ({ key: { remoteJid: jid, id: String(c.id), fromMe: Boolean(c.minha) }, message: { conversation: String(c.texto || " ") } } as WAMessage)
      : undefined;
    const enviado = async (conteudo: AnyMessageContent) => {
      const r = await mandar(linha, jid, conteudo, quoted ? { quoted } : {});
      if (!r?.key.id) throw new Recusado(502, "O WhatsApp não confirmou o envio.");
      return { ok: true, id: r.key.id, instancia: linha.id };
    };
    const dados = () => {
      const buf = Buffer.from(String(b.base64 || ""), "base64");
      if (!buf.length || buf.length > MAX_ARQUIVO) throw new Recusado(413, "Arquivo vazio ou grande demais.");
      return buf;
    };
    const mimetype = String(b.mime || "application/octet-stream").slice(0, 120);

    if (rota === "/responder") {
      if (!texto) throw new Recusado(400, "Escreva a mensagem.");
      return enviado({ text: texto });
    }
    if (rota === "/enviar-audio") return enviado({ audio: dados(), mimetype: mimetype.includes("ogg") ? "audio/ogg; codecs=opus" : mimetype, ptt: true });
    if (rota === "/enviar-arquivo") {
      const caption = texto || undefined;
      if (/^image\/(jpeg|png|webp)$/.test(mimetype)) return enviado({ image: dados(), caption, mimetype });
      if (mimetype === "video/mp4") return enviado({ video: dados(), caption, mimetype });
      return enviado({ document: dados(), caption, mimetype, fileName: String(b.nome || "arquivo").slice(0, 200) });
    }
    if (rota === "/reagir") await mandar(linha, jid, { react: { text: String(b.emoji || "").slice(0, 16), key: chave } });
    else if (rota === "/editar") {
      if (!texto) throw new Recusado(400, "Escreva a mensagem.");
      await mandar(linha, jid, { text: texto, edit: { ...chave, fromMe: true } });
    } else if (rota === "/apagar") await mandar(linha, jid, { delete: { ...chave, fromMe: true } });
    else if (rota === "/lidas") {
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).slice(0, 100);
      if (ids.length) await s.readMessages(ids.map((i) => ({ remoteJid: jid, id: i, fromMe: false })));
    } else if (rota === "/acompanhar") {
      const o = await ficarOnline(linha, s, ACOMPANHA_MS);
      if (!o.olhando.has(jid)) {
        await s.presenceSubscribe(jid);
        o.olhando.add(jid);
      }
    } else if (rota === "/digitar") {
      const oque = ({ digitando: "composing", gravando: "recording" } as const)[String(b.oque) as "digitando" | "gravando"];
      if (oque) await ficarOnline(linha, s, 10_000);
      await s.sendPresenceUpdate(oque || "paused", jid);
    } else if (rota === "/bloquear") await s.updateBlockStatus(jid, b.bloquear === true ? "block" : "unblock");
    else if (rota === "/perfil") return { ok: true, ...(await perfil(s, jid)) };
    return { ok: true };
  }

  return { ligar, atender };
}

const ROTAS = new Set(["/achar", "/responder", "/enviar-audio", "/enviar-arquivo", "/reagir", "/editar", "/apagar", "/lidas", "/acompanhar", "/digitar", "/bloquear", "/perfil"]);
