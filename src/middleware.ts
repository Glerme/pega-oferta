import { NextRequest, NextResponse } from "next/server";

async function sessaoValida(valor: string): Promise<boolean> {
  const segredo = process.env.AUTH_SECRET;
  if (!segredo) return false;
  const [payload, assinatura, extra] = valor.split(".");
  if (!payload || !assinatura || extra) return false;

  try {
    const chave = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(segredo),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const assinaturaBase64 = assinatura.replace(/-/g, "+").replace(/_/g, "/");
    const assinaturaBytes = Uint8Array.from(
      atob(assinaturaBase64 + "=".repeat((4 - (assinaturaBase64.length % 4)) % 4)),
      (c) => c.charCodeAt(0)
    );
    if (!(await crypto.subtle.verify("HMAC", chave, assinaturaBytes, new TextEncoder().encode(payload)))) return false;

    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const preenchido = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const dados = JSON.parse(atob(preenchido)) as { uid?: string; iat?: number };
    const agora = Date.now();
    return Boolean(
      dados.uid && Number.isFinite(dados.iat) && dados.iat! <= agora && agora - dados.iat! < 30 * 24 * 60 * 60 * 1000
    );
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const segredoInterno = process.env.PEGA_OFERTA_INTERNO;
  if (segredoInterno && request.headers.get("x-pega-interno") === segredoInterno) {
    return NextResponse.next();
  }

  // Em desenvolvimento sem segredo, permite a sessão local ainda não configurada.
  if (!process.env.AUTH_SECRET && process.env.NODE_ENV !== "production") return NextResponse.next();

  const cookie = request.cookies.get("po_sessao")?.value;
  if (cookie && (await sessaoValida(cookie))) return NextResponse.next();

  return NextResponse.json({ erro: "Não autenticado" }, { status: 401 });
}

export const config = {
  matcher: ["/api/((?!auth(?:/|$)|v1(?:/|$)).*)"],
};
