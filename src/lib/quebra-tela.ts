import { lerQuandoAcabar, type QuandoAcabar } from "./acabou";
import { linkDeLojaOficial } from "./afiliado";
import { lerBusca } from "./busca";
import type { Marca, Oferta } from "./db";
import type { OpiniaoIa } from "./ia/tarefas";
import { parsearTextoOferta } from "./parser";
import { avaliar, getDbQuebra, historicoDoProduto, lerLista, lerNaLoja, lerRigor, montarCaminho, porQueNaoLe, quebraLigada, type LinhaQuebra, type PassoDoLink } from "./quebra";
import { iaLigada } from "./ia/config";
import { chaveDoProduto, ESPERA_VOCE } from "./quebra-banco";
import { resumirHistorico, type HistoricoPreco, type Motivo, type Rigor, type Veredito } from "./veredito";

// O que a tela da Sala de quebra mostra.

export type AbaQuebra = "olhar" | "boa" | "sem_conferir" | "lixo" | "acabaram" | "espera";

export interface ItemQuebra {
  id: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number;
  desconto: number;
  cupom: string;
  imagem_url: string;
  em: string;
  veredito: Veredito | "";
  passa: boolean;
  decisao: string;
  motivo: Motivo | null;
  repetidas: number;
  /** O que a sua IA achou. */
  ia: OpiniaoIa | null;
}

export interface RaioX extends ItemQuebra {
  url_loja: string;
  preco_anunciado: number;
  preco_loja: number;
  lida_em: string;
  motivos: Motivo[];
  caminho: PassoDoLink[];
  historico: HistoricoPreco;
  precos: Array<{ preco: number; em: string }>;
  vieram: Array<{ origem: string; preco: number; cupom: string }>;
  /** Colada agora na busca: ainda nao foi guardada. */
  solta?: boolean;
}

export interface TelaQuebra {
  total: Record<AbaQuebra, number>;
  itens: ItemQuebra[];
  rigor: Rigor;
  acabar: QuandoAcabar;
  ia: boolean;
  fontes: Array<{ origem: string; total: number; boa: number; sem_conferir: number; duvidosa: number; lixo: number }>;
  /** Lojas que da para ligar para conferir mais. */
  faltam: Array<{ loja: string; texto: string; ofertas: number }>;
}

type Linha = Omit<LinhaQuebra, "criado_em"> & Oferta & { repetidas: number };

const CAMPOS = `o.*, q.*, o.criado_em AS criado_em, (SELECT COUNT(*) FROM quebra_repetidas r WHERE r.oferta_id = o.id) AS repetidas`;
const DE = "FROM quebra q JOIN ofertas o ON o.id = q.oferta_id";
const ONDE: Record<AbaQuebra, string> = {
  olhar: ESPERA_VOCE,
  boa: "q.veredito = 'boa'",
  sem_conferir: "q.veredito = 'sem_conferir'",
  lixo: "(q.veredito = 'lixo' OR q.decisao = 'fora')",
  acabaram: "q.veredito = 'lixo' AND q.decisao = '' AND o.status = 'enviada'",
  espera: "q.veredito = '' AND o.status != 'descartada'",
};

function item(l: Linha): ItemQuebra {
  return {
    id: l.oferta_id,
    titulo: l.titulo,
    loja: l.loja,
    preco: l.preco,
    preco_antigo: Number(l.preco_antigo) || 0,
    desconto: Number(l.desconto_pct) || 0,
    cupom: l.cupom,
    imagem_url: l.imagem_url,
    em: l.criado_em,
    veredito: l.veredito,
    passa: l.passa === 1,
    decisao: l.decisao,
    motivo: lerLista<Motivo>(l.motivos)[0] || null,
    repetidas: l.repetidas,
    ia: l.ia ? (JSON.parse(l.ia) as OpiniaoIa) : null,
  };
}

