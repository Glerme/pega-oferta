import { chegouNaLoja, detectarLoja, linkComTagDoUsuario, linkDeLojaOficial, NOMES_LOJAS, tagNoLink, trilhaAte, type LojaDetectada } from "./afiliado";
import { getDb, type Marca, type Oferta } from "./db";
import { getDbV3, registrarPrecoHistorico } from "./db-v3";
import { acabou, lerPaginaAmazon, lida, semAcesso, type LeituraLoja } from "./leitura-loja";
import { chaveDoProduto, ESPERA_VOCE, prepararQuebra } from "./quebra-banco";
import { fetchSeguro } from "./rede-segura";
import { credenciaisAliExpress } from "./aliexpress-api";
import { credenciaisShopee, precoProdutoShopee } from "./shopee-api";
import { julgar, passaSozinha, resumirHistorico, type Motivo, type Rigor, type Veredito } from "./veredito";

export interface PassoDoLink {
  nome: string;
  tipo: "origem" | "atalho" | "loja" | "seu";
  /** Identificacao de afiliado que vinha nesse pedaco. */
  tag: string;
}

export interface LinhaQuebra {
  oferta_id: string;
  veredito: Veredito | "";
  passa: number | null;
  decisao: "" | "liberada" | "fora";
  motivos: string;
  caminho: string;
  preco_anunciado: number;
  preco_loja: number;
  problema_link: number;
  lida_em: string;
  proxima_em: string;
  tentativas: number;
  ia: string;
  criado_em: string;
}

export function getDbQuebra() {
  getDbV3();
  const db = getDb();
  prepararQuebra(db);
  return db;
}

const hostDe = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

// ---------- Regua ----------

export function lerRigor(): Rigor {
  const v = (getDbQuebra().prepare("SELECT valor FROM configuracoes WHERE chave = 'quebra_rigor'").get() as { valor: string } | undefined)?.valor;
  return v === "boas" || v === "normal" || v === "tudo" ? v : "desligado";
}

export const quebraLigada = () => lerRigor() !== "desligado";

