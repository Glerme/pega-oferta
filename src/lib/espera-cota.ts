/** Prazo informado pelo provedor, com uma pausa local quando não há Retry-After. */
export function esperaCota(resposta: Response, agora = Date.now()): number {
  const cabecalho = resposta.headers.get("Retry-After")?.trim();
  if (cabecalho) {
    const segundos = Number(cabecalho);
    const ate = Number.isFinite(segundos) ? agora + segundos * 1_000 : Date.parse(cabecalho);
    if (Number.isSafeInteger(ate) && ate > agora) return ate;
  }
  return agora + 60_000;
}
