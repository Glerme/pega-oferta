import { downloadMediaMessage, type WASocket } from "@whiskeysockets/baileys";
import type { Logger } from "pino";

/**
 * Foto da mensagem em base64 ("" se nao tem, passa de 8MB ou o download falha). So baixa quando alguem pede.
 * Sem foto anexada, usa a miniatura da previa do link (extendedTextMessage.jpegThumbnail), que ja vem na mensagem.
 * A API so usa essa imagem quando a pagina da loja nao entrega uma.
 */
export function fotoDaMensagem(
  msg: Parameters<typeof downloadMediaMessage>[0],
  sock: Pick<WASocket, "updateMediaMessage">,
  logger: Logger
): (() => Promise<string>) | undefined {
  if (!msg.message?.imageMessage) {
    const miniatura = msg.message?.extendedTextMessage?.jpegThumbnail;
    return miniatura?.length ? async () => Buffer.from(miniatura).toString("base64") : undefined;
  }
  return async () => {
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
}
