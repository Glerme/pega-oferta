import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { salvarQuandoAcabar } from "@/lib/acabou";
import { anotarEscolha } from "@/lib/curadoria";
import { triarTodos } from "@/lib/grupos";
import { ErroIa } from "@/lib/ia/modelo";
import { procurarComIa } from "@/lib/ia/tarefas";
import { acertarPreco, decidir, liberarNaoConferidas, quebrar, salvarRigor } from "@/lib/quebra";
import { lerTela, quebrarTexto, raioX, type AbaQuebra } from "@/lib/quebra-tela";
import { responderSeMudou } from "@/lib/versao";

export const dynamic = "force-dynamic";

const ABAS: AbaQuebra[] = ["olhar", "boa", "sem_conferir", "lixo", "acabaram", "espera"];

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get("oferta");
  if (id) {
    const r = raioX(id);
    return r ? NextResponse.json(r) : NextResponse.json({ erro: "Essa oferta não existe mais." }, { status: 404 });
  }
  const aba = ABAS.find((a) => a === q.get("aba")) || "olhar";
  return responderSeMudou(req, () => lerTela(aba, (q.get("q") || "").slice(0, 120)));
}

export async function POST(req: Request) {
  const b = await lerCorpo<{ acao?: string; id?: string; texto?: string; rigor?: string; modo?: string }>(req, "acao", "id", "texto", "rigor", "modo");
  const id = String(b.id || "");
  if (b.acao === "abrir") {
    const texto = String(b.texto || "").trim().slice(0, 6_000);
    if (!texto) return NextResponse.json({ erro: "Cole um link ou uma mensagem." }, { status: 400 });
    const r = await quebrarTexto(texto);
    return NextResponse.json(r, { status: "erro" in r ? 422 : 200 });
  }
  if (b.acao === "procurar") {
    try {
      const achadas = await procurarComIa(String(b.texto || "").slice(0, 200));
      const tela = lerTela("olhar", "", achadas.map((a) => a.id));
      return NextResponse.json({ itens: tela.itens.map((i) => ({ ...i, motivo: { tom: "neutro", texto: achadas.find((a) => a.id === i.id)?.porque || "" } })) });
    } catch (e) {
      return NextResponse.json({ erro: e instanceof ErroIa ? e.message : "A IA falhou. Tente de novo." }, { status: 502 });
    }
  }
  if (b.acao === "rigor") {
    if (b.rigor !== "desligado" && b.rigor !== "boas" && b.rigor !== "normal" && b.rigor !== "tudo") {
      return NextResponse.json({ erro: "Escolha inválida." }, { status: 400 });
    }
    salvarRigor(b.rigor);
    triarTodos();
    return NextResponse.json({ ok: true });
  }
  if (b.acao === "acabar") {
    if (b.modo !== "nada" && b.modo !== "avisa" && b.modo !== "apaga") return NextResponse.json({ erro: "Escolha inválida." }, { status: 400 });
    salvarQuandoAcabar(b.modo);
    return NextResponse.json({ ok: true });
  }
  if (b.acao === "liberar_nao_conferidas") {
    const liberadas = liberarNaoConferidas();
    triarTodos();
    return NextResponse.json({ ok: true, liberadas });
  }
  let ok = false;
  if (b.acao === "conferir") ok = Boolean(await quebrar(id));
  else if (b.acao === "acertar") ok = acertarPreco(id);
  else if (b.acao === "liberar") ok = decidir(id, "liberada");
  else if (b.acao === "fora") ok = decidir(id, "fora");
  else if (b.acao === "desfazer") ok = decidir(id, "");
  else return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
  if (ok && (b.acao === "liberar" || b.acao === "acertar" || b.acao === "fora")) anotarEscolha(id, b.acao !== "fora");
  if (!ok) return NextResponse.json({ erro: "Essa oferta não existe mais." }, { status: 404 });
  triarTodos();
  return NextResponse.json({ ok: true, oferta: raioX(id) });
}
