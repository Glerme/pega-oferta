import { ENVIOS_DO_CANAL, type Canal } from "./canais";
import { inicioDoDiaISO } from "./disparador";
import { getDbGrupos, limiteDaFilaISO, listarGrupos, PASSOU_NA_QUEBRA, triarTodos, type StatusNaEsteira } from "./grupos";
import { contadorDeCliques } from "./link-proprio";
import { oQueEstaSeguro } from "./pausas";
import { rastreioDoDestino, vendasDesde } from "./rastreio";

// O caminho de uma oferta numa leitura so: chegou, entrou na fila, saiu e vendeu. De um canal, ou dos tres juntos.

export interface DestinoFunil {
  jid: string;
  nome: string;
  status: StatusNaEsteira | "fora";
  motivo: string;
}

export interface CartaoFunil {
  oferta_id: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  imagem_url: string;
  /** Quando entrou nesta etapa. */
  em: string;
  jid: string;
  destino: string;
  motivo: string;
  simulado: boolean;
  cliques: number;
  /** Na fila: em quantos destinos ela ja saiu. */
  ja_saiu: number;
  /** Chegou: em quantos destinos nao combinou. Na fila: em quantos falta sair. */
  faltam: number;
}

export interface VendaFunil {
  id: string;
  produto: string;
  imagem_url: string;
  loja: string;
  valor: number;
  comissao: number;
  em: string;
  destino: string;
}

export interface FiltroFunil {
  /** Sem canal: os tres juntos. */
  canal?: Canal;
  dias?: number;
  jid?: string;
  loja?: string;
  nicho?: string;
  busca?: string;
}

type Linha = Record<string, unknown>;

const CAMPOS = "o.titulo, o.loja, o.preco, o.preco_antigo, o.desconto_pct, o.cupom, o.imagem_url";
const LIMITE = 60;

function cartao(r: Linha): CartaoFunil {
  return {
    oferta_id: String(r.oferta_id || ""),
    // Oferta ja apagada: o titulo fica na primeira linha da mensagem que saiu
    titulo: String(r.titulo || String(r.mensagem || "").split("\n").find((l) => l.trim()) || "Oferta apagada"),
    loja: String(r.loja || ""),
    preco: Number(r.preco) || 0,
    preco_antigo: r.preco_antigo == null ? null : Number(r.preco_antigo),
    desconto_pct: r.desconto_pct == null ? null : Number(r.desconto_pct),
    cupom: String(r.cupom || ""),
    imagem_url: String(r.imagem_url || ""),
    em: String(r.em || ""),
    jid: String(r.jid || ""),
    destino: "",
    motivo: String(r.motivo || ""),
    simulado: r.envio === "simulado",
    cliques: 0,
    ja_saiu: Number(r.vezes) || 0,
    faltam: 0,
  };
}

/** Filtros da oferta (loja, nicho e busca), iguais em todas as etapas. */
function condicoes(f: FiltroFunil): { sql: string; valores: string[] } {
  const partes: string[] = [];
  const valores: string[] = [];
  if (f.loja) {
    partes.push("o.loja = ?");
    valores.push(f.loja);
  }
  if (f.nicho) {
    partes.push("(',' || COALESCE(o.nichos, '') || ',') LIKE ?");
    valores.push(`%,${f.nicho},%`);
  }
  if (f.busca) {
    partes.push("(LOWER(o.titulo) LIKE ? OR LOWER(o.cupom) LIKE ?)");
    const termo = `%${f.busca.toLowerCase()}%`;
    valores.push(termo, termo);
  }
  return { sql: partes.map((p) => ` AND ${p}`).join(""), valores };
}

/** Para onde da pra mandar: cada grupo, canal ou perfil ligado. */
export function destinosDoFunil(canal?: Canal): Array<{ jid: string; nome: string; auto: boolean }> {
  return listarGrupos(canal).map((g) => ({ jid: g.jid, nome: g.nome || "Grupo", auto: g.ativo && g.modo === "auto" }));
}

