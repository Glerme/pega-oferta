export function aplicarPalavrasBloqueadas(texto: string, palavras: string, substituto: string): string {
  const termos = palavras.split(/\r\n?|\n/).map((linha) => linha.trim()).filter(Boolean);
  if (!termos.length) return texto;

  const alternativas = termos.sort((a, b) => b.length - a.length)
    .map((termo) => termo.replace(/[.*+?^{}()|[\]\\]/g, "\\$&"));
  return texto.replace(new RegExp(alternativas.join("|"), "giu"), () => substituto)
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+$/gm, "");
}
