/** Links de loja num texto. */
export const linksDeLoja = (texto: string) =>
  texto.match(/(?:https?:\/\/)?(?:[\w-]+\.)*(?:amazon\.com(?:\.br)?|amzn\.\w{2,3}|a\.co|link\.amazon|mercadoli[vb]re\.com(?:\.br)?|meli\.la|shopee\.com\.br|shope\.ee|shp\.ee|aliexpress\.com)\/[^\s<>()*]+/gi) ?? [];

/** Os que ja sairam daqui com a tag da pessoa: nao precisa perguntar de novo. */
export const meusLinks = new Set<string>();

/** Loja manda foto em WebP e AVIF, que alguns celulares nao abrem no WhatsApp: vai tudo em JPEG. */
export async function fotoParaMandar(dataUrl: string): Promise<File> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * escala);
  c.height = Math.round(img.naturalHeight * escala);
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.9));
  if (!b) throw new Error("sem foto");
  return new File([b], "oferta.jpg", { type: "image/jpeg" });
}
