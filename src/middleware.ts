import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NOME, estaInstalado, usuarioPorCookie } from "@/lib/auth";
import { tokenDoPedido, validarTokenApi } from "@/lib/api-tokens";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { tokenDoDominio } from "@/lib/dominios";
import { HOSTS_LOCAIS, hostDaAutoridade, urlDoPainel, urlPadraoDosLinks } from "@/lib/hosts";
import { lerLinkProprio } from "@/lib/link-proprio";
import { CAMINHO_VERIFICACAO } from "@/lib/verificar-dominio";

/**
 * Telas e /api exigem login (negacao por padrao). Na /api, liberado sem login: so entrar/instalar
 * e o "reportar cupom" da vitrine publica. A /api/v1 tambem aceita token de API.
 * Chamadas entre os processos locais usam o segredo interno (dados/segredo-interno).
 */
export const config = {
  matcher: "/:path*",
  runtime: "nodejs",
};

const ROTAS_PUBLICAS: Array<{ metodos: string[]; rota: RegExp }> = [
  { metodos: ["GET", "POST"], rota: /^\/api\/auth\/?$/ },
  { metodos: ["GET"], rota: /^\/api\/vivo\/?$/ },
  { metodos: ["POST"], rota: /^\/api\/cupons\/[^/]+\/reportar\/?$/ },
];

/** O que qualquer pessoa abre fora da /api: vitrine, paginas e links dos grupos, logo, entrar, instalar, termos e arquivos. */
const TELAS_PUBLICAS = /^\/(vitrine|bio|lp|l|ir|fotos|logo|entrar|instalar|termos|logos|icon\.svg|_next\/static|_next\/image)(\/|$)/;

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

function hostDaUrl(valor: string): string {
  try {
    return new URL(valor.includes("://") ? valor : `http://${valor}`).hostname;
  } catch {
    return "";
  }
}

function hostsDoPainel(): Set<string> {
  const principal = urlDoPainel()?.hostname;
  if (urlPadraoDosLinks() && principal) return new Set([principal]);
  const hosts = new Set(HOSTS_LOCAIS);
  if (principal) hosts.add(principal);
  for (const valor of (process.env.PEGA_HOSTS_PERMITIDOS || "").split(",")) {
    const host = hostDaUrl(valor.trim());
    if (host) hosts.add(host);
  }
  return hosts;
}

function erro(status: number, mensagem: string) {
  return NextResponse.json({ erro: mensagem }, { status });
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const metodo = req.method.toUpperCase();
  const host = hostDaAutoridade(req.headers.get("host") || "");
  const permitidos = hostsDoPainel();
  const api = pathname === "/api" || pathname.startsWith("/api/");

  if (!permitidos.has(host)) {
    if (api && HOSTS_LOCAIS.has(host) && ehChamadaInterna(req.headers)) return NextResponse.next();
    if (!host || HOSTS_LOCAIS.has(host) || (metodo !== "GET" && metodo !== "HEAD")) {
      return erro(403, "Endereço não permitido.");
    }

    if (pathname === CAMINHO_VERIFICACAO || /^\/l\/[A-Za-z0-9]{7}$/.test(pathname)) {
      if (tokenDoDominio(host)) return NextResponse.next();
    }
    // Endereço global antigo conserva apenas as rotas de links e bio que já servia.
    if (pathname === "/bio" || /^\/l\/[A-Za-z0-9]{4,16}$/.test(pathname)) {
      const legado = lerLinkProprio();
      if (legado.url && host === hostDaUrl(legado.url)) return NextResponse.next();
    }
    return erro(403, "Endereço ou rota não permitidos.");
  }

  if (ehChamadaInterna(req.headers)) return NextResponse.next();

  if (!api) {
    if (TELAS_PUBLICAS.test(pathname) || usuarioPorCookie(req.cookies.get(COOKIE_NOME)?.value)) return NextResponse.next();
    return NextResponse.redirect(new URL(estaInstalado() ? "/entrar" : "/instalar", req.url));
  }

  // 3. /api/v1 e /api/mcp com token de API (extensao, n8n, IA). Token nao e enviado sozinho pelo navegador,
  //    entao nao precisa da checagem de origem.
  if ((pathname.startsWith("/api/v1/") || pathname === "/api/mcp") && validarTokenApi(tokenDoPedido(req.headers))) {
    return NextResponse.next();
  }

  // 4. Daqui pra baixo vale o cookie do navegador: bloqueia pedidos vindos de outros sites
  if (!METODOS_SEGUROS.has(metodo)) {
    const origem = req.headers.get("origin");
    const deOutroSite = origem
      ? origem === "null" || !permitidos.has(hostDaUrl(origem))
      : req.headers.get("sec-fetch-site") === "cross-site";
    if (deOutroSite) return erro(403, "Pedido de outro site bloqueado.");
    const tipo = (req.headers.get("content-type") || "").toLowerCase();
    if (tipo && !tipo.startsWith("application/json")) {
      return erro(415, "Envie o corpo como application/json.");
    }
  }

  if (ROTAS_PUBLICAS.some((r) => r.metodos.includes(metodo) && r.rota.test(pathname))) {
    return NextResponse.next();
  }

  if (usuarioPorCookie(req.cookies.get(COOKIE_NOME)?.value)) return NextResponse.next();

  return erro(401, pathname.startsWith("/api/v1/") || pathname === "/api/mcp"
    ? "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..."
    : "Faca login no painel.");
}
