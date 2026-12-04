import { NextResponse } from "next/server";
import { getConfigOperacao, type Marca, type Oferta } from "@/lib/db";
import { getDbV3, type CrmContato } from "@/lib/db-v3";
import { checarImagemObrigatoria, emModoTeste, motivoBloqueioLink, MSG_MODO_TESTE } from "@/lib/disparador";
import { aplicarPalavrasBloqueadas } from "@/lib/filtro-oferta";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";
const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

function textoDoAviso(contato: CrmContato, oferta: Oferta): string {
  const primeiroNome = contato.nome.trim().split(/\s+/)[0] || "";
  const preco = oferta.preco > 0 ? `R$ ${oferta.preco.toFixed(2).replace(".", ",")}` : "";
  return [
    `Oi${primeiroNome ? `, ${primeiroNome}` : ""}! Apareceu o que você pediu:`,
    "",
    `*${oferta.titulo}*`,
    preco ? `💰 ${preco}` : null,
    oferta.cupom ? `🎟️ Cupom: ${oferta.cupom}` : null,
    "",
    `🛒 ${oferta.url_afiliado}`,
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}

/**
 * Avisa um contato dos Pedidos VIP no privado.
 * Aceita { contato_id, oferta_id } (botão do painel) ou { telefone, texto } (texto livre).
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    contato_id?: string;
    oferta_id?: string;
    telefone?: string;
    texto?: string;
    imagem_url?: string;
  };
  const db = getDbV3();

  let telefone = (body.telefone || "").trim();
  let texto = (body.texto || "").trim();
  let imagem = body.imagem_url || "";

  if (body.contato_id && body.oferta_id) {
    const contato = db.prepare("SELECT * FROM crm_contatos WHERE id = ?").get(body.contato_id) as
      | CrmContato
      | undefined;
    if (!contato) return NextResponse.json({ ok: false, erro: "Contato não encontrado." }, { status: 404 });
    const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(body.oferta_id) as Oferta | undefined;
    if (!oferta) return NextResponse.json({ ok: false, erro: "Oferta não encontrada." }, { status: 404 });
    const cfg = getConfigOperacao();
    texto = aplicarPalavrasBloqueadas(texto || textoDoAviso(contato, oferta), cfg.palavras_bloqueadas, cfg.substituto_palavras);
    const bloqueioImagem = checarImagemObrigatoria(oferta, texto, cfg.bloquear_sem_imagem);
    if (bloqueioImagem) {
      return NextResponse.json({ ok: false, status: bloqueioImagem.status, erro: bloqueioImagem.detalhe }, { status: 422 });
    }
    const marca = db.prepare("SELECT * FROM marcas WHERE id = ?").get(oferta.marca_id) as Marca | undefined;
    const bloqueio = motivoBloqueioLink(oferta, marca);
    if (bloqueio) return NextResponse.json({ ok: false, erro: bloqueio }, { status: 422 });
    telefone = telefone || contato.telefone.trim();
    imagem = imagem || oferta.imagem_url || "";
  }

  // Numero brasileiro digitado sem o 55 (ex.: 11999998888) ia pra um numero que nao existe
  if (telefone && !telefone.includes("@")) {
    const digitos = telefone.replace(/\D/g, "");
    telefone = digitos.length === 10 || digitos.length === 11 ? `55${digitos}` : digitos;
  }
  if (!telefone) {
    return NextResponse.json(
      { ok: false, erro: "Esse contato não tem telefone. Cadastre o WhatsApp dele em Pedidos VIP." },
      { status: 400 }
    );
  }
  if (!texto) {
    return NextResponse.json({ ok: false, erro: "Informe a oferta (oferta_id) ou o texto do aviso." }, { status: 400 });
  }

  const marcarAvisado = () => {
    if (body.contato_id) {
      db.prepare("UPDATE crm_contatos SET status = 'avisado' WHERE id = ?").run(body.contato_id);
    }
  };

  if (emModoTeste()) {
    marcarAvisado();
    return NextResponse.json({ ok: true, simulado: true, detalhe: MSG_MODO_TESTE, texto });
  }

  try {
    const res = await fetch(`${WA_URL}/enviar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
      body: JSON.stringify({ destino: telefone, texto, imagem_url: imagem }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
    if (!res.ok || !data.ok) {
      return NextResponse.json(
        { ok: false, erro: data.erro || "Falha no envio via WhatsApp." },
        { status: res.ok ? 502 : res.status }
      );
    }
    marcarAvisado();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, erro: "Servico local do WhatsApp offline." }, { status: 503 });
  }
}
