import { NextResponse } from "next/server";
import {
  PREFIXO_BUFFER,
  contasBuffer,
  listarCanaisBuffer,
  mascararChave,
  nomeDestinoBuffer,
  publicarStoryGrupoNoBuffer,
  removerContaBuffer,
  renomearContaBuffer,
  salvarContaBuffer,
  type CanalBuffer,
} from "@/lib/buffer";
import { lerRegrasRedes } from "@/lib/regras-redes";
import { aplicarRegrasNoCanal } from "@/lib/regras-redes-canais";
import { lerModeloArte, salvarModeloArte, validarModelo } from "@/lib/arte-story";
import { adicionarGrupo, atualizarGrupo, limiteDaFilaISO, listarGrupos, removerGrupo } from "@/lib/grupos";
import { getConfigOperacao, getDb, type Marca, type Oferta } from "@/lib/db";
import { inicioDoDiaISO } from "@/lib/disparador";
import { aplicarPalavrasBloqueadas } from "@/lib/filtro-oferta";
import { formatarMensagemOferta } from "@/lib/mensagem-oferta";

export const dynamic = "force-dynamic";

const TEMPLATE_PADRAO = "🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n\n🛒 {{link}}";

/** Canais ligados na Esteira, com o modo, posts de hoje e o ultimo post. */
function destinos() {
  // listarGrupos cria as tabelas da esteira se faltarem: vem antes das consultas
  const grupos = listarGrupos();
  const db = getDb();
  const numeros = new Map(
    (
      db
        .prepare(
          `SELECT destino,
                  SUM(CASE WHEN status IN ('enviado', 'simulado') AND criado_em >= ? THEN 1 ELSE 0 END) AS hoje,
                  SUM(CASE WHEN status = 'erro' AND criado_em >= ? THEN 1 ELSE 0 END) AS erros_hoje,
                  MAX(CASE WHEN status IN ('enviado', 'simulado') THEN criado_em END) AS ultimo
           FROM envios WHERE canal = 'buffer' GROUP BY destino`
        )
        .all(inicioDoDiaISO(), inicioDoDiaISO()) as Array<{ destino: string; hoje: number; erros_hoje: number; ultimo: string | null }>
    ).map((r) => [r.destino, r])
  );
  const fila = new Map(
    (
      db
        .prepare(
          `SELECT x.jid, COUNT(*) AS n FROM grupo_esteira x JOIN ofertas o ON o.id = x.oferta_id
           WHERE x.jid LIKE 'buffer:%' AND x.status = 'fila' AND o.status != 'descartada' AND o.criado_em >= ?
           GROUP BY x.jid`
        )
        .all(limiteDaFilaISO()) as Array<{ jid: string; n: number }>
    ).map((r) => [r.jid, r.n])
  );
  return grupos
    .filter((g) => g.jid.startsWith(PREFIXO_BUFFER))
    .map((g) => ({
      canal_id: g.jid.slice(PREFIXO_BUFFER.length),
      jid: g.jid,
      nome: g.nome,
      rede: g.instancia,
      automatico: g.modo === "auto",
      intervalo_min: g.intervalo_envio_min,
      hoje: numeros.get(g.jid)?.hoje || 0,
      erros_hoje: numeros.get(g.jid)?.erros_hoje || 0,
      ultimo: numeros.get(g.jid)?.ultimo || null,
      fila: fila.get(g.jid) || 0,
    }));
}

/** As ultimas ofertas com foto e preco: a tela troca entre elas na previa da arte e do texto. */
function exemplos() {
  const db = getDb();
  const { palavras_bloqueadas, substituto_palavras } = getConfigOperacao();
  const ofertas = db
    .prepare(
      "SELECT * FROM ofertas WHERE length(imagem_url) > 0 AND preco > 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 8"
    )
    .all() as unknown as Oferta[];
  const marcas = new Map<string, Marca | undefined>();
  return ofertas.map((o) => {
    if (!marcas.has(o.marca_id)) marcas.set(o.marca_id, db.prepare("SELECT * FROM marcas WHERE id = ?").get(o.marca_id) as Marca | undefined);
    return {
      id: o.id,
      titulo: o.titulo,
      loja: o.loja,
      preco: o.preco,
      desconto_pct: o.desconto_pct,
      cupom: o.cupom,
      url_afiliado: o.url_afiliado,
      imagem_url: o.imagem_url,
      mensagem: aplicarPalavrasBloqueadas(
        formatarMensagemOferta(o, marcas.get(o.marca_id)?.template_mensagem || TEMPLATE_PADRAO),
        palavras_bloqueadas,
        substituto_palavras
      ),
    };
  });
}