export function lerTela(aba: AbaQuebra, busca: string, achadas?: string[]): TelaQuebra {
  const db = getDbQuebra();
  const { palavras, teto } = lerBusca(busca);
  const procura = palavras.length > 0 || teto > 0;
  const filtro = palavras.map(() => " AND LOWER(o.titulo || ' ' || o.cupom) LIKE ?").join("") + (teto ? " AND o.preco > 0 AND o.preco <= ?" : "");
  const valores: Array<string | number> = [...palavras.map((p) => `%${p}%`), ...(teto ? [teto] : [])];
  // Procurando um produto, vale a sala inteira, do mais barato para o mais caro
  const linhas = (
    achadas
      ? achadas.map((id) => db.prepare(`SELECT ${CAMPOS} ${DE} WHERE q.oferta_id = ?`).get(id)).filter(Boolean)
      : procura
      ? db.prepare(`SELECT ${CAMPOS} ${DE} WHERE q.veredito != 'lixo'${filtro} ORDER BY o.preco = 0, o.preco LIMIT 80`).all(...valores)
      : db.prepare(`SELECT ${CAMPOS} ${DE} WHERE ${ONDE[aba]} ORDER BY o.criado_em DESC LIMIT 80`).all()
  ) as unknown as Linha[];
  const total = {} as Record<AbaQuebra, number>;
  for (const a of Object.keys(ONDE) as AbaQuebra[]) total[a] = (db.prepare(`SELECT COUNT(*) AS n ${DE} WHERE ${ONDE[a]}`).get() as { n: number }).n;
  const mes = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const fontes = db
    .prepare(
      `SELECT origem, SUM(boa) AS boa, SUM(sem_conferir) AS sem_conferir, SUM(duvidosa) AS duvidosa, SUM(lixo) AS lixo,
         SUM(boa + sem_conferir + duvidosa + lixo) AS total FROM quebra_fontes WHERE dia >= ? GROUP BY origem ORDER BY total DESC LIMIT 12`
    )
    .all(mes) as unknown as TelaQuebra["fontes"];
  const porLoja = db
    .prepare(`SELECT o.loja, COUNT(*) AS n ${DE} WHERE q.veredito = 'sem_conferir' AND o.loja IN ('mercadolivre', 'shopee') GROUP BY o.loja`)
    .all() as Array<{ loja: string; n: number }>;
  const rigor = lerRigor();
  const ligada = rigor !== "desligado";
  return {
    total,
    itens: linhas.map(item),
    rigor,
    acabar: lerQuandoAcabar(),
    ia: iaLigada(),
    fontes: fontes.map((f) => ({ ...f })),
    faltam: ligada ? porLoja.map((l) => ({ loja: l.loja, texto: porQueNaoLe(l.loja), ofertas: l.n })).filter((l) => l.texto && !/esperar|navegador/.test(l.texto)) : [],
  };
}

function precosDoProduto(o: Pick<Oferta, "url_original" | "titulo" | "hash_dedup">) {
  const linhas = historicoDoProduto(chaveDoProduto(o));
  return { historico: resumirHistorico(linhas), precos: linhas.slice(-120).map((l) => ({ preco: l.preco, em: l.criado_em })) };
}

export function raioX(id: string): RaioX | null {
  const db = getDbQuebra();
  const l = db.prepare(`SELECT ${CAMPOS} ${DE} WHERE q.oferta_id = ?`).get(id) as unknown as Linha | undefined;
  if (!l) return null;
  return {
    ...item(l),
    url_loja: l.url_original,
    preco_anunciado: l.preco_anunciado,
    preco_loja: l.preco_loja,
    lida_em: l.lida_em,
    motivos: lerLista<Motivo>(l.motivos),
    caminho: lerLista<PassoDoLink>(l.caminho),
    ...precosDoProduto(l),
    vieram: (db.prepare("SELECT origem, preco, cupom FROM quebra_repetidas WHERE oferta_id = ? ORDER BY preco, em LIMIT 12").all(id) as unknown as RaioX["vieram"]).map((v) => ({ ...v })),
  };
}

/** Colou um link ou uma mensagem: quebra na hora, sem guardar nada. */
export async function quebrarTexto(texto: string): Promise<RaioX | { erro: string }> {
  if (!quebraLigada()) return { erro: "Ligue a conferência de preço para conferir links nas lojas." };
  const db = getDbQuebra();
  const marca = db.prepare("SELECT * FROM marcas ORDER BY criado_em LIMIT 1").get() as Marca | undefined;
  if (!marca) return { erro: "Termine a instalação primeiro." };
  const p = await parsearTextoOferta(texto, marca);
  if (!/^https?:/i.test(p.url_original)) return { erro: "Não achei link nessa mensagem." };
  const agora = new Date().toISOString();
  const o = { ...p, id: "", marca_id: marca.id, fonte_id: "fnt_manual", texto_original: texto, criado_em: agora, status: "nova", cliques: 0, exemplo: 0, enviada_em: null } as unknown as Oferta;
  const leitura = linkDeLojaOficial(p.url_afiliado) ? await lerNaLoja(p.url_original, p.preco) : { estado: "sem_acesso" as const, preco: 0, preco_antigo: 0, motivo: "" };
  const j = avaliar(o, leitura);
  const motivos = j.motivos.filter((m) => m.texto);
  return {
    id: "",
    titulo: p.titulo,
    loja: p.loja,
    preco: j.preco,
    preco_antigo: j.preco_antigo,
    desconto: j.desconto,
    cupom: p.cupom,
    imagem_url: p.imagem_url,
    em: agora,
    veredito: j.veredito,
    passa: false,
    decisao: "",
    motivo: motivos[0] || null,
    repetidas: 0,
    ia: null,
    url_loja: p.url_original,
    preco_anunciado: p.preco,
    preco_loja: leitura.preco,
    lida_em: leitura.estado === "sem_acesso" ? "" : agora,
    motivos,
    caminho: montarCaminho(o, "Colada por você"),
    ...precosDoProduto(o),
    vieram: [],
    solta: true,
  };
}
