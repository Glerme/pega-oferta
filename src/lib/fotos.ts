import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MAX_BYTES = 8 * 1024 * 1024;
export const NOME_FOTO = /^[a-f0-9]{40}\.(jpg|png|webp)$/;
const TIPOS: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export function pastaFotos(): string {
  return path.join(process.env.PEGA_DADOS_DIR?.trim() || path.join(process.cwd(), "dados"), "fotos");
}

export function tipoDaFoto(nome: string): string {
  return TIPOS[nome.split(".").pop() || ""] || "application/octet-stream";
}

/** Extensao pelo conteudo (nao pelo que o cliente diz). null = nao e jpg/png/webp. */
function extensaoPorBytes(b: Buffer): "jpg" | "png" | "webp" | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

/** Grava a imagem em base64 na pasta, com nome <sha1>.<ext>. "" se nao for jpg/png/webp ate 8 MB. */
function gravarImagem(pasta: string, base64: string): string {
  if (base64.length > MAX_BYTES * 1.4) return "";
  const buf = Buffer.from(base64.replace(/^data:image\/\w+;base64,/, ""), "base64");
  const ext = buf.length <= MAX_BYTES ? extensaoPorBytes(buf) : null;
  if (!ext) return "";
  const nome = `${crypto.createHash("sha1").update(buf).digest("hex")}.${ext}`;
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, nome), buf);
  return nome;
}

/**
 * Guarda a foto enviada em base64 e devolve a URL publica https (/fotos/<hash>.<ext>), que serve
 * pra prévia do WhatsApp, Telegram e Buffer. "" se nao for imagem valida ou o app nao tem URL https.
 */
export function salvarFotoBase64(base64: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
  if (!base.startsWith("https://")) return "";
  const nome = gravarImagem(pastaFotos(), base64);
  return nome ? `${base}/fotos/${nome}` : "";
}

/** Artes de fundo dos temas (dados/artes): so o painel ve, nao precisam de URL publica. */
export function pastaArtes(): string {
  return path.join(path.dirname(pastaFotos()), "artes");
}

/** Guarda a arte de fundo enviada e devolve o nome do arquivo ("" se nao for imagem valida). */
export function salvarArteBase64(base64: string): string {
  return gravarImagem(pastaArtes(), base64);
}
