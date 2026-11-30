import { NextRequest, NextResponse } from "next/server";
import { lerTokenSessao } from "@/lib/auth";

export async function middleware(request: NextRequest) {
  const segredoInterno = process.env.PEGA_OFERTA_INTERNO;
  if (segredoInterno && request.headers.get("x-pega-interno") === segredoInterno) {
    return NextResponse.next();
  }

  // Em desenvolvimento sem segredo, permite a sessão local ainda não configurada.
  if (!process.env.AUTH_SECRET && process.env.NODE_ENV !== "production") return NextResponse.next();

  const cookie = request.cookies.get("po_sessao")?.value;
  if (cookie && lerTokenSessao(cookie)) return NextResponse.next();

  return NextResponse.json({ erro: "Não autenticado" }, { status: 401 });
}

export const config = {
  // nodejs: o segredo da sessao pode estar so no banco (configuracoes.auth_secret), que o edge nao le
  runtime: "nodejs",
  matcher: ["/api/((?!auth(?:/|$)|v1(?:/|$)).*)"],
};
