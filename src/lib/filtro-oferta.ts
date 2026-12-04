const URL_NA_MENSAGEM = /(https?:\/\/[^\s<>"]+|(?<![\p{L}\p{N}@.-])(?:[\p{L}\p{N}][\p{L}\p{N}-]*\.)+(?:xn--[a-z0-9-]+|\p{L}{2,})(?![\p{L}\p{N}-])(?::\d+)?(?:[/?#][^\s<>"]*)?)/iu;

export function aplicarPalavrasBloqueadas(texto: string, palavras: string, substituto: string): string {
  const termos = palavras.split(/\r\n?|\n/).map((linha) => linha.trim()).filter(Boolean);
  if (!termos.length) return texto;

  const alternativas = termos.sort((a, b) => b.length - a.length)
    .map((termo) => termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const bloqueadas = new RegExp(alternativas.join("|"), "giu");
  return texto.split(URL_NA_MENSAGEM)
    .map((parte, i) => i % 2 === 0 ? parte.replace(bloqueadas, () => substituto) : parte)
    .join("")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+$/gm, "");
}
