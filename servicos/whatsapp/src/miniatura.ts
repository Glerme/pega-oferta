import sharp from "sharp";

/** A previa que aparece na conversa antes de a pessoa baixar a foto. Sem ela, o WhatsApp mostra um quadro vazio. */
export async function comPrevia(foto: Buffer): Promise<{ jpegThumbnail?: string; width?: number; height?: number }> {
  try {
    const { data } = await sharp(foto, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(160, 160, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#fff" })
      .jpeg({ quality: 60 })
      .toBuffer({ resolveWithObject: true });
    const m = await sharp(foto).metadata();
    // Foto de celular deitada: a medida que vale e a de depois de girar
    const virada = (m.orientation ?? 1) >= 5;
    return { jpegThumbnail: data.toString("base64"), width: virada ? m.height : m.width, height: virada ? m.width : m.height };
  } catch {
    // A foto vai mesmo sem previa
    return {};
  }
}
