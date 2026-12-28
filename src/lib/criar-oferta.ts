import { jaExisteRecente } from "./coletor";
import { gerarId, getDb, type Marca, type Oferta } from "./db";
import { registrarPrecoHistorico } from "./db-v3";
import { getDbV4 } from "./db-v4";
import { parsearTextoOferta } from "./parser";
import { registrarCupomAutomatico } from "./scraper-og";

/** Um texto ou link vira oferta: colado no painel, vindo da extensao, da API, do espelho de grupo ou de um agente. */
export async function criarOferta(b: { texto: string; marcaId?: string; fonteId?: string; origem?: string; imagem?: string; criadoEm?: string; aprovada?: boolean; forcar?: boolean }) {
  getDbV4();
  const db = getDb();
  const marca = (b.marcaId ? db.prepare("SELECT * FROM marcas WHERE id = ?").get(b.marcaId) : db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get()) as Marca | undefined;
  if (!marca) return { erro: "sem_marca" as const };
  const origem = b.origem || "";
  // D2: mensagem espelhada prioriza a foto oficial da loja; se faltar ou redirecionar, usa a foto do grupo como reserva
  const espelhada = /^(WhatsApp|Telegram) · /.test(origem);
  const p = await parsearTextoOferta(b.texto, marca, espelhada);
  if (!b.forcar && jaExisteRecente(p.hash_dedup, undefined, undefined, origem ? { origem, preco: p.preco, cupom: p.cupom } : undefined)) return { erro: "repetida" as const, parseada: p };
  const id = gerarId("ofr");
  const em = b.criadoEm && !Number.isNaN(Date.parse(b.criadoEm)) ? new Date(b.criadoEm) : new Date();
  const imagem = espelhada ? p.imagem_url || (b.imagem || "").trim() : (b.imagem || "").trim() || p.imagem_url;
  db.prepare(
    `INSERT INTO ofertas (
      id, marca_id, fonte_id, titulo, nome_produto, loja, preco, preco_antigo, desconto_pct,
      cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
      cliques, exemplo, texto_original, origem_label, criado_em, enviada_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, NULL)`
  ).run(
    id,
    marca.id,
    b.fonteId || "fnt_manual",
    p.titulo,
    p.nome_produto || "",
    p.loja,
    p.preco,
    p.preco_antigo,
    p.desconto_pct,
    p.cupom,
    p.url_original,
    p.url_afiliado,
    imagem,
    p.hash_dedup,
    b.aprovada ? "aprovada" : "nova",
    b.texto.trim(),
    origem,
    em.toISOString()
  );
  if (p.cupom) registrarCupomAutomatico(p.cupom, p.loja, p.titulo);
  registrarPrecoHistorico(p.hash_dedup, p.preco);
  return { oferta: db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id) as unknown as Oferta, parseada: p };
}
