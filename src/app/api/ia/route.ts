import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { salvarCuradoria } from "@/lib/curadoria";
import { desfazer, lerDiario } from "@/lib/diario";
import { lerPiloto, responderSugestao, salvarPiloto } from "@/lib/ia/piloto";
import { curadoriaParaTela } from "@/lib/curadoria-tela";
import { agoraIa, esquecerErro, iaLigada, iaParaTela, lerIa, salvarIa, type ConfigIa } from "@/lib/ia/config";
import { chamar, ErroIa, listarModelos, PROVEDORES, type MensagemIa, type ProvedorIa } from "@/lib/ia/modelo";
import { escreverResumo, responder, ultimoResumo } from "@/lib/ia/tarefas";
import { soltar } from "@/lib/pausas";
import { responderParaTela, salvarResponder } from "@/lib/responder-sozinho";
import { numerosDeHoje, oQueArrumar } from "@/lib/saude";
import { ErroZap } from "@/lib/zap";
import { lerDono, mandarResumo, salvarDono } from "@/lib/zap-dono";

export const dynamic = "force-dynamic";

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const falhou = (e: unknown) => {
  const conhecido = e instanceof ErroIa || e instanceof ErroZap;
  if (!conhecido) console.error("[ia]", e);
  return NextResponse.json({ erro: conhecido ? e.message : "A IA falhou. Tente de novo." }, { status: 502 });
};

export async function GET() {
  return NextResponse.json({ ia: iaParaTela(), erro_ia: agoraIa.erro, hoje: numerosDeHoje(), problemas: await oQueArrumar(), resumo: ultimoResumo(), dono: lerDono(), responder: await responderParaTela(), curadoria: curadoriaParaTela(), piloto: lerPiloto(), diario: lerDiario() });
}

export async function POST(req: Request) {
  const b = await lerCorpo<Record<string, unknown>>(req);
  try {
    if (b.acao === "perguntar") {
      const conversa = (Array.isArray(b.conversa) ? b.conversa : [])
        .map((m: Partial<MensagemIa>) => ({ papel: m?.papel === "ia" ? ("ia" as const) : ("usuario" as const), texto: texto(m?.texto, 2_000) }))
        .filter((m) => m.texto);
      if (conversa.at(-1)?.papel !== "usuario") return NextResponse.json({ erro: "Escreva a pergunta." }, { status: 400 });
      return NextResponse.json({ resposta: await responder(conversa) });
    }
    if (b.acao === "dono") return NextResponse.json({ dono: salvarDono(b) });
    if (b.acao === "responder") {
      salvarResponder(b);
      return NextResponse.json({ responder: await responderParaTela() });
    }
    if (b.acao === "curadoria") {
      if (b.modo && b.modo !== "desligada" && !iaLigada()) return NextResponse.json({ erro: "Ligue uma IA primeiro." }, { status: 400 });
      salvarCuradoria(b);
      esquecerErro();
      return NextResponse.json({ ok: true });
    }
    if (b.acao === "piloto") {
      if (b.modo !== "desligado" && !iaLigada()) return NextResponse.json({ erro: "Ligue uma IA primeiro." }, { status: 400 });
      salvarPiloto(b.modo);
      return NextResponse.json({ ok: true });
    }
    if (b.acao === "desfazer") {
      const r = desfazer(texto(b.id, 60));
      return NextResponse.json(r.ok ? r : { erro: r.detalhe }, { status: r.ok ? 200 : 409 });
    }
    if (b.acao === "sugestao") {
      const ok = responderSugestao(texto(b.id, 60), b.sim === true);
      return NextResponse.json(ok ? { ok } : { erro: "Isso não dá mais para fazer." }, { status: ok ? 200 : 409 });
    }
    if (b.acao === "sem_reserva") {
      salvarIa({ reserva: null });
      return NextResponse.json({ ia: iaParaTela() });
    }
    if (b.acao === "soltar") return NextResponse.json({ ok: soltar(texto(b.alvo, 200)) });
    if (b.acao === "testar_dono") {
      await mandarResumo();
      return NextResponse.json({ ok: true });
    }
    if (b.acao === "resumo") return NextResponse.json({ resposta: await escreverResumo() });

    if (b.acao === "ajustar") {
      const novo: Partial<ConfigIa> = {};
      if (b.duvidosas === "opina" || b.duvidosas === "decide") novo.duvidosas = b.duvidosas;
      if (typeof b.titulos === "boolean") novo.titulos = b.titulos;
      if (typeof b.teto === "number" && b.teto >= 0 && b.teto <= 1_000) novo.teto = b.teto;
      if (typeof b.modelo === "string" && b.modelo.trim()) novo.modelo = texto(b.modelo, 120);
      salvarIa(novo);
      esquecerErro();
      return NextResponse.json({ ia: iaParaTela() });
    }
    if (b.acao === "desligar") {
      salvarIa({ provedor: "", chave: "", modelo: "", url: "" });
      esquecerErro();
      return NextResponse.json({ ia: iaParaTela() });
    }

    if (b.acao === "modelos" || b.acao === "ligar") {
      const provedor = String(b.provedor || "") as ProvedorIa;
      if (!Object.hasOwn(PROVEDORES, provedor)) return NextResponse.json({ erro: "Escolha a IA." }, { status: 400 });
      const atual = lerIa();
      const reserva = b.reserva === true;
      const salva = reserva ? atual.reserva || { provedor: "", chave: "", modelo: "", url: "" } : atual;
      // Campo vazio = usar a chave ja guardada, mas so para a mesma IA
      const chave = texto(b.chave, 400) || (salva.provedor === provedor ? salva.chave : "");
      const url = texto(b.url, 300) || (salva.provedor === provedor ? salva.url : "");
      if (!chave && provedor !== "compativel") return NextResponse.json({ erro: "Cole a chave." }, { status: 400 });
      if (b.acao === "modelos") {
        const modelos = await listarModelos(provedor, chave, url);
        const preferido = PROVEDORES[provedor].modelo;
        return NextResponse.json({ modelos, modelo: modelos.includes(preferido) ? preferido : "" });
      }
      const modelo = texto(b.modelo, 120);
      // So fica ligada se respondeu de verdade
      await chamar({ provedor, chave, modelo, url, sistema: "Responda só com a palavra OK.", mensagens: [{ papel: "usuario", texto: "Teste. Responda OK." }], maxTokens: 1_000, timeoutMs: 45_000 });
      const acesso = { provedor, chave, modelo, url: provedor === "compativel" ? url : "" };
      salvarIa(reserva ? { reserva: acesso } : acesso);
      esquecerErro();
      return NextResponse.json({ ia: iaParaTela() });
    }
    return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
  } catch (e) {
    return falhou(e);
  }
}
