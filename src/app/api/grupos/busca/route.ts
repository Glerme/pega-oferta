import { NextResponse } from "next/server";
import { z } from "zod";
import { usuarioAtual } from "@/lib/auth";
import {
  LIMITES_BUSCA, LOJAS_BUSCA, buscarAgora, credenciaisBusca, disponibilidadeBusca,
  lerBuscaDoGrupo, lerTermosBusca, padraoBusca, salvarBuscaDoGrupo,
} from "@/lib/busca-termos";

export const dynamic = "force-dynamic";

function dadosBusca(jid: string) {
  const busca = lerBuscaDoGrupo(jid);
  return {
    busca: busca ?? { ...padraoBusca(jid), estado: [] },
    credenciais: credenciaisBusca(),
    disponibilidade: disponibilidadeBusca(jid, busca),
  };
}

export async function GET(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const jid = new URL(req.url).searchParams.get("jid") || "";
  if (!jid) return NextResponse.json({ erro: "Grupo sem identificador." }, { status: 400 });
  return NextResponse.json({ ...dadosBusca(jid), limites: LIMITES_BUSCA });
}

const n = (max: number) => z.coerce.number().min(0).max(max);
const corpo = z.object({
  jid: z.string().trim().min(1).max(200),
  termos: z.string().max(LIMITES_BUSCA.termos * (LIMITES_BUSCA.tamanhoTermo + 2)).optional(),
  lojas: z.array(z.enum(LOJAS_BUSCA as [string, ...string[]])).optional(),
  desconto_min: n(99).optional(),
  preco_min: n(1_000_000).optional(),
  preco_max: n(1_000_000).optional(),
  vendas_min: n(10_000_000).optional(),
  avaliacao_min: n(5).optional(),
  intervalo_horas: z.coerce.number().min(LIMITES_BUSCA.intervaloMinHoras).max(LIMITES_BUSCA.intervaloMaxHoras).optional(),
  paginas: z.coerce.number().int().min(1).max(LIMITES_BUSCA.paginas).optional(),
  por_pagina: z.coerce.number().int().min(1).max(LIMITES_BUSCA.porPagina).optional(),
  ativa: z.boolean().optional(),
});

export async function PUT(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Confira os campos da busca." }, { status: 400 });
  const { jid, termos, lojas, ...resto } = lido.data;
  const salvo = salvarBuscaDoGrupo(jid, {
    ...resto,
    termos: termos !== undefined ? lerTermosBusca(termos) : undefined,
    lojas: lojas as Array<"aliexpress" | "shopee"> | undefined,
  });
  if (!salvo) return NextResponse.json({ erro: "Grupo não encontrado." }, { status: 404 });
  return NextResponse.json(dadosBusca(jid));
}

export async function POST(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const lido = corpo.pick({ jid: true }).safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Grupo sem identificador." }, { status: 400 });
  const { jid } = lido.data;
  const resultado = await buscarAgora(jid);
  if ("disponibilidade" in resultado) {
    return NextResponse.json({ ...dadosBusca(jid), disponibilidade: resultado.disponibilidade }, {
      status: resultado.disponibilidade.estado === "espera" ? 429 : 409,
    });
  }
  return NextResponse.json({ ...dadosBusca(jid), ...resultado });
}
