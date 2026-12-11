import { getDb, type Oferta } from "@/lib/db";
import { gerarArteGrupo, gerarArteStory, lerModeloArte, numeroAchado, validarModelo } from "@/lib/arte-story";
import { gerarArteAchado } from "@/lib/arte-achado";
import { validarTemas } from "@/lib/arte-temas";

export const dynamic = "force-dynamic";

const EXEMPLO = {
  titulo: "Fone de Ouvido Bluetooth com Cancelamento de Ruído",
  loja: "amazon",
  preco: 99.9,
  preco_antigo: 199.9,
  desconto_pct: 50,
  cupom: "",
  imagem_url: "",
};

/**
 * Previa da arte do story com o modelo da tela (salvo ou nao), numa oferta real da fila.
 * No layout Achado, usa o tema que a tela esta editando (salvo ou nao) e o formato pedido, em PNG.
 * sticker: story com a area do adesivo de link (modo lembrete). grupo: story fixo "Entrar no grupo gratis" (tema padrao salvo).
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    modelo?: unknown;
    oferta_id?: string;
    tema?: unknown;
    formato?: string;
    sticker?: boolean;
    grupo?: boolean;
  };
  if (body.grupo) {
    try {
      const jpeg = await gerarArteGrupo();
      return new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
    } catch (e) {
      return Response.json({ erro: e instanceof Error ? e.message : "Falha ao gerar a arte." }, { status: 500 });
    }
  }
  const sticker = body.sticker === true;
  const r = body.modelo === undefined ? { modelo: lerModeloArte() } : validarModelo(body.modelo);
  if ("erro" in r) return Response.json({ erro: r.erro }, { status: 400 });

  const db = getDb();
  const oferta = (
    body.oferta_id
      ? db.prepare("SELECT * FROM ofertas WHERE id = ?").get(body.oferta_id)
      : db
          .prepare(
            "SELECT * FROM ofertas WHERE length(imagem_url) > 0 AND preco > 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 1"
          )
          .get()
  ) as Oferta | undefined;

  if (r.modelo.layout === "achado" && body.tema !== undefined) {
    const t = validarTemas({ temas: [body.tema] });
    if ("erro" in t) return Response.json({ erro: t.erro }, { status: 400 });
    try {
      const png = await gerarArteAchado({
        ofertas: [oferta || EXEMPLO],
        formato: body.formato === "feed" ? "feed" : "story",
        modelo: r.modelo,
        tema: t.temas.temas[0],
        categoria: "",
        numero: numeroAchado(oferta?.id, false),
        sticker: sticker && body.formato !== "feed",
      });
      return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
    } catch (e) {
      return Response.json({ erro: e instanceof Error ? e.message : "Falha ao gerar a arte." }, { status: 500 });
    }
  }

  try {
    const jpeg = await gerarArteStory(oferta || EXEMPLO, r.modelo, { sticker });
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return Response.json({ erro: e instanceof Error ? e.message : "Falha ao gerar a arte." }, { status: 500 });
  }
}