/**
 * Cada oferta fica numa etapa so. Enquanto faltar um destino ela esta na fila, mesmo que ja tenha saido em outro.
 * Pede o jid de cada grupo nos valores. O + em jid obriga o banco a procurar pela oferta, que tem poucas linhas, e nao
 * pelo grupo, que tem milhares.
 */
export function condicaoNaFila(grupos: number): string {
  const vagas = Array(grupos).fill("?").join(",") || "''";
  return `EXISTS (SELECT 1 FROM grupo_esteira x WHERE x.oferta_id = o.id AND x.status = 'fila' AND o.criado_em >= ? AND +x.jid IN (${vagas}))`;
}

export function lerFunil(f: FiltroFunil) {
  const db = getDbGrupos();
  triarTodos();
  const desde = (f.dias || 1) <= 1 ? inicioDoDiaISO() : new Date(Date.now() - (f.dias || 1) * 86_400_000).toISOString();
  const destinos = destinosDoFunil(f.canal);
  const nomes = new Map(destinos.map((d) => [d.jid, d.nome]));
  const { sql, valores } = condicoes(f);

  const grupos = destinos.filter((d) => !f.jid || d.jid === f.jid).map((d) => d.jid);

  const total = (consulta: string, ...params: Array<string | number>) =>
    (db.prepare(`SELECT COUNT(*) AS n ${consulta}`).get(...params) as { n: number }).n;
  const lista = (campos: string, consulta: string, ordem: string, ...params: Array<string | number>) =>
    (db.prepare(`SELECT ${campos}, ${CAMPOS} ${consulta} ORDER BY ${ordem} LIMIT ${LIMITE}`).all(...params) as Linha[]).map(cartao);

  const naFila = condicaoNaFila(grupos.length);
  const corteFila = limiteDaFilaISO();
  const doDestino = f.jid ? " AND e.destino = ?" : f.canal ? ` AND ${ENVIOS_DO_CANAL[f.canal]}` : "";
  const soJid = f.jid ? [f.jid] : [];
  const envio = `e.status IN ('enviado', 'simulado')${doDestino}`;

  // 1. Chegou: ainda sem fila e sem envio, esperando voce olhar
  const deChegou = `FROM ofertas o WHERE o.exemplo = 0 AND o.status != 'descartada' AND o.criado_em >= ? AND ${PASSOU_NA_QUEBRA}${sql} AND NOT ${naFila} AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.oferta_id = o.id AND ${envio})`;
  const pChegou = [desde, ...valores, corteFila, ...grupos, ...soJid];
  const chegou = lista("o.id AS oferta_id, o.criado_em AS em", deChegou, "o.criado_em DESC", ...pChegou);
  for (const c of chegou) {
    const todos = destinosDaOferta(c.oferta_id, destinos, corteFila).filter((d) => !f.jid || d.jid === f.jid);
    const fora = todos.filter((d) => d.status === "descartada");
    c.faltam = fora.length;
    if (todos.length === 1) c.jid = todos[0].jid;
    c.motivo = fora.length === 1 || new Set(fora.map((d) => d.motivo)).size === 1 ? fora[0].motivo : "";
  }

  // 2. Na fila (sempre a fila de agora, sem recorte de data)
  const deFila = `FROM ofertas o WHERE o.exemplo = 0 AND o.status != 'descartada' AND ${naFila}${sql}`;
  const pFila = [corteFila, ...grupos, ...valores];
  const fila = lista("o.id AS oferta_id, o.criado_em AS em", deFila, "o.criado_em DESC", ...pFila);
  for (const c of fila) {
    const todos = destinosDaOferta(c.oferta_id, destinos, corteFila).filter((d) => !f.jid || d.jid === f.jid);
    c.ja_saiu = todos.filter((d) => d.status === "enviada").length;
    const naFilaDe = todos.filter((d) => d.status === "fila");
    c.faltam = naFilaDe.length;
    if (naFilaDe.length === 1) c.jid = naFilaDe[0].jid;
    c.destino = naFilaDe.length === 1 ? naFilaDe[0].nome : `${naFilaDe.length} destinos`;
  }

  // 3. Saiu: foi para todos os destinos dela (ou simulou, no modo teste). Vale o envio mais novo. O + faz comecar pela data
  const deSaiu = `FROM envios e LEFT JOIN ofertas o ON o.id = e.oferta_id WHERE ${envio} AND e.criado_em >= ?${sql} AND NOT ${naFila}`;
  const pSaiu = [...soJid, desde, ...valores, corteFila, ...grupos];
  const saiu = lista(
    "e.destino AS jid, e.oferta_id, e.status AS envio, e.mensagem, MAX(e.criado_em) AS em, COUNT(DISTINCT e.destino) AS vezes",
    deSaiu + " GROUP BY +e.oferta_id",
    "em DESC",
    ...pSaiu
  );
  const cliquesDe = contadorDeCliques(desde, f.jid);
  for (const c of saiu) {
    c.destino = c.ja_saiu > 1 ? `${c.ja_saiu} destinos` : nomes.get(c.jid) || "Destino removido";
    c.cliques = cliquesDe(c.oferta_id);
  }

  // 4. Vendeu: comissoes que as lojas ja informaram, ligadas ao destino pela etiqueta do link
  const porEtiqueta = new Map(destinos.map((d) => [rastreioDoDestino(d.jid, d.nome).subid, d] as const));
  const busca = (f.busca || "").toLowerCase();
  const foto = db.prepare("SELECT imagem_url FROM ofertas WHERE LOWER(TRIM(titulo)) = LOWER(TRIM(?)) AND imagem_url != '' ORDER BY criado_em DESC LIMIT 1");
  const vendas: Array<Omit<VendaFunil, "imagem_url">> = vendasDesde(desde)
    .map((v) => ({ ...v, dono: v.subid ? porEtiqueta.get(v.subid) : undefined }))
    .filter((v) => (!f.canal || v.dono) && (!f.jid || v.dono?.jid === f.jid) && (!f.loja || v.loja === f.loja) && (!busca || v.produto.toLowerCase().includes(busca)))
    .map((v) => ({
      id: v.id,
      produto: v.produto || "Venda",
      loja: v.loja,
      valor: v.valor,
      comissao: v.comissao,
      em: v.comprado_em,
      destino: v.dono?.nome || "",
    }));

  const seguro = oQueEstaSeguro();
  return {
    destinos,
    seguro: seguro.tudo ? ("tudo" as const) : f.canal && seguro.canais.has(f.canal) ? ("canal" as const) : ("" as const),
    chegou,
    fila,
    saiu,
    vendeu: vendas.slice(0, LIMITE).map((v): VendaFunil => ({ ...v, imagem_url: (foto.get(v.produto) as { imagem_url: string } | undefined)?.imagem_url || "" })),
    total: {
      chegou: total(deChegou, ...pChegou),
      fila: total(deFila, ...pFila),
      saiu: (db.prepare(`SELECT COUNT(DISTINCT +e.oferta_id) AS n ${deSaiu}`).get(...pSaiu) as { n: number }).n,
      vendeu: vendas.length,
      comissao: vendas.reduce((t, v) => t + v.comissao, 0),
    },
  };
}

/** Situacao da oferta em cada destino. */
export function destinosDaOferta(ofertaId: string, destinos = destinosDoFunil(), corteFila = limiteDaFilaISO()): DestinoFunil[] {
  const db = getDbGrupos();
  const linhas = new Map(
    (
      db.prepare(
        `SELECT x.jid, x.status, x.motivo FROM grupo_esteira x LEFT JOIN ofertas o ON o.id = x.oferta_id
         WHERE x.oferta_id = ? AND (x.status != 'fila' OR (o.status != 'descartada' AND o.criado_em >= ?))`
      ).all(ofertaId, corteFila) as Array<{
        jid: string;
        status: StatusNaEsteira;
        motivo: string;
      }>
    ).map((l) => [l.jid, l])
  );
  return destinos.map((d) => {
    const l = linhas.get(d.jid);
    return { jid: d.jid, nome: d.nome, status: l?.status || "fora", motivo: l?.motivo || "" };
  });
}
