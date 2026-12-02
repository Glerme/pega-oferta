import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { isJidGroup, prepareWAMessageMedia, type WASocket, type WAUrlInfo } from "@whiskeysockets/baileys";

type SocketEnvio = Pick<WASocket, "sendMessage" | "waUploadToServer">;

function dadosPreviaOferta(dados: unknown, texto: string) {
  if (!dados || typeof dados !== "object" || !("url" in dados) || !("titulo" in dados)) return;
  const { url, titulo } = dados;
  if (typeof url !== "string" || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return;
  if (typeof titulo !== "string" || !texto.split(/\s+/).includes(url)) return;
  return { url, titulo: titulo.trim() };
}

async function prepararPreviaOferta(
  { url, titulo }: { url: string; titulo: string },
  imagemUrl: string,
  upload: SocketEnvio["waUploadToServer"]
): Promise<WAUrlInfo | undefined> {
  if (!titulo || !/^https?:\/\//i.test(imagemUrl)) return;
  try {
    // Usa a foto da oferta sem acessar o link curto, que conta cliques em qualquer GET.
    const foto = await fetch(imagemUrl, { signal: AbortSignal.timeout(5000) });
    if (!foto.ok || !foto.body) return;
    const { imageMessage } = await prepareWAMessageMedia(
      { image: { stream: Readable.fromWeb(foto.body as ReadableStream<Uint8Array>) } },
      { upload, mediaTypeOverride: "thumbnail-link", mediaUploadTimeoutMs: 5000 }
    );
    if (!imageMessage?.jpegThumbnail?.length || !imageMessage.directPath) return;
    return {
      "canonical-url": url,
      "matched-text": url,
      title: titulo,
      jpegThumbnail: Buffer.from(imageMessage.jpegThumbnail),
      highQualityThumbnail: imageMessage,
    };
  } catch {
    return;
  }
}

// As fotos de Open Graph das lojas podem ser pequenas para envio como anexo.
function imagemAltaResolucao(url: string): string {
  return url
    .replace(/(mlstatic\.com\/.*D_(?:N?Q)_NP_)(?:2X_)?([^/]+)-[A-Z]\.\w+$/, "$12X_$2-F.jpg")
    .replace(/(media-amazon\.com\/images\/I\/[^./]+)\.[^/]*$/, "$1._SL1500_.jpg");
}

export async function enviarMensagem(
  sock: SocketEnvio,
  jid: string,
  { texto, imagemUrl, imagemBase64, previaOferta }: {
    texto: string;
    imagemUrl: string;
    imagemBase64: string;
    previaOferta?: unknown;
  }
) {
  const oferta = isJidGroup(jid) && dadosPreviaOferta(previaOferta, texto);

  if (imagemBase64) {
    try {
      const limpo = imagemBase64.replace(/^data:image\/\w+;base64,/, "");
      return await sock.sendMessage(jid, { image: Buffer.from(limpo, "base64"), caption: texto });
    } catch {
      // Sem imagem válida, tenta publicar o texto.
    }
  } else {
    const previa = oferta && await prepararPreviaOferta(oferta, imagemUrl, sock.waUploadToServer);
    // A decisão é tomada antes de enviar para não publicar um segundo post se o envio falhar.
    if (previa) return sock.sendMessage(jid, { text: texto, linkPreview: previa });

    if (/^https?:\/\//i.test(imagemUrl)) {
      for (const url of new Set([imagemAltaResolucao(imagemUrl), imagemUrl])) {
        try {
          const enviada = await sock.sendMessage(jid, { image: { url }, caption: texto });
          if (enviada) return enviada;
          break;
        } catch {}
      }
    }
  }

  return sock.sendMessage(jid, oferta ? { text: texto, linkPreview: null } : { text: texto });
}
