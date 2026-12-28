import { linkComTagDoUsuario } from "./afiliado";
import { linkDaLojaComTag } from "./coletor";
import { fotosDosGrupos, ofertasPara, ofertasRecentes, pedidoDe, pegar, type OfertaCurta } from "./conversas";
import type { Marca, Oferta } from "./db";
import type { GrupoCascata } from "./db-v3";
import { motivoBloqueioLink, TEMPLATE_PADRAO } from "./disparador";
import { extrairUrls, formatarMensagemOferta, parsearTextoOferta } from "./parser";
import { getDbQuebra, lerNaLoja } from "./quebra";
import { linkDaLojaNoDestino, linkDoDestino } from "./rastreio";
import { fetchSeguro } from "./rede-segura";
import { credenciaisShopee } from "./shopee-api";
import { ErroZap, pedirAoZap } from "./zap";

// O que da para mandar numa conversa sem sair dela: oferta com a tag da pessoa e link de grupo.

/** Nas vendas, tudo que sai daqui aparece como um canal so. O nome de quem recebeu nunca vai para a loja. */
const CANAL = ["conversas", "Conversas"] as const;
const SEM_TAG = "Não deu para pôr a sua tag nesse link. Confira essa loja em Afiliado.";

export interface GrupoParaMandar {
  id: string;
  nome: string;
  foto: string;
}

const marcaDa = (id?: string) => {
  const db = getDbQuebra();
  const m = (id && db.prepare("SELECT * FROM marcas WHERE id = ?").get(id)) || db.prepare("SELECT * FROM marcas ORDER BY criado_em LIMIT 1").get();
  if (!m) throw new ErroZap("Termine a instalação primeiro.");
  return m as unknown as Marca;
};
/** Links de convite colados a mao em Grupos (os de demonstracao ficam de fora). */
const convites = () => getDbQuebra().prepare("SELECT * FROM grupos_cascata WHERE ativo = 1 AND link_convite NOT LIKE '%exemplo-%' ORDER BY campanha_nome, ordem").all() as unknown as GrupoCascata[];

export function gruposParaMandar(): GrupoParaMandar[] {
  const fotos = fotosDosGrupos();
  const meus = getDbQuebra().prepare("SELECT jid, nome FROM grupos_auto WHERE ativo = 1 AND jid LIKE '%@g.us' ORDER BY nome").all() as Array<{ jid: string; nome: string }>;
  const nomes = new Set(meus.map((g) => g.nome.trim().toLowerCase()));
  return [
    ...meus.map((g) => ({ id: g.jid, nome: g.nome, foto: fotos.get(g.jid) || "" })),
    ...convites().filter((g) => !nomes.has(g.nome_grupo.trim().toLowerCase())).map((g) => ({ id: g.id, nome: g.nome_grupo, foto: "" })),
  ];
}

export function opcoesParaMandar(id: string, busca: string): { ofertas: OfertaCurta[]; grupos: GrupoParaMandar[] } {
  const grupos = gruposParaMandar();
  if (busca) return { ofertas: ofertasPara(busca, 0, 12), grupos: grupos.filter((g) => g.nome.toLowerCase().includes(busca.toLowerCase())) };
  // Sem busca: primeiro o que a pessoa pediu, depois as ultimas boas
  const pedidas = pedidoDe(pegar(id).telefone)?.ofertas ?? [];
  const ja = new Set(pedidas.map((o) => o.titulo));
  return { ofertas: [...pedidas, ...ofertasRecentes(10).filter((o) => !ja.has(o.titulo))].slice(0, 10), grupos };
}

async function baixarFoto(url: string): Promise<string> {
  if (!/^https?:/i.test(url)) return "";
  try {
    const r = await fetchSeguro(url, { signal: AbortSignal.timeout(10_000), headers: { "User-Agent": "Mozilla/5.0" } });
    const tipo = (r.headers.get("content-type") || "").split(";")[0];
    if (!r.ok || !/^image\/(jpeg|png|webp|avif)$/.test(tipo)) return "";
    const b = Buffer.from(await r.arrayBuffer());
    return b.length && b.length < 6_000_000 ? `data:${tipo};base64,${b.toString("base64")}` : "";
  } catch {
    return "";
  }
}

export type Pronta = { texto: string; foto: string };
async function pronta(o: Oferta, link: Promise<string>, marca: Marca): Promise<Pronta> {
  const [url_afiliado, foto] = await Promise.all([link, baixarFoto(o.imagem_url)]);
  return { texto: formatarMensagemOferta({ ...o, url_afiliado }, marca.template_mensagem || TEMPLATE_PADRAO), foto };
}

