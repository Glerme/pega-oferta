import { NextResponse } from "next/server";
import { destinoDoCodigo, registrarClique } from "@/lib/link-proprio";
import { aparelhoDoUa, ehRobo } from "@/lib/rastreio-link";

export const dynamic = "force-dynamic";

/**
 * Link curto publico: conta o clique e manda para a loja. So redireciona para o link que o
 * proprio pega gravou (nunca para um endereco vindo do pedido).
 */
export async function GET(req: Request, context: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await context.params;
  // O teste do painel abre /l/ping pelo endereco publico
  if (codigo === "ping") return new NextResponse("pega-ok", { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  if (!/^[A-Za-z0-9]{4,16}$/.test(codigo)) return new NextResponse("Link não encontrado.", { status: 404 });
  const url = destinoDoCodigo(codigo);
  if (!url) return new NextResponse("Esse link expirou ou não existe.", { status: 404 });
  const ua = req.headers.get("user-agent") || "";
  if (!ehRobo(ua)) {
    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") || "").split(",").pop()?.trim() || "";
    try {
      registrarClique(codigo, ip, ua, aparelhoDoUa(ua));
    } catch {
      /* contar e bonus: o clique nunca deixa de chegar na loja */
    }
  }
  return new NextResponse(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" },
  });
}
