import type { Canal } from "@/lib/canais";
import type { CartaoFunil, DestinoFunil, VendaFunil } from "@/lib/funil";

export type { CartaoFunil, DestinoFunil, VendaFunil };

export interface DadosFunil {
  destinos: Array<{ jid: string; nome: string; auto: boolean }>;
  seguro: "" | "canal" | "tudo";
  chegou: CartaoFunil[];
  fila: CartaoFunil[];
  saiu: CartaoFunil[];
  vendeu: VendaFunil[];
  total: { chegou: number; fila: number; saiu: number; vendeu: number; comissao: number };
}

export type Etapa = "chegou" | "fila" | "saiu" | "vendeu";

export type Avisar = (texto: string, ok?: boolean) => void;

export const LOJAS: Record<string, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Awin",
};
export const nomeLoja = (id: string) => LOJAS[id] || "Outra loja";

export const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function quando(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? hora
    : `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${hora}`;
}

async function pedir(url: string, method: string, corpo?: unknown): Promise<Record<string, unknown>> {
  try {
    const r = await fetch(url, {
      method,
      headers: corpo ? { "Content-Type": "application/json" } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return { ...d, http: r.status, versao: r.headers.get("etag") || "" };
  } catch {
    return { erro: "O painel não respondeu. Confira se o pega-oferta está ligado." };
  }
}

export { pedir };

/** Manda a oferta agora para um destino. As travas do canal dele continuam valendo. */
export async function enviarPara(ofertaId: string, jid: string): Promise<{ ok: boolean; texto: string }> {
  const r = await pedir("/api/grupos", "POST", { acao: "enviar", jid, oferta_id: ofertaId });
  return { ok: Boolean(r.ok), texto: String(r.detalhe || r.erro || (r.ok ? "Enviada." : "Não deu para enviar agora.")) };
}

/** Poe na fila ou tira da fila de um destino. */
export const moverFila = (ofertaId: string, jid: string, para: "voltar" | "descartar") => pedir("/api/grupos", "POST", { acao: para, jid, oferta_id: ofertaId });

/** Uma decisao para um canal inteiro, ou para os tres quando nao vem canal. */
export async function decidir(ofertaId: string, acao: "mandar" | "fila" | "tirar", canal?: Canal): Promise<{ ok: boolean; texto: string }> {
  const r = await pedir(`/api/ofertas/${encodeURIComponent(ofertaId)}/canais`, "POST", { acao, canal });
  return { ok: Boolean(r.ok), texto: String(r.detalhe || r.erro || "Não deu certo.") };
}

/** Busca nas fontes agora e diz o que veio, inclusive quem parou de responder. */
export async function buscarNovas(): Promise<{ ok: boolean; texto: string }> {
  const r = await pedir("/api/fontes/coletar", "POST", {});
  if (r.erro) return { ok: false, texto: String(r.erro) };
  if (!r.fontes) return { ok: false, texto: "Nenhuma fonte ligada." };
  const novas = Number(r.novas) || 0;
  const parados = (r.parados as string[]) || [];
  const texto = novas ? `${novas} ${novas === 1 ? "oferta nova" : "ofertas novas"}. As outras fontes vêm em seguida.` : "Nada novo ainda. As outras fontes vêm em seguida.";
  return { ok: true, texto: parados.length ? `${texto} Sem responder: ${parados.join(", ")}.` : texto };
}