/** Muda a regua e refaz na hora o que passa. O que voce decidiu na mao fica como esta. */
export function salvarRigor(rigor: Rigor) {
  const db = getDbQuebra();
  db.prepare("INSERT INTO configuracoes (chave, valor) VALUES ('quebra_rigor', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(rigor);
  if (rigor === "desligado") {
    db.prepare("UPDATE quebra SET passa = 1, proxima_em = '' WHERE decisao = ''").run();
    return;
  }
  for (const v of ["boa", "sem_conferir", "duvidosa", "lixo"] as Veredito[]) {
    db.prepare("UPDATE quebra SET passa = ? WHERE veredito = ? AND decisao = ''").run(Number(passaSozinha(v, rigor)), v);
  }
  tirarDaFilaAsSeguras();
}

/** Oferta segurada sai da fila dos grupos. Se for liberada depois, a triagem poe de volta. */
function tirarDaFilaAsSeguras(ofertaId?: string) {
  getDbQuebra()
    .prepare(
      `DELETE FROM grupo_esteira WHERE status = 'fila' AND manual = 0
         AND oferta_id IN (SELECT oferta_id FROM quebra WHERE passa = 0 ${ofertaId ? "AND oferta_id = ?" : ""})`
    )
    .run(...(ofertaId ? [ofertaId] : []));
}

// ---------- Ler a loja ----------

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const ritmo = globalThis as typeof globalThis & { __pegaAmazon?: { ultima: number; pausaAte: number; vez: Promise<unknown> } };
const amazon = (ritmo.__pegaAmazon ??= { ultima: 0, pausaAte: 0, vez: Promise.resolve() });
const ENTRE_PAGINAS_MS = 4_000;

/** Uma pagina por vez, sem pressa. Se a Amazon pedir verificacao, descansa 20 minutos. */
function lerAmazon(url: string): Promise<LeituraLoja> {
  const asin = url.match(/(?:\/dp\/|\/gp\/product\/|\/product\/)([A-Z0-9]{10})/i)?.[1];
  if (!asin) return Promise.resolve(semAcesso("O link não abre um produto só"));
  const vez = amazon.vez.then(async (): Promise<LeituraLoja> => {
    if (Date.now() < amazon.pausaAte) return semAcesso("A Amazon pediu para esperar");
    const espera = ENTRE_PAGINAS_MS - (Date.now() - amazon.ultima);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    amazon.ultima = Date.now();
    try {
      // Endereco limpo: a conferencia nao conta clique para afiliado nenhum
      const r = await fetchSeguro(`https://www.amazon.com.br/dp/${asin.toUpperCase()}`, {
        signal: AbortSignal.timeout(15_000),
        headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9", Accept: "text/html" },
      });
      if (r.status === 404) return acabou("A página não existe mais na Amazon");
      const leitura = r.ok ? lerPaginaAmazon(await r.text()) : semAcesso(`A Amazon respondeu ${r.status}`);
      if (r.status === 429 || r.status === 503 || /verificação/.test(leitura.motivo)) amazon.pausaAte = Date.now() + 20 * 60_000;
      return leitura;
    } catch {
      return semAcesso("A Amazon não respondeu");
    }
  });
  amazon.vez = vez.catch(() => {});
  return vez;
}

/** O que falta para conseguir ler essa loja. "" = da para ler. */
export function porQueNaoLe(loja: string): string {
  if (loja === "amazon") return "";
  if (loja === "mercadolivre") return "Mercado Livre não consulta preço pelo navegador";
  if (loja === "shopee") return credenciaisShopee() ? "" : "Ligue a API da Shopee para conferir";
  return `${NOMES_LOJAS[loja as LojaDetectada] || "Essa loja"} não mostra o preço para conferir`;
}

export async function lerNaLoja(url: string, precoAnunciado = 0): Promise<LeituraLoja> {
  const loja = detectarLoja(url);
  const falta = porQueNaoLe(loja);
  if (falta) return semAcesso(falta);
  if (loja === "amazon") return lerAmazon(url);
  const s = await precoProdutoShopee(url);
  if (!s) return semAcesso("A Shopee não respondeu");
  if (!s.existe) return semAcesso("Esse produto não está na API da Shopee");
  // Produto com variacoes: vale o anunciado se ele cabe na faixa da loja
  return lida(precoAnunciado >= s.menor && precoAnunciado <= s.maior ? precoAnunciado : s.menor);
}

// ---------- Julgar uma oferta ----------

function nomeDaOrigem(o: Pick<Oferta, "fonte_id" | "origem_label">): string {
  const fonte = o.fonte_id
    ? (getDbQuebra().prepare("SELECT nome FROM fontes WHERE id = ?").get(o.fonte_id) as { nome: string } | undefined)?.nome
    : "";
  if (o.fonte_id === "fnt_manual") return "Colada por você";
  return fonte || o.origem_label || "Sem origem";
}

/** Do link que chegou ate o seu, um pedaco por site. */
export function montarCaminho(o: Pick<Oferta, "url_original" | "url_afiliado">, origem: string): PassoDoLink[] {
  const passos: PassoDoLink[] = [{ nome: origem, tipo: "origem", tag: "" }];
  for (const url of trilhaAte(o.url_original)) {
    const nome = hostDe(url);
    const anterior = passos[passos.length - 1];
    const tag = tagNoLink(url);
    if (!nome) continue;
    if (anterior.nome === nome) anterior.tag ||= tag;
    else passos.push({ nome, tipo: "atalho", tag });
  }
  const minha = tagNoLink(o.url_afiliado);
  const loja = detectarLoja(o.url_original);
  const deles = tagNoLink(o.url_original);
  passos.push({ nome: NOMES_LOJAS[loja] || hostDe(o.url_original) || "Sem loja", tipo: "loja", tag: deles === minha ? "" : deles });
  if (linkDeLojaOficial(o.url_afiliado)) passos.push({ nome: "Seu link", tipo: "seu", tag: minha || hostDe(o.url_afiliado) });
  return passos;
}

function problemaDoLink(o: Oferta, marca: Marca | undefined): string {
  if (!linkDeLojaOficial(o.url_afiliado) || !chegouNaLoja(o.url_original)) return "O link não chega em nenhuma loja";
  const minha = linkComTagDoUsuario(o.url_afiliado, marca, {
    shopeeApiAtiva: Boolean(credenciaisShopee()),
    aliexpressApiAtiva: Boolean(credenciaisAliExpress()),
    urlOriginal: o.url_original,
  });
  return minha ? "" : `Sem a sua tag de afiliado: ${NOMES_LOJAS[detectarLoja(o.url_afiliado)] || "loja"}`;
}

export function historicoDoProduto(chave: string, ate = "9999") {
  return getDbQuebra()
    .prepare("SELECT preco, criado_em FROM historico_precos WHERE hash_dedup = ? AND criado_em < ? ORDER BY criado_em")
    .all(chave, ate) as Array<{ preco: number; criado_em: string }>;
}

const marcaDa = (o: Pick<Oferta, "marca_id">) => {
  const db = getDbQuebra();
  return (db.prepare("SELECT * FROM marcas WHERE id = ?").get(o.marca_id) || db.prepare("SELECT * FROM marcas ORDER BY criado_em LIMIT 1").get()) as Marca | undefined;
};

/** Sem gravar nada: o que a sala acha desta oferta, com o que a loja mostrou. */
export function avaliar(o: Oferta, loja: LeituraLoja) {
  const antes = new Date(Date.parse(o.criado_em || new Date().toISOString()) - 3600_000).toISOString();
  return julgar({
    preco: o.preco,
    preco_antigo: Number(o.preco_antigo) || 0,
    cupom: o.cupom,
    texto: o.texto_original || "",
    problema_link: problemaDoLink(o, marcaDa(o)),
    loja,
    historico: resumirHistorico(historicoDoProduto(chaveDoProduto(o), antes)),
  });
}

const RELER_MS = 15 * 60_000;
const TENTATIVAS = 3;

/** Passa a oferta pela sala: le a loja, julga e guarda. Desligada: nao consulta nem altera nada. */
export async function quebrar(ofertaId: string): Promise<LinhaQuebra | null> {
  if (!quebraLigada()) return null;
  const db = getDbQuebra();
  const pegar = () => db.prepare("SELECT * FROM ofertas WHERE id = ?").get(ofertaId) as Oferta | undefined;
  const primeira = pegar();
  if (!primeira) return null;
  const semLink = problemaDoLink(primeira, marcaDa(primeira));
  // Link que nao presta nem gasta visita na loja
  const leitura = semLink ? semAcesso("") : await lerNaLoja(primeira.url_original, primeira.preco);
  // A visita demora: a oferta pode ter mudado ou sido apagada nesse meio tempo
  const o = pegar();
  if (!o) return null;
  db.prepare("INSERT OR IGNORE INTO quebra (oferta_id, passa, preco_anunciado, criado_em) VALUES (?, 1, ?, ?)").run(o.id, o.preco, new Date().toISOString());
  const antes = db.prepare("SELECT * FROM quebra WHERE oferta_id = ?").get(o.id) as unknown as LinhaQuebra;
  const j = avaliar(o, leitura);
  const agora = new Date().toISOString();

  if (leitura.estado === "lida") {
    registrarPrecoHistorico(chaveDoProduto(o), leitura.preco);
    if (leitura.ficha) {
      db.prepare("INSERT INTO fichas (produto, dados, em) VALUES (?, ?, ?) ON CONFLICT(produto) DO UPDATE SET dados = excluded.dados, em = excluded.em").run(chaveDoProduto(o), JSON.stringify(leitura.ficha), agora);
    }
    // A que ja saiu fica com o preco que as pessoas viram
    if (o.status !== "enviada" && (j.preco !== o.preco || j.preco_antigo !== (Number(o.preco_antigo) || 0))) {
      db.prepare("UPDATE ofertas SET preco = ?, preco_antigo = ?, desconto_pct = ? WHERE id = ?").run(j.preco, j.preco_antigo || null, j.desconto || null, o.id);
    }
  }
  const leu = leitura.estado !== "sem_acesso";
  const tentativas = leu ? 0 : antes.tentativas + 1;
  // Ja tinha sido conferida e agora a loja nao abriu: vale o que se sabia
  if (!leu && !semLink && antes.lida_em) {
    db.prepare("UPDATE quebra SET proxima_em = '', tentativas = ? WHERE oferta_id = ?").run(tentativas, o.id);
    return antes;
  }
  // Loja que so estava ocupada merece outra chance; a que nunca deixa ler, nao
  const tentarDeNovo = !leu && !semLink && !porQueNaoLe(detectarLoja(o.url_original)) && tentativas < TENTATIVAS;
  const passa = antes.decisao === "liberada" ? 1 : antes.decisao === "fora" ? 0 : Number(passaSozinha(j.veredito, lerRigor()));
  const antigos = lerLista<PassoDoLink>(antes.caminho);
  const caminho = antigos.length ? antigos : montarCaminho(o, nomeDaOrigem(o));
  if (antigos.length) caminho[caminho.length - 1] = montarCaminho(o, "").at(-1)!;
  db.prepare(
    `UPDATE quebra SET produto = ?, veredito = ?, passa = ?, motivos = ?, caminho = ?, preco_loja = ?, problema_link = ?,
       lida_em = CASE WHEN ? THEN ? ELSE lida_em END, proxima_em = ?, tentativas = ?,
       ia = CASE WHEN motivos = ? THEN ia ELSE '' END WHERE oferta_id = ?`
  ).run(
    chaveDoProduto(o),
    j.veredito,
    passa,
    JSON.stringify(j.motivos.filter((m) => m.texto)),
    JSON.stringify(caminho),
    leitura.preco,
    Number(Boolean(semLink)),
    Number(leu),
    agora,
    tentarDeNovo ? new Date(Date.now() + RELER_MS).toISOString() : "",
    tentativas,
    JSON.stringify(j.motivos.filter((m) => m.texto)),
    o.id
  );
  if (!antes.veredito) {
    db.prepare(
      `INSERT INTO quebra_fontes (origem, dia, ${j.veredito}) VALUES (?, ?, 1)
       ON CONFLICT(origem, dia) DO UPDATE SET ${j.veredito} = ${j.veredito} + 1`
    ).run(nomeDaOrigem(o), agora.slice(0, 10));
  }
  if (!passa) tirarDaFilaAsSeguras(o.id);
  return db.prepare("SELECT * FROM quebra WHERE oferta_id = ?").get(o.id) as unknown as LinhaQuebra;
}

export function lerLista<T>(json: string): T[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// ---------- Rodada ----------

/** Oferta postada nas ultimas 24 horas e olhada de novo a cada 3: assim da para saber quando acabou. So com a sala vazia. */
function jaPostadas(): string[] {
  const agora = Date.now();
  return (
    getDbQuebra()
      .prepare(
        `SELECT q.oferta_id AS id, o.url_original FROM quebra q JOIN ofertas o ON o.id = q.oferta_id
         WHERE o.status = 'enviada' AND o.enviada_em >= ? AND q.veredito != 'lixo' AND q.lida_em != '' AND q.lida_em < ? AND q.tentativas < ?
         ORDER BY q.lida_em LIMIT 10`
      )
      .all(new Date(agora - 86_400_000).toISOString(), new Date(agora - 3 * 3600_000).toISOString(), TENTATIVAS) as Array<{ id: string; url_original: string }>
  )
    .filter((l) => !porQueNaoLe(detectarLoja(l.url_original)))
    .map((l) => l.id);
}

/** Quem espera na porta. Fonte que mais traz lixo fica por ultimo; no empate, a oferta mais nova primeiro. */
function esperando(limite: number): string[] {
  return (
    getDbQuebra()
      .prepare(
        `SELECT q.oferta_id AS id FROM quebra q JOIN ofertas o ON o.id = q.oferta_id
         LEFT JOIN fontes f ON f.id = o.fonte_id
         LEFT JOIN (SELECT origem, CAST(SUM(lixo) AS REAL) / SUM(boa + sem_conferir + duvidosa + lixo) AS ruim
                    FROM quebra_fontes GROUP BY origem HAVING SUM(boa + sem_conferir + duvidosa + lixo) >= 20) r
           ON r.origem = COALESCE(f.nome, o.origem_label)
         WHERE q.proxima_em != '' AND q.proxima_em <= ? AND o.status != 'descartada'
         ORDER BY q.veredito != '', ROUND(COALESCE(r.ruim, 0), 1), o.criado_em DESC LIMIT ?`
      )
      .all(new Date().toISOString(), limite) as Array<{ id: string }>
  ).map((l) => l.id);
}

/** Roda sozinho no servidor. Desligada: nao consulta nenhuma loja. */
export async function rodadaDaQuebra(): Promise<number> {
  if (!quebraLigada()) return 0;
  const db = getDbQuebra();
  let ids = esperando(40);
  if (!ids.length) ids = jaPostadas();
  if (!ids.length) return 0;
  const filas = new Map<string, string[]>();
  for (const id of ids) {
    const o = db.prepare("SELECT url_original FROM ofertas WHERE id = ?").get(id) as { url_original: string };
    const loja = detectarLoja(o.url_original);
    filas.set(loja, [...(filas.get(loja) || []), id]);
  }
  // Rodada curta: oferta nova nao espera a fila velha terminar
  const fim = Date.now() + 45_000;
  let feitas = 0;
  await Promise.all(
    [...filas.values()].map(async (fila) => {
      for (const id of fila) {
        if (Date.now() > fim) break;
        try {
          await quebrar(id);
        } catch (e) {
          // Falha nossa nao pode prender a oferta para sempre
          console.error("[quebra]", e);
          db.prepare("UPDATE quebra SET veredito = 'sem_conferir', passa = COALESCE(passa, ?), proxima_em = '' WHERE oferta_id = ?").run(Number(passaSozinha("sem_conferir", lerRigor())), id);
        }
        feitas++;
      }
    })
  );
  return feitas;
}

const VALE_POR_MS = 45 * 60_000;

/**
 * Segundos antes de sair sozinha, a oferta e conferida de novo se a ultima leitura ja esfriou.
 * Devolve o motivo para segurar, ou "" para seguir.
 */
export async function conferirAntesDeSair(ofertaId: string): Promise<string> {
  if (!quebraLigada()) return "";
  const db = getDbQuebra();
  const q = db.prepare("SELECT * FROM quebra WHERE oferta_id = ?").get(ofertaId) as unknown as LinhaQuebra | undefined;
  if (!q) return "";
  // Acabou de ser colada: espera a primeira conferencia, que poe o preco da loja
  if (!q.veredito) await quebrar(ofertaId);
  if (q.decisao === "liberada") return "";
  const o = db.prepare("SELECT url_original FROM ofertas WHERE id = ?").get(ofertaId) as { url_original: string } | undefined;
  if (!o || porQueNaoLe(detectarLoja(o.url_original))) return "";
  if (q.lida_em && Date.now() - Date.parse(q.lida_em) < VALE_POR_MS) return "";
  const nova = await quebrar(ofertaId);
  return nova && nova.passa === 0 ? lerLista<Motivo>(nova.motivos)[0]?.texto || "Segurada na Sala de quebra" : "";
}

// ---------- Repetidas ----------

/**
 * A mesma oferta veio de novo. Antes ela sumia; agora conta quem mais mandou, guarda o preco no historico do produto e,
 * se veio mais barata, volta para a sala conferir.
 */
export function anotarRepetida(ofertaId: string, r: { origem: string; preco: number; cupom?: string; mesmoProduto: boolean }) {
  const db = getDbQuebra();
  const o = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(ofertaId) as Oferta | undefined;
  if (!o || !r.origem) return;
  if (r.mesmoProduto && r.preco > 0) registrarPrecoHistorico(chaveDoProduto(o), r.preco);
  if (r.origem === nomeDaOrigem(o) && Math.abs(r.preco - o.preco) < 0.01) return;
  const mudou = db
    .prepare(
      `INSERT INTO quebra_repetidas (oferta_id, origem, preco, cupom, em) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(oferta_id, origem) DO UPDATE SET preco = excluded.preco, cupom = excluded.cupom, em = excluded.em
       WHERE excluded.preco != quebra_repetidas.preco OR excluded.cupom != quebra_repetidas.cupom`
    )
    .run(o.id, r.origem, r.preco || 0, r.cupom || "", new Date().toISOString()).changes;
  if (!mudou || !r.mesmoProduto || (o.status !== "nova" && o.status !== "aprovada")) return;
  if (r.cupom && !o.cupom) db.prepare("UPDATE ofertas SET cupom = ? WHERE id = ?").run(r.cupom, o.id);
  if (r.preco > 0 && r.preco < o.preco * 0.98) {
    db.prepare("UPDATE quebra SET proxima_em = ? WHERE oferta_id = ?").run(new Date().toISOString(), o.id);
  }
}

// ---------- O que voce decide ----------

export function decidir(ofertaId: string, decisao: "liberada" | "fora" | "") {
  const db = getDbQuebra();
  const q = db.prepare("SELECT veredito FROM quebra WHERE oferta_id = ?").get(ofertaId) as { veredito: Veredito | "" } | undefined;
  if (!q) return false;
  const passa = decisao === "liberada" ? 1 : decisao === "fora" ? 0 : q.veredito ? Number(passaSozinha(q.veredito, lerRigor())) : null;
  db.prepare("UPDATE quebra SET decisao = ?, passa = ? WHERE oferta_id = ?").run(decisao, passa, ofertaId);
  if (passa !== 1) tirarDaFilaAsSeguras(ofertaId);
  return true;
}

/** Libera de uma vez as que a loja nao deixou conferir. As duvidosas continuam uma a uma. */
export function liberarNaoConferidas(): number {
  return Number(
    getDbQuebra()
      .prepare(`UPDATE quebra SET decisao = 'liberada', passa = 1 WHERE veredito = 'sem_conferir' AND oferta_id IN (SELECT q.oferta_id FROM quebra q JOIN ofertas o ON o.id = q.oferta_id WHERE ${ESPERA_VOCE})`)
      .run().changes
  );
}

/** Usa o preco que a loja mostrou e libera. */
export function acertarPreco(ofertaId: string) {
  const db = getDbQuebra();
  const l = db.prepare("SELECT o.preco_antigo, q.preco_loja FROM quebra q JOIN ofertas o ON o.id = q.oferta_id WHERE q.oferta_id = ?").get(ofertaId) as
    | { preco_antigo: number | null; preco_loja: number }
    | undefined;
  if (!l || !(l.preco_loja > 0)) return false;
  const antigo = (l.preco_antigo || 0) > l.preco_loja ? l.preco_antigo! : 0;
  db.prepare("UPDATE ofertas SET preco = ?, preco_antigo = ?, desconto_pct = ? WHERE id = ?").run(
    l.preco_loja,
    antigo || null,
    antigo ? Math.round((1 - l.preco_loja / antigo) * 100) : null,
    ofertaId
  );
  const motivos: Motivo[] = [{ tom: "bom", texto: "Preço acertado por você com o da loja" }];
  db.prepare("UPDATE quebra SET veredito = 'boa', motivos = ? WHERE oferta_id = ?").run(JSON.stringify(motivos), ofertaId);
  return decidir(ofertaId, "liberada");
}
