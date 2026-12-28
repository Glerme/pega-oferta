import { getConfigOperacao } from "@/lib/db";

export const dynamic = "force-dynamic";

/** A logo do projeto como arquivo. O endereco leva a versao dela (enderecoDaLogo), entao o navegador guarda. */
export function GET() {
  const m = /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/.exec(getConfigOperacao().logo_data_url);
  if (!m) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(m[2], "base64")), {
    headers: {
      "Content-Type": m[1],
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      // SVG aberto direto nao pode rodar script com o login do painel
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
