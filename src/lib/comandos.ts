// Comandos que a pessoa manda no proprio WhatsApp. So texto entra e sai daqui: quem executa e o zap-dono.

export type Comando =
  | { tipo: "segurar" | "soltar"; alvo: string; nome: string; prazo: "hoje" | "" | number }
  | { tipo: "nao_achei"; nome: string }
  | { tipo: "resumo" | "arrumar" | "ajuda" }
  | { tipo: "buscar" | "perguntar"; texto: string };

const LOJAS: Array<[RegExp, string, string]> = [
  [/^shop?pe+$/, "shopee", "Shopee"],
  [/^amazon$/, "amazon", "Amazon"],
  [/^(mercado ?livre|ml|meli)$/, "mercadolivre", "Mercado Livre"],
  [/^(ali ?express|ali)$/, "aliexpress", "AliExpress"],
  [/^awin$/, "awin", "Awin"],
];

const FRENTES: Array<[RegExp, string, string]> = [
  [/^(whats ?app|zap|whats)$/, "canal:whatsapp", "WhatsApp"],
  [/^telegram$/, "canal:telegram", "Telegram"],
  [/^(redes|redes sociais|outras redes)$/, "canal:redes", "Redes"],
];

export const limpar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s,]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

function acharAlvo(texto: string, grupos: Array<{ jid: string; nome: string }>): { alvo: string; nome: string } | null {
  if (/^(tudo|todos|todas|todos os grupos|os envios|envios|geral)$/.test(texto)) return { alvo: "tudo", nome: "Tudo" };
  const frente = FRENTES.find(([r]) => r.test(texto));
  if (frente) return { alvo: frente[1], nome: frente[2] };
  const loja = LOJAS.find(([r]) => r.test(texto));
  if (loja) return { alvo: `loja:${loja[1]}`, nome: loja[2] };
  if (texto.length < 3) return null;
  const nomes = grupos.map((g) => ({ ...g, limpo: limpar(g.nome) }));
  const igual = nomes.filter((g) => g.limpo === texto);
  const parecido = igual.length ? igual : nomes.filter((g) => g.limpo.includes(texto));
  // Dois grupos com o mesmo pedaco de nome: melhor perguntar do que segurar o errado
  return parecido.length === 1 ? { alvo: `grupo:${parecido[0].jid}`, nome: parecido[0].nome } : null;
}

/**
 * null = e so uma anotacao da pessoa, nao e comigo. Sem o "pega" na frente so vale o que e claramente comando;
 * com ele, vale tambem procurar oferta e perguntar qualquer coisa.
 */
export function lerComando(bruto: string, grupos: Array<{ jid: string; nome: string }>): Comando | null {
  if (bruto.length > 500) return null;
  const inteiro = limpar(bruto);
  const chamou = /^pega( oferta)?\b,?\s*/.exec(inteiro);
  const t = (chamou ? inteiro.slice(chamou[0].length) : inteiro).replace(/,/g, "").trim();
  if (chamou && !t) return { tipo: "ajuda" };
  if (/^(resumo|resumo (do dia|de hoje|hoje))$/.test(t)) return { tipo: "resumo" };
  if (/^(ajuda|comandos)$/.test(t)) return { tipo: "ajuda" };
  if (/^(o que|q|oq)( (eu )?(tem|tenho|preciso|falta))?( (pra|para|de))? arrumar$/.test(t)) return { tipo: "arrumar" };

  const m = /^(segura|segure|pausa|pause|solta|solte|libera|libere)\s+(.+)$/.exec(t);
  if (m) {
    const horas = /\s+por (\d{1,2}) ?(h|hora|horas)$/.exec(m[2]);
    const hoje = /\s+(por |so )?hoje$/.exec(m[2]);
    const resto = m[2].slice(0, (horas ?? hoje)?.index).trim();
    const ehGrupo = /^(o |os )?(grupo|canal) /.exec(resto)?.[2];
    const alvo = resto.replace(/^(o |os )?(grupo|canal) (d[ao]s? )?/, "").replace(/^([ao]s?|d[ao]s?)\s+/, "");
    const achado = acharAlvo(alvo, ehGrupo ? grupos.filter((g) => /@newsletter$|^telegram:/.test(g.jid) === (ehGrupo === "canal")) : grupos);
    if (achado) return { tipo: /^(solt|liber)/.test(m[1]) ? "soltar" : "segurar", ...achado, prazo: horas ? Number(horas[1]) : hoje ? "hoje" : "" };
    return ehGrupo || chamou ? { tipo: "nao_achei", nome: alvo } : null;
  }
  if (!chamou) return null;
  const falado = bruto.trim().replace(/^\s*pega(-|\s)?(oferta)?\b[\s,:]*/i, "").trim();
  const busca = /^(procura|procure|procurar|busca|busque|acha|ache)\s+/i.exec(falado);
  if (busca) return { tipo: "buscar", texto: falado.slice(busca[0].length) };
  return { tipo: "perguntar", texto: falado };
}

const semNove = (t: string) => t.replace(/\D/g, "").replace(/^55(\d{2})9(\d{8})$/, "55$1$2");
/** O mesmo celular, com ou sem o nono digito e com ou sem o 55. */
export function mesmoTelefone(a: string, b: string): boolean {
  const [x, y] = [a, b].map((t) => semNove(comPais(t)));
  return Boolean(x) && x === y;
}
/**
 * So para quem manda no painel: o numero que o WhatsApp entregou, que sempre vem com o pais, contra o que foi salvo.
 * Aqui nada ganha 55: um numero da Belgica (32 84...) tem os mesmos digitos de um celular de DDD 32.
 */
export function ehONumero(doWhatsapp: string, salvo: string): boolean {
  return /^\d{10,15}$/.test(doWhatsapp) && Boolean(salvo) && semNove(doWhatsapp) === semNove(salvo);
}
/** Numero brasileiro digitado sem o 55 ganha o 55. O zero antes do DDD sai. */
export function comPais(t: string): string {
  const d = t.replace(/\D/g, "").replace(/^0+/, "");
  // Comecou com +: a pessoa ja disse o pais
  if (t.trim().startsWith("+")) return d;
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
}
