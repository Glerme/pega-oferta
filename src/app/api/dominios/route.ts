import { NextResponse } from "next/server";
import { Resolver } from "node:dns/promises";
import { z } from "zod";
import { cadastrarDominio, checarDominio, listarDominios, normalizarDominio, pausarDominio, tokenDoDominio } from "@/lib/dominios";
import { urlPadraoDosLinks } from "@/lib/hosts";

export const dynamic = "force-dynamic";

// IPs do painel, mostrados no cartão do domínio para o registro A do domínio raiz. Falha de DNS só omite a dica.
async function painel() {
  const origem = urlPadraoDosLinks();
  const ips = origem ? await new Resolver({ timeout: 1500, tries: 1 }).resolve4(new URL(origem).hostname).catch(() => []) : [];
  return NextResponse.json({ dominios: listarDominios(), origem_padrao: origem, ips_padrao: ips });
}

export const GET = painel;

const acaoDominio = z.object({
  acao: z.enum(["cadastrar", "verificar", "pausar", "reativar"]),
  host: z.string().trim().min(1).max(254).transform(normalizarDominio).refine(Boolean),
});

export async function POST(req: Request) {
  const dados = acaoDominio.safeParse(await req.json().catch(() => null));
  if (!dados.success) {
    return NextResponse.json({ erro: "Informe um domínio público, como meudominio.com.br." }, { status: 400 });
  }
  const { acao, host } = dados.data;

  if (acao === "cadastrar") {
    if (!cadastrarDominio(host)) {
      return NextResponse.json({ erro: "Use um domínio novo, diferente do host do painel. O painel precisa de uma URL HTTPS configurada." }, { status: 409 });
    }
  } else {
    if (!tokenDoDominio(host)) return NextResponse.json({ erro: "Domínio não encontrado." }, { status: 404 });
    if (acao === "pausar") pausarDominio(host);
    else await checarDominio(host, acao === "reativar");
  }

  return painel();
}
