import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import * as c from "@/lib/conversas";
import { ErroIa } from "@/lib/ia/modelo";
import { rascunharResposta } from "@/lib/ia/tarefas";
import { linkDoGrupo, opcoesParaMandar, porMinhaTag, prepararLink, prepararOferta } from "@/lib/mandar";
import { responderSeMudou } from "@/lib/versao";
import { ErroZap } from "@/lib/zap";

export const dynamic = "force-dynamic";

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const ficha = q.get("ficha");
  if (ficha) return NextResponse.json(c.lerFicha(ficha));
  if (q.get("mandar")) return NextResponse.json(opcoesParaMandar(q.get("id") || "", (q.get("q") || "").slice(0, 120)));
  const limite = Math.min(5_000, Math.max(80, Number(q.get("limite")) || 80));
  return responderSeMudou(req, () => c.lerTelaConversas((q.get("q") || "").slice(0, 120), q.get("arquivadas") === "1", q.get("id") || "", limite), c.versaoDasPresencas());
}

export async function POST(req: Request) {
  const b = await lerCorpo<Record<string, unknown>>(req);
  const id = texto(b.id, 60);
  const msg = texto(b.mensagem, 120);
  const citar = texto(b.citar, 120) || undefined;
  try {
    switch (b.acao) {
      case "ligar": c.ligarConversas(true); break;
      case "desligar":
        c.ligarConversas(false);
        if (b.apagar === true) c.apagarTudo();
        break;
      case "abrir": return NextResponse.json({ ok: true, id: await c.abrirPeloTelefone(texto(b.telefone, 40), texto(b.nome, 120)) });
      case "texto": await c.mandarTexto(id, texto(b.texto, 20_000), citar); break;
      case "audio": await c.mandarAudio(id, String(b.base64 || ""), texto(b.mime, 80), citar); break;
      case "arquivo": await c.mandarArquivo(id, { base64: String(b.base64 || ""), mime: texto(b.mime, 120), nome: texto(b.nome, 200) || "arquivo", legenda: texto(b.texto, 4_000) }, citar); break;
      case "encaminhar": await c.encaminhar(id, msg, [...new Set((Array.isArray(b.para) ? b.para : []).map(String))]); break;
      case "reagir": await c.reagir(id, msg, texto(b.emoji, 16)); break;
      case "editar": await c.editar(id, msg, texto(b.texto, 20_000)); break;
      case "apagar": await c.apagarParaTodos(id, msg); break;
      case "apagar_daqui": c.apagarSoDaqui(id, msg); break;
      case "favoritar": c.favoritar(id, msg, b.sim === true); break;
      case "marcar":
        c.marcarConversa(id, Object.fromEntries((["fixada", "arquivada", "nao_lida"] as const).filter((k) => typeof b[k] === "boolean").map((k) => [k, b[k] as boolean])));
        break;
      case "lida": await c.marcarLida(id); break;
      case "ver":
        // Tela aberta: liga o "online" e o "digitando" dessa pessoa e atualiza a foto se ja faz um dia
        void c.atualizarPerfil(c.pegar(id));
        await c.acompanhar(id);
        break;
      case "digitar": await c.digitando(id, texto(b.oque, 12)); break;
      case "bloquear": await c.bloquear(id, b.sim === true); break;
      case "apagar_conversa": c.apagarConversa(id); break;
      case "rascunho": return NextResponse.json({ ok: true, texto: await rascunharResposta(id) });
      case "preparar": return NextResponse.json({ ok: true, ...(b.oferta ? await prepararOferta(texto(b.oferta, 60)) : await prepararLink(texto(b.link, 4_000))) });
      case "link_grupo": return NextResponse.json({ ok: true, texto: await linkDoGrupo(texto(b.grupo, 80)) });
      case "minha_tag": return NextResponse.json({ ok: true, texto: await porMinhaTag(texto(b.texto, 20_000)) });
      default: return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroZap || e instanceof ErroIa) return NextResponse.json({ erro: e.message }, { status: 422 });
    console.error("[conversas]", e);
    return NextResponse.json({ erro: "Não deu certo. Tente de novo." }, { status: 500 });
  }
}