/** A oferta do jeito que ela sai no grupo: foto, texto e o seu link. */
export async function prepararOferta(id: string): Promise<Pronta> {
  const o = getDbQuebra().prepare("SELECT * FROM ofertas WHERE id = ?").get(id) as Oferta | undefined;
  if (!o) throw new ErroZap("Essa oferta não existe mais.");
  const marca = marcaDa(o.marca_id);
  if (motivoBloqueioLink(o, marca)) throw new ErroZap(SEM_TAG);
  return pronta(o, linkDoDestino(o, ...CANAL, "whatsapp"), marca);
}

/** Para a resposta automatica: a primeira da fila que da para mandar, com foto. Uma por mensagem; o resto sai se a pessoa pedir mais. */
export async function proximaDaFila(fila: OfertaCurta[]): Promise<Pronta | null> {
  for (let o = fila.shift(); o; o = fila.shift()) {
    try {
      const p = await prepararOferta(o.id);
      const mais = fila.length ? `\n\nTenho mais ${fila.length}. Para ver, responda *mais*.` : "";
      // AVIF o WhatsApp mostra como arquivo, nao como foto
      return { texto: p.texto + mais, foto: p.foto.startsWith("data:image/avif") ? "" : p.foto };
    } catch (e) {
      // Saiu da lista ou perdeu a tag nesse meio tempo: vai a seguinte
      if (!(e instanceof ErroZap)) throw e;
    }
  }
  return null;
}

/** Colou o link de um produto: le a pagina e monta a mesma mensagem, sem guardar a oferta. */
export async function prepararLink(texto: string): Promise<Pronta> {
  if (!extrairUrls(texto).length) throw new ErroZap("Cole o link de um produto.");
  const marca = marcaDa();
  const o = (await parsearTextoOferta(texto, marca)) as unknown as Oferta;
  if (motivoBloqueioLink(o, marca)) throw new ErroZap(SEM_TAG);
  // So o link colado nao traz preco: vale o que a loja mostra agora
  if (!o.preco) {
    const l = await lerNaLoja(o.url_original).catch(() => null);
    if (l?.estado === "acabou") throw new ErroZap("Esse produto está sem estoque na loja.");
    if (l?.estado === "lida") Object.assign(o, { preco: l.preco, preco_antigo: l.preco_antigo, desconto_pct: l.preco_antigo > l.preco ? Math.round(100 - (l.preco / l.preco_antigo) * 100) : 0 });
  }
  return pronta(o, linkDaLojaNoDestino(o.url_afiliado, ...CANAL), marca);
}

/** Troca os links de loja de um texto pelos seus. Um que nao der, nao troca nenhum: metade trocada engana. */
export async function porMinhaTag(texto: string): Promise<string> {
  const marca = marcaDa();
  let novo = texto;
  // Do maior para o menor: um link pode ser o comeco de outro
  for (const url of extrairUrls(texto).sort((a, b) => b.length - a.length)) {
    if (linkComTagDoUsuario(url, marca, { shopeeApiAtiva: Boolean(credenciaisShopee()), urlOriginal: url })) continue;
    const l = await linkDaLojaComTag(url, marca).catch(() => null);
    if (!l || motivoBloqueioLink({ url_afiliado: l.urlAfiliado, url_original: l.urlLoja }, marca)) throw new ErroZap(SEM_TAG);
    const escrito = novo.includes(url) ? url : url.replace(/^https:\/\//, "");
    novo = novo.split(escrito).join(await linkDaLojaNoDestino(l.urlAfiliado, ...CANAL));
  }
  return novo;
}

/** Nome e link de convite. O WhatsApp so entrega o link para quem e admin; sem isso vale o que foi colado em Grupos. */
export async function linkDoGrupo(id: string): Promise<string> {
  const g = getDbQuebra().prepare("SELECT jid, nome, instancia FROM grupos_auto WHERE jid = ?").get(id) as { jid: string; nome: string; instancia: string } | undefined;
  const colado = convites().find((c) => c.id === id || (g && c.nome_grupo.trim().toLowerCase() === g.nome.trim().toLowerCase()));
  if (!g && !colado) throw new ErroZap("Esse grupo não está mais aqui.");
  let link = "";
  if (g) {
    try {
      link = (await pedirAoZap<{ link?: string }>(`/convite?${new URLSearchParams({ jid: g.jid, ...(g.instancia ? { instancia: g.instancia } : {}) })}`, undefined, 20_000)).link || "";
    } catch (e) {
      if (!colado && e instanceof ErroZap && /desligad|desconectad/i.test(e.message)) throw new ErroZap("O WhatsApp está desligado. Ligue em Números.");
    }
  }
  link ||= colado?.link_convite || "";
  if (!link) throw new ErroZap("O WhatsApp só dá o link para quem é admin do grupo. Se você tem o link, cole em Grupos e canais, Link de convite.");
  return `*${g?.nome || colado!.nome_grupo}*\n${link}`;
}
