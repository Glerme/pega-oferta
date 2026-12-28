const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palavras = (t: string) => semAcento(t).match(/[a-z0-9]+/g) ?? [];

/** Titulo que atrapalha a mensagem: comprido demais, gritando ou com enfeite. */
export function tituloBaguncado(t: string): boolean {
  const letras = t.replace(/[^\p{L}]/gu, "");
  const gritando = letras.length > 20 && letras.replace(/[^\p{Lu}]/gu, "").length / letras.length > 0.7;
  return t.length > 95 || gritando || /!!|\p{Extended_Pictographic}/u.test(t);
}

/** A IA so pode cortar e arrumar. Palavra ou numero que nao estava no original derruba o titulo novo. */
export function tituloConfere(antes: string, novo: string): boolean {
  const tinha = new Set(palavras(antes));
  const tem = palavras(novo);
  return novo.length >= 10 && novo.length <= 95 && novo.length < antes.length + 5 && tem.length >= 2 && !/[\n*_<>]|https?:/.test(novo) && tem.every((p) => tinha.has(p));
}
