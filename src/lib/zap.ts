import { cabecalhosWhatsapp } from "./segredo-interno";

/** Erro com frase pronta para a pessoa ler. */
export class ErroZap extends Error {}

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

/** Pede uma coisa ao servico local do WhatsApp. */
export async function pedirAoZap<T = Record<string, unknown>>(rota: string, corpo?: Record<string, unknown>, ms = 90_000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${WA_URL}${rota}`, {
      method: corpo ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
      body: corpo ? JSON.stringify(corpo) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(ms),
    });
  } catch {
    throw new ErroZap("O WhatsApp está desligado. Ligue em Números.");
  }
  const d = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (!r.ok) throw new ErroZap(d.erro || "O WhatsApp não respondeu. Tente de novo.");
  return d;
}
