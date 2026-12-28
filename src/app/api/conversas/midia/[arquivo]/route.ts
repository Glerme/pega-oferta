import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NOME_ARQUIVO, pastaConversas } from "@/lib/conversas";

export const dynamic = "force-dynamic";

/** Tudo que nao esta aqui baixa como arquivo: nada que veio de fora abre como pagina no endereco do painel. */
const ABRE: Record<string, string> = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  mp4: "video/mp4", mov: "video/quicktime", "3gp": "video/3gpp",
  ogg: "audio/ogg", mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
  pdf: "application/pdf",
};

export async function GET(req: Request, { params }: { params: Promise<{ arquivo: string }> }) {
  const { arquivo } = await params;
  const caminho = path.join(pastaConversas(), arquivo);
  const st = NOME_ARQUIVO.test(arquivo) ? fs.statSync(caminho, { throwIfNoEntry: false }) : undefined;
  if (!st) return new Response(null, { status: 404 });
  const tipo = ABRE[arquivo.split(".")[1]];
  const etiqueta = `"${st.size}-${Math.floor(st.mtimeMs)}"`;
  const cabecalhos: Record<string, string> = {
    "Content-Type": tipo || "application/octet-stream",
    "Content-Disposition": tipo ? "inline" : "attachment",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Accept-Ranges": "bytes",
    ETag: etiqueta,
    // Foto de perfil troca sem mudar de nome; o resto nunca muda
    "Cache-Control": arquivo.startsWith("foto-") ? "private, no-cache" : "private, max-age=31536000, immutable",
  };
  if (req.headers.get("if-none-match") === etiqueta) return new Response(null, { status: 304, headers: cabecalhos });
  // O Safari so toca audio e video se der para pedir um pedaco
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  let ini = 0;
  let fim = st.size - 1;
  if (m && (m[1] || m[2])) {
    ini = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2]));
    if (m[1] && m[2]) fim = Math.min(fim, Number(m[2]));
    if (ini > fim) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${st.size}` } });
    cabecalhos["Content-Range"] = `bytes ${ini}-${fim}/${st.size}`;
  }
  cabecalhos["Content-Length"] = String(fim - ini + 1);
  return new Response(Readable.toWeb(fs.createReadStream(caminho, { start: ini, end: fim })) as ReadableStream, { status: cabecalhos["Content-Range"] ? 206 : 200, headers: cabecalhos });
}
