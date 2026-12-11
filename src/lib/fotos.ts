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

/**
 * Apaga de dados/artes as artes que nenhum tema usa mais. So as com mais de `idadeMinimaMs`
 * (padrao 1 h): um upload recente ainda pode estar esperando o tema ser salvo.
 */
export function limparArtesOrfas(emUso: Set<string>, idadeMinimaMs = 60 * 60 * 1000): string[] {
  const pasta = pastaArtes();
  let nomes: string[];
  try {
    nomes = fs.readdirSync(pasta);
  } catch {
    return [];
  }
  const limite = Date.now() - idadeMinimaMs;
  const apagadas: string[] = [];
  for (const nome of nomes) {
    // Validar o nome antes do path.join: so <sha1>.<ext>, nunca sai de dados/artes.
    if (!NOME_FOTO.test(nome) || emUso.has(nome)) continue;
    try {
      const arq = path.join(pasta, nome);
      if (fs.statSync(arq).mtimeMs > limite) continue;
      fs.unlinkSync(arq);
      apagadas.push(nome);
    } catch {
      // Sumiu ou sem permissao: tenta de novo no proximo salvamento.
    }
  }
  return apagadas;
}
