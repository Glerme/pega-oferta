import { NextResponse } from "next/server";
import { salvarFotoBase64 } from "@/lib/fotos";
import { gerarId, type Marca } from "@/lib/db";
import { getConfigAutomacao, getDbV4 } from "@/lib/db-v4";
import { parsearTextoOferta } from "@/lib/parser";
import { jaExisteRecente } from "@/lib/coletor";
import { dispararOferta } from "@/lib/disparador";
import { registrarCupomAutomatico } from "@/lib/scraper-og";
import { registrarPrecoHistorico } from "@/lib/db-v3";
import { autenticarApiV1 } from "@/lib/api-tokens";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json({ erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." }, { status: 401 });
  }
  const db = getDbV4();
  const ofertas = db.prepare("SELECT * FROM ofertas ORDER BY criado_em DESC LIMIT 50").all();
  return NextResponse.json({ ofertas });
}

export async function POST(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json({ erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." }, { status: 401 });
  }
  const db = getDbV4();
  const body = (await req.json()) as {
    texto?: string;
    marca_id?: string;
    disparar?: boolean;
    espelho_ao_vivo?: boolean;
    origem_label?: string;
    imagem_url?: string;
    /** Foto da mensagem de origem (grupo): so vale quando nem a pagina da loja entrega imagem. */
    imagem_base64?: string;
    criado_em?: string;
  };

  if (!body.texto?.trim()) {
    return NextResponse.json({ erro: "Campo texto obrigatorio." }, { status: 400 });
  }

  const marca = (
    body.marca_id
      ? db.prepare("SELECT * FROM marcas WHERE id = ?").get(body.marca_id)
      : db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
  ) as Marca | undefined;

  if (!marca) {
    return NextResponse.json({ erro: "Marca nao encontrada." }, { status: 404 });
  }

  const origemLabel = (body.origem_label || "").trim() || "API / Extensao";
  // Mensagem espelhada de grupo/canal: tenta primeiro a foto da pagina do produto; sem ela, mantem a foto do grupo.
  const espelhada = /^(WhatsApp|Telegram) · /.test(origemLabel) || body.espelho_ao_vivo === true;
  const parseada = await parsearTextoOferta(body.texto, marca, espelhada);
  if (jaExisteRecente(parseada.hash_dedup)) {
    return NextResponse.json({ duplicada: true, parseada }, { status: 409 });
  }

  const id = gerarId("ofr");
  const fotoGrupo = () => (body.imagem_url || "").trim() || (body.imagem_base64 ? salvarFotoBase64(body.imagem_base64) : "");
  const imagem = espelhada
    ? parseada.imagem_url || fotoGrupo()
    : (body.imagem_url || "").trim() || parseada.imagem_url || (body.imagem_base64 ? salvarFotoBase64(body.imagem_base64) : "");
  const podeDisparar = Boolean(body.disparar && parseada.convertido);
  const autoAprovarEspelho = body.espelho_ao_vivo === true && getConfigAutomacao().aprovar_espelho;
  const statusInicial = parseada.convertido && (body.disparar || autoAprovarEspelho) ? "aprovada" : "nova";
  const textoOriginal = parseada.convertido
    ? body.texto.trim()
    : `⚠️ LINK NÃO CONVERTIDO — requer revisão manual\n${body.texto.trim()}`;

  const criadoEm =
    body.criado_em && !Number.isNaN(Date.parse(body.criado_em))
      ? new Date(body.criado_em).toISOString()
      : new Date().toISOString();

  db.prepare(`
    INSERT INTO ofertas (
      id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
      cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
      cliques, exemplo, texto_original, origem_label, nome_produto, criado_em, enviada_em
    ) VALUES (?, ?, 'api_v1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, NULL)
  `).run(
    id,
    marca.id,
    parseada.titulo,
    parseada.loja,
    parseada.preco,
    parseada.preco_antigo,
    parseada.desconto_pct,
    parseada.cupom,
    parseada.url_original,
    parseada.url_afiliado,
    imagem,
    parseada.hash_dedup,
    statusInicial,
    textoOriginal,
    origemLabel,
    parseada.nome_produto,
    criadoEm
  );

  if (parseada.cupom) registrarCupomAutomatico(parseada.cupom, parseada.loja, parseada.titulo);
  registrarPrecoHistorico(parseada.hash_dedup, parseada.preco);
  const disparo = podeDisparar ? await dispararOferta(id) : null;
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id);
  return NextResponse.json({ oferta, disparo, convertido: parseada.convertido, ...(body.disparar && !parseada.convertido ? { motivo: "Link não convertido; oferta salva para aprovação manual." } : {}) }, { status: 201 });
}
