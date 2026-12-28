import { cache } from "react";
import { tagValida } from "./afiliado";
import { abrirPedidos } from "./busca";
import { contasBuffer } from "./buffer";
import { canalDoDestino, type Canal } from "./canais";
import { getConfigOperacao, type Marca } from "./db";
import { getDbV3 } from "./db-v3";
import { conversasLigadas, totalNaoLidas } from "./conversas";
import { getConfigAutomacao, getDbV4 } from "./db-v4";
import { iaLigada } from "./ia/config";
import { getDbQuebra, quebraLigada } from "./quebra";
import { ESPERA_VOCE } from "./quebra-banco";
import { listarGrupos } from "./grupos";
import { cabecalhosWhatsapp } from "./segredo-interno";
import { listarBots } from "./telegram";

export async function lerWhatsapp(): Promise<{ conectado: boolean; numero: string }> {
  try {
    const r = await fetch(`${(process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "")}/status`, {
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
      headers: cabecalhosWhatsapp(),
    });
    const st = (await r.json()) as { estado?: string; numero?: string | null };
    return { conectado: r.ok && st.estado === "conectado", numero: st.numero || "" };
  } catch {
    return { conectado: false, numero: "" };
  }
}

/** Que canais a pessoa ja usa. Com grupo escolhido, uma queda do WhatsApp nao some com ele do menu. */
export function canaisLigados(conectado: boolean): Record<Canal, boolean> {
  return {
    whatsapp: conectado || listarGrupos().some((g) => canalDoDestino(g.jid) === "whatsapp"),
    telegram: listarBots().length > 0,
    redes: contasBuffer().length > 0,
  };
}

/** O que o menu e a tela inicial precisam saber. Lido uma vez so por pagina aberta. */
export const estadoDoPainel = cache(async () => {
  getDbV3();
  const db = getDbV4();
  const config = getConfigOperacao();
  const whatsapp = await lerWhatsapp();
  const marca = db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as unknown as Marca | undefined;
  const temTag = Boolean(
    marca && [marca.amazon_tag, marca.shopee_id, marca.mercadolivre_tag, marca.aliexpress_id, marca.awin_id].some((t) => tagValida(t))
  );
  const ofertas = db
    .prepare("SELECT titulo, preco FROM ofertas WHERE exemplo = 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 200")
    .all() as Array<{ titulo: string; preco: number }>;
  const querem = db.prepare("SELECT id, desejo_produto AS quer, desejo_preco_max AS teto FROM crm_contatos WHERE status IN ('ativo', 'avisado') AND desejo_produto != ''").all() as Array<{ id: string; quer: string; teto: number }>;
  const quem = abrirPedidos(querem);
  const pedidos = new Set(ofertas.flatMap((o) => quem(o.titulo).filter((p) => p.teto <= 0 || (o.preco > 0 && o.preco <= p.teto)).map((p) => p.id))).size;
  const precos = (db.prepare("SELECT COUNT(*) AS n FROM monitores_preco WHERE status = 'alvo_atingido'").get() as { n: number }).n;
  const salaLigada = quebraLigada();
  const chatLigado = conversasLigadas();
  const duvidosas = salaLigada
    ? (
        getDbQuebra()
          .prepare(`SELECT COUNT(*) AS n FROM quebra q JOIN ofertas o ON o.id = q.oferta_id WHERE ${ESPERA_VOCE}`)
          .get() as { n: number }
      ).n
    : 0;
  return {
    config,
    whatsapp,
    temTag,
    canais: canaisLigados(whatsapp.conectado),
    pedidos,
    precos,
    duvidosas,
    conversas: chatLigado ? totalNaoLidas() : 0,
    quebraLigada: salaLigada,
    conversasLigadas: chatLigado,
    iaLigada: iaLigada(),
    buscaAtiva: getConfigAutomacao().ativo,
  };
});
