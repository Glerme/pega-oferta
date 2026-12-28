/**
 * O corpo do pedido, sempre um objeto. JSON quebrado, null ou lista viram {} e a rota responde "faltou X" (400) em vez de
 * cair. Os campos de `textos` chegam como texto ou nao chegam.
 */
export async function lerCorpo<T extends object>(req: Request, ...textos: Array<keyof T & string>): Promise<T> {
  const lido: unknown = await req.json().catch(() => null);
  const corpo = (lido && typeof lido === "object" && !Array.isArray(lido) ? lido : {}) as Record<string, unknown>;
  for (const k of textos) {
    const v = corpo[k];
    if (typeof v === "string" || v === undefined) continue;
    if (typeof v === "number") corpo[k] = String(v);
    else delete corpo[k];
  }
  return corpo as T;
}