function resumo() {
  const r = getDb()
    .prepare(
      `SELECT SUM(CASE WHEN status IN ('enviado', 'simulado') AND criado_em >= ? THEN 1 ELSE 0 END) AS hoje,
              SUM(CASE WHEN status = 'erro' AND criado_em >= ? THEN 1 ELSE 0 END) AS erros_24h,
              COUNT(*) AS total
       FROM envios WHERE canal = 'buffer'`
    )
    .get(inicioDoDiaISO(), new Date(Date.now() - 86_400_000).toISOString()) as { hoje: number | null; erros_24h: number | null; total: number };
  return { hoje: r.hoje || 0, erros_24h: r.erros_24h || 0, total: r.total || 0 };
}

export async function GET(req: Request) {
  const forcar = new URL(req.url).searchParams.has("atualizar");
  const contas = contasBuffer();
  let canais: CanalBuffer[] = [];
  let erros: Record<string, string> = {};
  if (contas.length) ({ canais, erros } = await listarCanaisBuffer(forcar));
  return NextResponse.json({
    configurado: contas.length > 0,
    contas: contas.map((c) => ({
      id: c.id,
      nome: c.nome,
      chave: mascararChave(c.chave),
      criado_em: c.criado_em,
      canais: canais.filter((x) => x.conta_id === c.id).length,
      erro: erros[c.id] || "",
    })),
    canais,
    destinos: destinos(),
    resumo: resumo(),
    exemplos: exemplos(),
    modelo: lerModeloArte(),
    modo_teste: getConfigOperacao().modo_teste,
  });
}

type Corpo = {
  acao?: string;
  chave?: string;
  nome?: string;
  conta_id?: string;
  canal_id?: string;
  canal_ids?: string[];
  modelo?: unknown;
};

/** Liga o canal na Esteira. Devolve o motivo quando nao da. */
function ligarCanal(canal: CanalBuffer | undefined): string {
  if (!canal) return "Canal não encontrado no Buffer. Atualize a lista.";
  if (!canal.suportado) return "O pega ainda não publica nessa rede.";
  if (canal.so_lembrete) return "Instagram pessoal só aceita lembrete no celular. Mude a conta para Profissional no Instagram.";
  if (canal.bloqueado) return "Canal desconectado ou bloqueado no Buffer. Reconecte lá.";
  const jid = `${PREFIXO_BUFFER}${canal.id}`;
  const novo = !listarGrupos().some((g) => g.jid === jid);
  adicionarGrupo(jid, nomeDestinoBuffer(canal), canal.rede);
  // Rede social pede ritmo mais calmo que grupo: o plano gratis do Buffer da ~33 posts/dia por canal
  if (novo) {
    atualizarGrupo(jid, { intervalo_envio_min: 30 });
    // Canal novo ja nasce com as Regras das redes (nicho, loja, preco...)
    aplicarRegrasNoCanal(jid, lerRegrasRedes());
  }
  return "";
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Corpo;
  try {
    switch (body.acao) {
      case "adicionar_conta":
        await salvarContaBuffer({ nome: body.nome, chave: String(body.chave || "") });
        break;
      case "trocar_chave":
        if (!contasBuffer().some((c) => c.id === body.conta_id)) return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
        await salvarContaBuffer({ id: body.conta_id, chave: String(body.chave || "") });
        break;
      case "renomear_conta":
        renomearContaBuffer(String(body.conta_id || ""), String(body.nome || ""));
        break;
      case "remover_conta": {
        await listarCanaisBuffer();
        for (const id of removerContaBuffer(String(body.conta_id || ""))) removerGrupo(`${PREFIXO_BUFFER}${id}`);
        break;
      }
      case "ligar": {
        const motivo = ligarCanal((await listarCanaisBuffer()).canais.find((c) => c.id === body.canal_id));
        if (motivo) return NextResponse.json({ erro: motivo }, { status: 400 });
        break;
      }
      case "ligar_varios": {
        const { canais } = await listarCanaisBuffer();
        const ids = new Set((body.canal_ids || []).map(String));
        const falhas = canais.filter((c) => ids.has(c.id)).map(ligarCanal).filter(Boolean);
        if (falhas.length === ids.size && ids.size > 0) return NextResponse.json({ erro: falhas[0] }, { status: 400 });
        break;
      }
      case "desligar":
        removerGrupo(`${PREFIXO_BUFFER}${String(body.canal_id || "")}`);
        break;
      case "story_grupo": {
        const r = await publicarStoryGrupoNoBuffer(String(body.canal_id || ""));
        if (!r.ok) return NextResponse.json({ erro: r.detalhe }, { status: 400 });
        break;
      }
      case "salvar_modelo": {
        const r = validarModelo(body.modelo);
        if ("erro" in r) return NextResponse.json({ erro: r.erro }, { status: 400 });
        salvarModeloArte(r.modelo);
        break;
      }
      default:
        return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : "Falha ao falar com o Buffer." }, { status: 400 });
  }
  return GET(new Request(new URL(req.url).origin + "/api/buffer"));
}
