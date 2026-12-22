import { downloadMediaMessage, type WASocket } from "@whiskeysockets/baileys";
import type { Logger } from "pino";

const LIMITE_PREVIA_MS = 10_000;
/** Inicio em base64 de jpg, png e webp: a API descarta qualquer outro formato (src/lib/fotos.ts). */
const FORMATO_ACEITO = /^(\/9j\/|iVBORw0KGg|UklGR)/;

/**
 * Foto da mensagem em base64 ("" se nao tem, passa de 8MB ou o download falha). So baixa quando alguem pede.
 * Sem foto anexada, baixa a versao maior da previa do link (extendedTextMessage.thumbnailDirectPath + mediaKey).
 * Se ela nao existe, falha, passa de 8MB, nao e jpg/png/webp ou demora mais de 10s, usa a miniatura que ja vem na mensagem (jpegThumbnail).
 * A API so usa essa imagem quando a pagina da loja nao entrega uma.
 */
export function fotoDaMensagem(
  msg: Parameters<typeof downloadMediaMessage>[0],
  sock: Pick<WASocket, "updateMediaMessage">,
  logger: Logger
): (() => Promise<string>) | undefined {
  const baixar = async () => {
    try {
      const buf = (await downloadMediaMessage(msg, "buffer", {}, {
        logger,
        reuploadRequest: sock.updateMediaMessage,
      })) as Buffer;
      return buf.length > 0 && buf.length <= 8 * 1024 * 1024 ? buf.toString("base64") : "";
    } catch {
      return "";
    }
  };
  if (msg.message?.imageMessage) return baixar;

  const previa = msg.message?.extendedTextMessage;
  const miniatura = previa?.jpegThumbnail?.length ? Buffer.from(previa.jpegThumbnail).toString("base64") : "";
  if (!previa?.thumbnailDirectPath || !previa.mediaKey?.length) return miniatura ? async () => miniatura : undefined;
  return async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // O Baileys nao repassa AbortSignal ao fetch: aqui so paramos de esperar
    const limite = new Promise<string>((resolve) => {
      timer = setTimeout(resolve, LIMITE_PREVIA_MS, "");
    });
    const maior = await Promise.race([baixar(), limite]);
    clearTimeout(timer);
    return FORMATO_ACEITO.test(maior) ? maior : miniatura;
  };
}
