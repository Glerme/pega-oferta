import { canalValido, type Canal } from "@/lib/canais";
import { fotosDosGrupos } from "@/lib/conversas";
import { anotarEscolha } from "@/lib/curadoria";
import { responderSeMudou } from "@/lib/versao";
import { NextResponse } from "next/server";
import { z } from "zod";
import { lerPalavrasNicho, LIMITE_PALAVRAS_NICHO, NICHOS } from "@/lib/nichos";
import { dominioAtivo } from "@/lib/dominios";
import { emModoTeste } from "@/lib/disparador";
import {
  adicionarGrupo,
  grupoPorJid,
  atualizarGrupo,
  enviarDoGrupo,
  esteiraDoGrupo,
  esteiraUnica,
  listarCategoriasGrupo,
  listarGrupos,
  moverNaEsteira,
  removerGrupo,
  resumoDosGrupos,
  type ModoGrupo,
} from "@/lib/grupos";

export const dynamic = "force-dynamic";

const palavras = z.string().max(LIMITE_PALAVRAS_NICHO).transform(lerPalavrasNicho);
const filtrosPersonalizados = z.object({
  palavras_incluir: palavras.optional(),
  palavras_excluir: palavras.optional(),
  categorias_ids: z.array(z.string().max(80)).optional(),
  nova_categoria: z.object({
    nome: z.string().trim().min(1).max(80),
    palavras: palavras.refine((termos) => termos.length > 0),
  }).optional(),
});

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const jid = params.get("esteira");
  if (jid) return responderSeMudou(req, () => esteiraDoGrupo(jid));
  if (params.get("painel")) return NextResponse.json(esteiraUnica(params.get("grupo") || null));
  const canal = canalValido(params.get("canal"));
  return responderSeMudou(req, () => listarComResumo(canal));
}

function listarComResumo(canal?: Canal) {
  const resumo = new Map(resumoDosGrupos(canal).map((r) => [r.jid, r]));
  const fotos = fotosDosGrupos();
  return {
    grupos: listarGrupos(canal).map((g) => ({
      ...g,
      foto: fotos.get(g.jid) || "",
      postadas_hoje: resumo.get(g.jid)?.postadas_hoje ?? 0,
      na_fila: resumo.get(g.jid)?.na_fila ?? 0,
      descartadas: resumo.get(g.jid)?.descartadas ?? 0,
    })),
    nichos: NICHOS.map((n) => ({ id: n.id, nome: n.nome })),
    categorias_personalizadas: listarCategoriasGrupo(),
  };
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    acao?: string;
    jid?: string;
    nome?: string;
    instancia?: string;
    oferta_id?: string;
    quantidade?: number;
    lembrete?: boolean;
  };
  const jid = String(body.jid || "").trim();
  if (!jid) return NextResponse.json({ ok: false, erro: "Grupo sem identificador." }, { status: 400 });

  if (body.acao === "enviar") {
    const r = await enviarDoGrupo(jid, {
      ofertaId: body.oferta_id || undefined,
      quantidade: body.quantidade !== undefined ? Number(body.quantidade) : undefined,
      lembrete: body.lembrete === true,
    });
    // simulado: no modo teste nada sai, a tela nao pode prometer o aviso no celular
    return NextResponse.json({ ok: r.enviadas > 0, ...r, simulado: r.enviadas > 0 && emModoTeste() });
  }
  if ((body.acao === "descartar" || body.acao === "voltar") && body.oferta_id) {
    moverNaEsteira(jid, body.oferta_id, body.acao === "descartar" ? "descartada" : "fila");
    return NextResponse.json({ ok: true });
  }

  const grupo = adicionarGrupo(jid, String(body.nome || ""), String(body.instancia || ""));
  return NextResponse.json({ ok: true, grupo });
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown>;
  const filtros = filtrosPersonalizados.safeParse(body);
  if (!filtros.success) {
    return NextResponse.json({ ok: false, erro: "Confira as palavras e informe nome e termos para a nova categoria." }, { status: 400 });
  }
  const { nova_categoria, categorias_ids, ...termos } = filtros.data;
  if (categorias_ids?.length) {
    const disponiveis = new Set(listarCategoriasGrupo().map((categoria) => categoria.id));
    if (categorias_ids.some((id) => !disponiveis.has(id))) {
      return NextResponse.json({ ok: false, erro: "Categoria personalizada não encontrada." }, { status: 400 });
    }
  }
  const jid = String(body.jid || "").trim();
  const dominio = z.string().max(253).optional().safeParse(body.dominio_links);
  if (!dominio.success || (dominio.data && dominio.data !== grupoPorJid(jid)?.dominio_links && !dominioAtivo(dominio.data))) {
    return NextResponse.json({ ok: false, erro: "Escolha o domínio padrão ou um domínio ativo." }, { status: 400 });
  }
  const n = (k: string) => (body[k] !== undefined && body[k] !== "" ? Number(body[k]) : undefined);
  const grupo = atualizarGrupo(jid, {
    ...termos,
    dominio_links: dominio.data,
    categorias_ids: categorias_ids && [...new Set(categorias_ids)],
    nome: typeof body.nome === "string" ? body.nome : undefined,
    instancia: typeof body.instancia === "string" ? body.instancia : undefined,
    nichos: Array.isArray(body.nichos) ? body.nichos.map(String) : undefined,
    modo: body.modo === "auto" || body.modo === "manual" ? (body.modo as ModoGrupo) : undefined,
    desconto_min: n("desconto_min"),
    por_ciclo: n("por_ciclo"),
    intervalo_envio_min: n("intervalo_envio_min"),
    lojas: Array.isArray(body.lojas) ? (body.lojas.map(String) as never) : undefined,
    preco_min: n("preco_min"),
    preco_max: n("preco_max"),
    ativo: typeof body.ativo === "boolean" ? body.ativo : undefined,
  }, nova_categoria);
  if (!grupo) return NextResponse.json({ ok: false, erro: "Grupo nao encontrado." }, { status: 404 });
  return NextResponse.json({ ok: true, grupo });
}

export async function DELETE(req: Request) {
  const jid = new URL(req.url).searchParams.get("jid");
  if (jid) removerGrupo(jid);
  return NextResponse.json({ ok: true });
}
