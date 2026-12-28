// O que alguem pediu numa mensagem solta. So o que e claramente pedido: na duvida, null e a pessoa dona responde.

export type PedidoZap = { tipo: "grupo"; tema: string } | { tipo: "oferta"; texto: string } | { tipo: "mais" };

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const CUMPRIMENTO = /^(?:(?:o+i+e*|ola|opa|eai|e ai|bom dia|boa tarde|boa noite|tudo bem|tudo bom|td bem|blz|beleza|por favor|pfv|pf|amigo|amiga|moco|moca)\b[\s,.!?]*)+/;
const NEGOU = /\b(sai|sair|saio|saia|saindo|nao|remove|remover|tira|tirar|denunciar|golpe)\b/;
const MAIS = /^(?:(?:sim|quero|pode|manda|mostra|tem|ver|quero ver|me manda|me mostra|pode mandar|sim quero)[ ,]*)?(?:mais|mais (?:uma?|opcoes|ofertas)|outras?|proximas?)[\s.!?]*$|^(?:sim|quero|quero sim|sim quero|pode mandar|pode|manda)[\s.!?]*$/;

export function lerPedido(bruto: string): PedidoZap | null {
  if (bruto.length > 160 || /https?:\/\//i.test(bruto)) return null;
  const t = semAcento(bruto).replace(/[^\p{L}\p{N}\s,.$?!]/gu, " ").replace(/\s+/g, " ").trim().replace(CUMPRIMENTO, "").trim();
  // So vale para quem acabou de receber uma oferta: quem chama confere
  if (MAIS.test(t)) return { tipo: "mais" };
  if (/\bgrupos?\b/.test(t)) {
    if (NEGOU.test(t)) return null;
    const pediu =
      /\b(link|convite)\b/.test(t) ||
      /\b(entrar|entro|participar|participo|adiciona|coloca|bota|poe|add)\b.*\bgrupos?\b/.test(t) ||
      /^(tem|qual|cade|manda|quero|passa)\b.{0,20}\bgrupos?\b(?: d[eo]s?(?: \p{L}+){1,3})?[^\p{L}]*$/u.test(t);
    const tema = /\bgrupos? (?:d[eoa]s?|sobre|so de) ((?:\p{L}|\d| ){2,40})/u.exec(t)?.[1] ?? "";
    return pediu ? { tipo: "grupo", tema: tema.trim() } : null;
  }
  const m = /^(?:(?:vc|vcs|voce|voces|ai|a[ei]?) )?(?:tem|teria|tera|procuro|procurando|(?:estou|to|tou) (?:procurando|atras de)|busco|buscando|quero|queria|(?:tem )?(?:alguma )?(?:oferta|promocao|promo|cupom) (?:de|do|da|pra|para))\s+(.+)$/.exec(t);
  if (!m) return null;
  const texto = m[1]
    .replace(/^(?:(?:comprar|alguma|algum|oferta|ofertas|promocao|promo|cupom|um|uma|uns|umas|de|do|da|pra|para) )+/, "")
    .replace(/\b(?:por favor|pfv|em promocao|na promocao|com desconto|barato|barata|hoje|ai|obrigado|obrigada)\b/g, " ")
    .replace(/[?!]|[.,](?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return texto.length >= 2 ? { tipo: "oferta", texto } : null;
}
