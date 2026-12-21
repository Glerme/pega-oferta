import { NextResponse } from "next/server";
import { destinoDoCodigo, lerLinkProprio, registrarClique } from "@/lib/link-proprio";
import { aparelhoDoUa, ehRobo } from "@/lib/rastreio-link";
import { hostDaAutoridade, HOSTS_LOCAIS, urlDoPainel } from "@/lib/hosts";
import { tokenDoDominio } from "@/lib/dominios";
import { provaDns } from "@/lib/verificar-dominio";

export const dynamic = "force-dynamic";

const texto = (mensagem: string, status = 200) => new NextResponse(mensagem, {
  status,
  headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
});

async function abrir(req: Request, context: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await context.params;
  const host = hostDaAutoridade(req.headers.get("host") || "");
  if (codigo === "verificar") {
    const token = host && tokenDoDominio(host);
    return token ? texto(provaDns(token)) : texto("Domínio não encontrado.", 404);
  }
  if (codigo === "ping") return texto("pega-ok");
  if (!/^[A-Za-z0-9]{4,16}$/.test(codigo)) return texto("Link não encontrado.", 404);

  const painel = urlDoPainel();
  const legado = lerLinkProprio().url;
  const ehPadrao = host === painel?.hostname || (!painel && HOSTS_LOCAIS.has(host));
  const ehLegado = Boolean(legado && host === new URL(legado).hostname);
  const url = destinoDoCodigo(codigo, host, ehPadrao, ehLegado);
  if (!url) return texto("Esse link expirou ou não existe.", 404);

  const ua = req.headers.get("user-agent") || "";
  if (req.method === "GET" && !ehRobo(ua)) {
    // Só um proxy configurado com sobrescrita e origem privada pode fornecer o IP.
    const ip = process.env.PEGA_CONFIAR_PROXY === "1" ? req.headers.get("x-real-ip") || "" : "";
    try {
      registrarClique(codigo, ip, ua, aparelhoDoUa(ua));
    } catch {
      /* Uma falha ao contar cliques não impede o redirecionamento. */
    }
  }
  return new NextResponse(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" },
  });
}

export const GET = abrir;
export const HEAD = abrir;
