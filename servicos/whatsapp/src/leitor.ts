/** O que cada mensagem do WhatsApp diz, em texto e tipo. Tipo novo nao some calado: aparece como "so no celular". */

type No = Record<string, any>;
export type TipoArquivo = "audio" | "imagem" | "video" | "figurinha" | "documento";
export interface Lida {
  tipo: "texto" | "vista_unica" | "celular" | TipoArquivo;
  texto: string;
}

const EMBRULHO =
  /^(ephemeralMessage|viewOnceMessage(V2(Extension)?)?|documentWithCaptionMessage|deviceSentMessage|groupMentionedMessage|botInvokeMessage|lottieStickerMessage|pollCreationMessageV4|botForwardedMessage|editedMessage)$/;
/** Controle do proprio WhatsApp, ou mudanca em outra mensagem: nao e conversa. */
const TECNICA =
  /^(messageContextInfo|protocolMessage|senderKeyDistributionMessage|fastRatchetKeySenderKeyDistributionMessage|reactionMessage|encReactionMessage|pollUpdateMessage|keepInChatMessage|pinInChatMessage|albumMessage|associatedChildMessage|stickerSyncRmrMessage|call|chat|callLogMesssage|bcallMessage|secretEncryptedMessage|enc[A-Z]\w*|messageHistory\w*|status\w*|groupStatus\w*|limitSharingMessage|commentMessage|eventCoverImage)$/;

function desembrulhar(m: No | null | undefined): { m: No; vistaUnica: boolean } | null {
  let x = m ?? null;
  let vistaUnica = false;
  for (let i = 0; x && i < 6; i++) {
    const k = Object.keys(x).find((n) => EMBRULHO.test(n) && x![n]);
    if (!k) break;
    vistaUnica ||= k.startsWith("viewOnce");
    if (!x[k].message) return vistaUnica ? { m: {}, vistaUnica } : null;
    x = x[k].message as No;
  }
  if (!x) return null;
  const arq = x.imageMessage ?? x.videoMessage ?? x.audioMessage;
  // Empresa embrulha cobranca e botoes como visualizacao unica: so foto, video e audio sao de verdade
  return { m: x, vistaUnica: arq ? vistaUnica || Boolean(arq.viewOnce) : vistaUnica && !Object.keys(x).some((n) => !TECNICA.test(n)) };
}

const MAX_TEXTO = 65_000;

/** null = nao e mensagem para ler. */
export function lerMensagem(bruta: No | null | undefined): Lida | null {
  const d = desembrulhar(bruta);
  if (!d) return null;
  if (d.vistaUnica) return { tipo: "vista_unica", texto: "" };
  const m = d.m;
  const diz = (tipo: Lida["tipo"], texto?: unknown): Lida => ({ tipo, texto: String(texto ?? "").slice(0, MAX_TEXTO) });
  if (m.conversation || m.extendedTextMessage?.text) return diz("texto", m.conversation || m.extendedTextMessage.text);
  if (m.imageMessage) return diz("imagem", m.imageMessage.caption);
  if (m.videoMessage ?? m.ptvMessage) return diz("video", (m.videoMessage ?? m.ptvMessage).caption);
  if (m.audioMessage) return diz("audio");
  if (m.stickerMessage) return diz("figurinha");
  if (m.documentMessage) return diz("documento", m.documentMessage.caption || m.documentMessage.fileName);
  const modelo = m.templateMessage?.hydratedTemplate ?? m.templateMessage?.interactiveMessageTemplate;
  const local = m.locationMessage ?? m.liveLocationMessage;
  const enquete = m.pollCreationMessage ?? m.pollCreationMessageV2 ?? m.pollCreationMessageV3 ?? m.pollCreationMessageV5;
  const texto = [
    m.contactMessage && `Contato: ${m.contactMessage.displayName || "sem nome"}`,
    m.contactsArrayMessage && `Contatos: ${(m.contactsArrayMessage.contacts ?? []).map((c: No) => c.displayName).join(", ")}`,
    local && `Localização: https://maps.google.com/?q=${Number(local.degreesLatitude)},${Number(local.degreesLongitude)}`,
    enquete && `Enquete: ${enquete.name}\n${(enquete.options ?? []).map((o: No) => `- ${o.optionName}`).join("\n")}`,
    modelo?.hydratedContentText ?? modelo?.body?.text,
    m.interactiveMessage?.body?.text,
    m.buttonsMessage?.contentText,
    m.listMessage?.description ?? m.listMessage?.title,
    m.buttonsResponseMessage?.selectedDisplayText,
    m.templateButtonReplyMessage?.selectedDisplayText,
    m.listResponseMessage?.title,
    m.interactiveResponseMessage?.body?.text,
    m.groupInviteMessage && `Convite para o grupo ${m.groupInviteMessage.groupName || ""}`,
    m.productMessage?.product?.title,
    m.orderMessage && (m.orderMessage.message || "Pedido pelo catálogo"),
    m.eventMessage?.name,
  ].find((t): t is string => typeof t === "string" && Boolean(t.trim()));
  if (texto) return diz("texto", texto);
  return Object.keys(m).some((n) => m[n] != null && !TECNICA.test(n)) ? diz("celular") : null;
}

/** O arquivo da mensagem. `no` e o pedaco que a biblioteca sabe baixar. */
export function arquivoDa(bruta: No | null | undefined): { tipo: TipoArquivo; mime: string; tamanho: number; no: No } | null {
  const d = desembrulhar(bruta);
  if (!d || d.vistaUnica) return null;
  for (const [chave, tipo, mime] of [
    ["imageMessage", "imagem", "image/jpeg"],
    ["videoMessage", "video", "video/mp4"],
    ["ptvMessage", "video", "video/mp4"],
    ["audioMessage", "audio", "audio/ogg"],
    ["stickerMessage", "figurinha", "image/webp"],
    ["documentMessage", "documento", "application/octet-stream"],
  ] as const) {
    const a = d.m[chave];
    if (a) return { tipo, mime: String(a.mimetype || mime).split(";")[0]!.trim().toLowerCase(), tamanho: Number(a.fileLength ?? 0), no: { [chave === "ptvMessage" ? "videoMessage" : chave]: a } };
  }
  return null;
}

/** Qual mensagem esta responde. */
export function citadaDa(bruta: No | null | undefined): { id: string; texto: string; de: string } | null {
  const d = desembrulhar(bruta);
  const c = d && (Object.values(d.m).find((v) => v && typeof v === "object" && v.contextInfo) as No | undefined)?.contextInfo;
  if (!c?.stanzaId || !c.quotedMessage) return null;
  const q = lerMensagem(c.quotedMessage);
  return { id: String(c.stanzaId), texto: (q?.texto || NOMES[q?.tipo ?? "celular"] || "Mensagem").slice(0, 300), de: String(c.participant || "") };
}
const NOMES: Record<string, string> = { imagem: "Foto", video: "Vídeo", audio: "Áudio", figurinha: "Figurinha", documento: "Documento", vista_unica: "Visualização única" };
