// As tres frentes de venda. Todo destino (grupo, canal, perfil) pertence a uma delas, e quem diz qual e o jid.

export type Canal = "whatsapp" | "telegram" | "redes";

export const CANAIS: Array<{ id: Canal; nome: string; funil: string; destinos: string; ligar: string; destino: string }> = [
  { id: "whatsapp", nome: "WhatsApp", funil: "/whatsapp", destinos: "/cascata", ligar: "/conexoes", destino: "grupo" },
  { id: "telegram", nome: "Telegram", funil: "/telegram", destinos: "/telegram/canais", ligar: "/telegram/canais", destino: "canal" },
  { id: "redes", nome: "Redes", funil: "/redes", destinos: "/redes/contas#canais", ligar: "/redes/contas", destino: "perfil" },
];

/** Rede ligada pelo Buffer: "buffer:<id do canal>". */
export const PREFIXO_BUFFER = "buffer:";
/** Canal ou grupo do Telegram: "telegram:<id do chat>". */
export const PREFIXO_TELEGRAM = "telegram:";
/** WhatsApp por fora do QR Code (Evolution, Z-API, Wuzapi, webhook): "conexao:<id>". */
export const PREFIXO_CONEXAO = "conexao:";

/** Canal do WhatsApp: recebe oferta como um grupo, mas nao tem convite, conversa nem resposta. */
export const ehCanalDoZap = (jid: string) => jid.endsWith("@newsletter");

export function canalDoDestino(jid: string): Canal {
  if (jid.startsWith(PREFIXO_BUFFER)) return "redes";
  return jid.startsWith(PREFIXO_TELEGRAM) ? "telegram" : "whatsapp";
}

export const canalValido = (v: unknown): Canal | undefined => CANAIS.find((c) => c.id === v)?.id;
export const nomeDoCanal = (id: Canal) => CANAIS.find((c) => c.id === id)!.nome;

/** Os envios de um canal na tabela `envios` (apelido e). */
export const ENVIOS_DO_CANAL: Record<Canal, string> = {
  whatsapp: "e.canal NOT IN ('telegram', 'buffer', 'sistema')",
  telegram: "e.canal = 'telegram'",
  redes: "e.canal = 'buffer'",
};

export interface SituacaoNoDestino {
  jid: string;
  status: "fila" | "enviada" | "descartada" | "fora";
  motivo: string;
}

/** Como uma oferta esta num canal inteiro. "sem" = o canal nao tem nenhum destino. */
export interface SituacaoNoCanal {
  canal: Canal;
  estado: "sem" | "fila" | "saiu" | "fora";
  motivo: string;
  destinos: number;
  sairam: number;
  na_fila: number;
}

export function resumirCanais(destinos: SituacaoNoDestino[]): SituacaoNoCanal[] {
  return CANAIS.map(({ id }) => {
    const meus = destinos.filter((d) => canalDoDestino(d.jid) === id);
    const sairam = meus.filter((d) => d.status === "enviada").length;
    const na_fila = meus.filter((d) => d.status === "fila").length;
    const motivos = new Set(meus.filter((d) => d.status === "descartada").map((d) => d.motivo));
    const estado = !meus.length ? "sem" : na_fila ? "fila" : sairam ? "saiu" : "fora";
    return { canal: id, estado, motivo: estado === "fora" && motivos.size === 1 ? [...motivos][0] : "", destinos: meus.length, sairam, na_fila };
  });
}
