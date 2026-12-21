import { randomUUID } from "node:crypto";
import { gerarId, type Fonte, type Marca } from "./db";
import { getConfigAutomacao } from "./db-v4";
import { getDbGrupos, listarGrupos, triarTodos } from "./grupos";
import { salvarItensBuscados, type FiltrosBusca, type ItemBuscado, type ResultadoColeta } from "./coletor";
import { buscarProdutosAliExpress, credenciaisAliExpress, type ProdutoAliExpress } from "./aliexpress-api";
import { buscarProdutosShopee, credenciaisShopee, type ProdutoShopee } from "./shopee-api";

import { buscarProdutosMercadoLivre, type ProdutoMercadoLivre } from "./busca-mercadolivre";
import { buscarProdutosAmazon, credenciaisAmazon, type ProdutoAmazon } from "./busca-amazon";
import { credenciaisMercadoLivre } from "./mercadolivre-api";
import { lerTagMercadoLivre } from "./afiliado";
import { LIMITES_BUSCA, LOJAS_BUSCA, LOJAS_PADRAO, NOMES_LOJAS, lerTermosBusca, type LojaBusca } from "./termos-busca";

export { LIMITES_BUSCA, LOJAS_BUSCA, lerTermosBusca, type LojaBusca };

/**
 * Busca por termos: o grupo diz o que procurar (ex.: "pokemon pelucia") e o sistema pergunta
 * direto nas APIs de afiliados do AliExpress e da Shopee. As ofertas entram na fila normal
 * (dedup, filtros do grupo, ritmo do grupo). Roda num relogio proprio, um termo por vez,
 * de 2 em 2 horas (+ ate 1 h de folga) para nao gastar a cota das APIs.
 */

type ErrosLojas = Partial<Record<LojaBusca, string>>;

/** Ajustes de um termo. null = herda o valor do grupo; 0 em um filtro = desliga o filtro neste termo. */
export interface FiltrosTermo {
  lojas: LojaBusca[] | null;
  desconto_min: number | null;
  preco_min: number | null;
  preco_max: number | null;
  vendas_min: number | null;
  avaliacao_min: number | null;
  preco_alvo: number | null;
}

export interface BuscaTermos extends FiltrosBusca {
  jid: string;
  fonte_id: string;
  termos: string[];
  lojas: LojaBusca[];
  /** Preco-alvo (inclusivo) do grupo; null = sem alvo. */
  preco_alvo: number | null;
  /** So termos com ajuste proprio aparecem aqui. */
  filtros_termos: Record<string, FiltrosTermo>;
  intervalo_horas: number;
  paginas: number;
  por_pagina: number;
  ativa: boolean;
}

export interface EstadoTermo {
  termo: string;
  ultima_busca: string;
  proxima_busca: string;
  novas: number;
  erro: string;
  erros_lojas: ErrosLojas;
  lojas_ok?: LojaBusca[];
}

const ERRO_FONTE = "Fonte ou marca da busca não encontrada.";
const PREFIXO_ERROS_LOJAS = "lojas:";

function resumirErrosLojas(erros: ErrosLojas): string {
  return LOJAS_BUSCA.filter((loja) => erros[loja]).map((loja) => `${NOMES_LOJAS[loja]}: ${erros[loja]}`).join(" | ");
}

const PADRAO: Omit<BuscaTermos, "jid" | "fonte_id"> = {
  termos: [],
  lojas: [...LOJAS_PADRAO],
  preco_alvo: null,
  filtros_termos: {},
  desconto_min: 0,
  preco_min: 0,
  preco_max: 0,
  vendas_min: 0,
  avaliacao_min: 0,
  intervalo_horas: 2,
  paginas: 1,
  por_pagina: 20,
  ativa: true,
};

let pronto = false;

function db() {
  const d = getDbGrupos();
  if (pronto) return d;
  d.exec(`
    CREATE TABLE IF NOT EXISTS buscas_termos (
      jid TEXT PRIMARY KEY,
      fonte_id TEXT NOT NULL,
      termos TEXT NOT NULL DEFAULT '',
      lojas TEXT NOT NULL DEFAULT 'aliexpress,shopee',
      desconto_min INTEGER NOT NULL DEFAULT 0,
      preco_min REAL NOT NULL DEFAULT 0,
      preco_max REAL NOT NULL DEFAULT 0,
      vendas_min INTEGER NOT NULL DEFAULT 0,
      avaliacao_min REAL NOT NULL DEFAULT 0,
      intervalo_horas REAL NOT NULL DEFAULT 2,
      paginas INTEGER NOT NULL DEFAULT 1,
      por_pagina INTEGER NOT NULL DEFAULT 20,
      ativa INTEGER NOT NULL DEFAULT 1,
      atualizado_em TEXT NOT NULL,
      preco_alvo REAL
    );
    CREATE TABLE IF NOT EXISTS buscas_termos_filtros (
      jid TEXT NOT NULL,
      termo TEXT NOT NULL,
      lojas TEXT,
      desconto_min REAL,
      preco_min REAL,
      preco_max REAL,
      vendas_min REAL,
      avaliacao_min REAL,
      preco_alvo REAL,
      PRIMARY KEY (jid, termo)
    );
    CREATE TABLE IF NOT EXISTS buscas_termos_estado (
      jid TEXT NOT NULL,
      termo TEXT NOT NULL,
      ultima_busca TEXT NOT NULL DEFAULT '',
      proxima_busca TEXT NOT NULL DEFAULT '',
      novas INTEGER NOT NULL DEFAULT 0,
      erro TEXT NOT NULL DEFAULT '',
      lojas_ok TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (jid, termo)
    );
    CREATE TABLE IF NOT EXISTS buscas_termos_execucao (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      token TEXT NOT NULL,
      expira INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS buscas_termos_cota (
      loja TEXT PRIMARY KEY,
      ate INTEGER NOT NULL
    );
  `);
  // Instalações anteriores ao estado por loja não registravam sucessos.
  d.exec("BEGIN IMMEDIATE");
  try {
    const colunas = d.prepare("PRAGMA table_info(buscas_termos_estado)").all();
    if (!colunas.some(({ name }) => name === "lojas_ok")) {
      d.exec("ALTER TABLE buscas_termos_estado ADD COLUMN lojas_ok TEXT NOT NULL DEFAULT ''");
    }
    // Buscas salvas antes do preco-alvo seguem como estao: a coluna nova nasce vazia (sem alvo).
    if (!d.prepare("PRAGMA table_info(buscas_termos)").all().some(({ name }) => name === "preco_alvo")) {
      d.exec("ALTER TABLE buscas_termos ADD COLUMN preco_alvo REAL");
    }
    d.exec("COMMIT");
  } catch (erro) {
    d.exec("ROLLBACK");
    throw erro;
  }
  pronto = true;
  return d;
}

interface LinhaBusca {
  jid: string;
  fonte_id: string;
  termos: string;
  lojas: string;
  desconto_min: number;
  preco_min: number;
  preco_max: number;
  vendas_min: number;
  avaliacao_min: number;
  intervalo_horas: number;
  paginas: number;
  por_pagina: number;
  ativa: number;
  preco_alvo: number | null;
}

interface LinhaFiltrosTermo {
  termo: string;
  lojas: string | null;
  desconto_min: number | null;
  preco_min: number | null;
  preco_max: number | null;
  vendas_min: number | null;
  avaliacao_min: number | null;
  preco_alvo: number | null;
}

const lojasDe = (texto: string) => texto.split(",").filter((x): x is LojaBusca => (LOJAS_BUSCA as string[]).includes(x));

function paraBusca(l: LinhaBusca): BuscaTermos {
  return {
    jid: l.jid,
    fonte_id: l.fonte_id,
    termos: l.termos.split("\n").filter(Boolean),
    lojas: lojasDe(l.lojas),
    preco_alvo: Number(l.preco_alvo) > 0 ? Number(l.preco_alvo) : null,
    filtros_termos: {},
    desconto_min: Number(l.desconto_min) || 0,
    preco_min: Number(l.preco_min) || 0,
    preco_max: Number(l.preco_max) || 0,
    vendas_min: Number(l.vendas_min) || 0,
    avaliacao_min: Number(l.avaliacao_min) || 0,
    intervalo_horas: Number(l.intervalo_horas) || PADRAO.intervalo_horas,
    paginas: Math.round(faixa(l.paginas, PADRAO.paginas, 1, LIMITES_BUSCA.paginas)),
    por_pagina: Math.round(faixa(l.por_pagina, PADRAO.por_pagina, 1, LIMITES_BUSCA.porPagina)),
    ativa: Boolean(l.ativa),
  };
}

export function lerBuscaDoGrupo(jid: string): (BuscaTermos & { estado: EstadoTermo[] }) | null {
  const d = db();
  const l = d.prepare("SELECT * FROM buscas_termos WHERE jid = ?").get(jid) as LinhaBusca | undefined;
  if (!l) return null;
  const linhas = d
    .prepare("SELECT termo, ultima_busca, proxima_busca, novas, erro, lojas_ok FROM buscas_termos_estado WHERE jid = ?")
    .all(jid) as unknown as Array<Omit<EstadoTermo, "erros_lojas" | "lojas_ok"> & { lojas_ok: string }>;
  const estado = linhas.map(({ erro, lojas_ok, ...dados }): EstadoTermo => {
    const linha = { ...dados, lojas_ok: LOJAS_BUSCA.filter((loja) => lojas_ok.split(",").includes(loja)) };
    if (!erro || erro === ERRO_FONTE) return { ...linha, erro, erros_lojas: {} };
    if (erro.startsWith(PREFIXO_ERROS_LOJAS)) {
      try {
        const erros_lojas = (JSON.parse(erro.slice(PREFIXO_ERROS_LOJAS.length)) as ErrosLojas | null) ?? {};
        return { ...linha, erro: resumirErrosLojas(erros_lojas), erros_lojas };
      } catch {
        return { ...linha, erro: "A última busca falhou.", erros_lojas: {} };
      }
    }
    // As versões anteriores persistiam texto bruto da API, às vezes com o nome da loja.
    const erros_lojas: ErrosLojas = {};
    for (const loja of LOJAS_BUSCA) {
      if (erro.split(" | ").some((v) => v.startsWith(NOMES_LOJAS[loja]))) {
        erros_lojas[loja] = "A última consulta ao catálogo falhou.";
      }
    }
    return { ...linha, erro: resumirErrosLojas(erros_lojas) || "A última busca falhou.", erros_lojas };
  });
  const filtros_termos: Record<string, FiltrosTermo> = {};
  for (const f of d.prepare("SELECT * FROM buscas_termos_filtros WHERE jid = ?").all(jid) as unknown as LinhaFiltrosTermo[]) {
    const lojas = f.lojas ? lojasDe(f.lojas) : [];
    filtros_termos[f.termo] = {
      lojas: lojas.length ? lojas : null,
      desconto_min: f.desconto_min, preco_min: f.preco_min, preco_max: f.preco_max,
      vendas_min: f.vendas_min, avaliacao_min: f.avaliacao_min, preco_alvo: f.preco_alvo,
    };
  }
  return { ...paraBusca(l), filtros_termos, estado };
}

/** Valores do grupo com o ajuste do termo por cima; null no termo herda, 0 desliga o filtro. */
export function filtrosEfetivos(b: BuscaTermos, termo: string): FiltrosBusca & { lojas: LojaBusca[]; preco_alvo: number | null } {
  const t = b.filtros_termos[termo];
  const alvo = t?.preco_alvo ?? b.preco_alvo;
  return {
    lojas: t?.lojas ?? b.lojas,
    desconto_min: t?.desconto_min ?? b.desconto_min,
    preco_min: t?.preco_min ?? b.preco_min,
    preco_max: t?.preco_max ?? b.preco_max,
    vendas_min: t?.vendas_min ?? b.vendas_min,
    avaliacao_min: t?.avaliacao_min ?? b.avaliacao_min,
    preco_alvo: alvo && alvo > 0 ? alvo : null,
  };
}

export class ErroBusca extends Error {}

export function padraoBusca(jid: string): BuscaTermos {
  return { ...PADRAO, jid, fonte_id: "" };
}

const alvoValido = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000) : null;
};

/** null = herda do grupo. Valores fora da faixa sao ajustados, como nos filtros do grupo. */
function normalizarFiltrosTermo(f: Partial<FiltrosTermo>): FiltrosTermo | null {
  const opc = (v: unknown, max: number, inteiro = false) => {
    if (v === undefined || v === null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? (inteiro ? Math.round(faixa(n, 0, 0, max)) : faixa(n, 0, 0, max)) : null;
  };
  const lojas = f.lojas ? LOJAS_BUSCA.filter((l) => f.lojas!.includes(l)) : [];
  const nf: FiltrosTermo = {
    lojas: lojas.length ? lojas : null,
    desconto_min: opc(f.desconto_min, 99, true),
    preco_min: opc(f.preco_min, 1_000_000),
    preco_max: opc(f.preco_max, 1_000_000),
    vendas_min: opc(f.vendas_min, 10_000_000, true),
    avaliacao_min: opc(f.avaliacao_min, 5),
    // 0 no termo = sem alvo neste termo mesmo que o grupo tenha um
    preco_alvo: opc(f.preco_alvo, 1_000_000),
  };
  return Object.values(nf).every((v) => v === null) ? null : nf;
}

const faixa = (v: unknown, padrao: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

/** Cria ou atualiza a busca do grupo (e a fonte dela, para as ofertas saberem de onde vieram). */
export function salvarBuscaDoGrupo(
  jid: string,
  parcial: Partial<Omit<BuscaTermos, "jid" | "fonte_id" | "filtros_termos">> & {
    /** Ajuste novo por termo: troca o ajuste inteiro daquele termo; null apaga. Termo ausente fica como esta. */
    filtros_termos?: Record<string, Partial<FiltrosTermo> | null>;
  }
): BuscaTermos | null {
  const d = db();
  const grupo = listarGrupos().find((g) => g.jid === jid);
  if (!grupo) return null;
  const atual = lerBuscaDoGrupo(jid) ?? padraoBusca(jid);
  const nova: BuscaTermos = {
    ...atual,
    termos: parcial.termos !== undefined ? lerTermosBusca(parcial.termos.join("\n")) : atual.termos,
    lojas: parcial.lojas !== undefined ? parcial.lojas.filter((x) => LOJAS_BUSCA.includes(x)) : atual.lojas,
    desconto_min: Math.round(faixa(parcial.desconto_min ?? atual.desconto_min, atual.desconto_min, 0, 99)),
    preco_min: faixa(parcial.preco_min ?? atual.preco_min, atual.preco_min, 0, 1_000_000),
    preco_max: faixa(parcial.preco_max ?? atual.preco_max, atual.preco_max, 0, 1_000_000),
    vendas_min: Math.round(faixa(parcial.vendas_min ?? atual.vendas_min, atual.vendas_min, 0, 10_000_000)),
    avaliacao_min: faixa(parcial.avaliacao_min ?? atual.avaliacao_min, atual.avaliacao_min, 0, 5),
    intervalo_horas: faixa(
      parcial.intervalo_horas ?? atual.intervalo_horas,
      atual.intervalo_horas,
      LIMITES_BUSCA.intervaloMinHoras,
      LIMITES_BUSCA.intervaloMaxHoras
    ),
    paginas: Math.round(faixa(parcial.paginas ?? atual.paginas, atual.paginas, 1, LIMITES_BUSCA.paginas)),
    por_pagina: Math.round(faixa(parcial.por_pagina ?? atual.por_pagina, atual.por_pagina, 1, LIMITES_BUSCA.porPagina)),
    ativa: parcial.ativa ?? atual.ativa,
    preco_alvo: parcial.preco_alvo === undefined ? atual.preco_alvo : alvoValido(parcial.preco_alvo),
    filtros_termos: {},
  };
  // Ajuste por termo: so quem esta na lista fica; o que veio no corpo troca o ajuste daquele termo.
  const ficam0 = new Set(nova.termos);
  for (const [termo, f] of Object.entries(atual.filtros_termos)) if (ficam0.has(termo)) nova.filtros_termos[termo] = f;
  for (const [chave, bruto] of Object.entries(parcial.filtros_termos ?? {})) {
    const termo = lerTermosBusca(chave)[0];
    if (!termo || !ficam0.has(termo)) continue;
    const f = bruto && normalizarFiltrosTermo(bruto);
    if (f) nova.filtros_termos[termo] = f;
    else delete nova.filtros_termos[termo];
  }
  // Sem termos nao ha o que conferir abaixo, mas o grupo sozinho nao pode ficar impossivel
  if (!nova.termos.length && nova.preco_min > 0 && nova.preco_max > 0 && nova.preco_min > nova.preco_max) throw new ErroBusca("Preço mínimo maior que o máximo.");
  for (const termo of nova.termos) {
    const e = filtrosEfetivos(nova, termo);
    if (e.preco_min > 0 && e.preco_max > 0 && e.preco_min > e.preco_max) {
      throw new ErroBusca(`Preço mínimo maior que o máximo${nova.filtros_termos[termo] ? ` em "${termo}"` : ""}.`);
    }
  }
  const agora = new Date().toISOString();
  const nomeFonte = `Busca por termos · ${grupo.nome || jid}`.slice(0, 120);
  // O nicho do grupo vai na fonte: as ofertas buscadas passam no filtro de nicho do proprio grupo
  const nicho = grupo.nichos[0] || "";

  d.exec("BEGIN IMMEDIATE");
  try {
    const fonteExiste = nova.fonte_id && d.prepare("SELECT 1 FROM fontes WHERE id = ?").get(nova.fonte_id);
    if (fonteExiste) {
      d.prepare("UPDATE fontes SET nome = ?, ativa = ?, nicho = ? WHERE id = ?").run(nomeFonte, Number(nova.ativa), nicho, nova.fonte_id);
    } else {
      const marca = d.prepare("SELECT id FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as { id: string } | undefined;
      nova.fonte_id = gerarId("fnt");
      d.prepare(
        `INSERT INTO fontes (id, nome, tipo, url, loja_padrao, marca_id, ativa, intervalo_min, ultima_coleta, total_coletadas, criado_em, nicho)
         VALUES (?, ?, 'busca', '', 'outra', ?, ?, ?, NULL, 0, ?, ?)`
      ).run(nova.fonte_id, nomeFonte, marca?.id || "mrc_principal", Number(nova.ativa), Math.round(nova.intervalo_horas * 60), agora, nicho);
    }
    d.prepare(
      `INSERT INTO buscas_termos (jid, fonte_id, termos, lojas, desconto_min, preco_min, preco_max, vendas_min, avaliacao_min,
         intervalo_horas, paginas, por_pagina, ativa, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(jid) DO UPDATE SET fonte_id = excluded.fonte_id, termos = excluded.termos, lojas = excluded.lojas,
         desconto_min = excluded.desconto_min, preco_min = excluded.preco_min, preco_max = excluded.preco_max,
         vendas_min = excluded.vendas_min, avaliacao_min = excluded.avaliacao_min, intervalo_horas = excluded.intervalo_horas,
         paginas = excluded.paginas, por_pagina = excluded.por_pagina, ativa = excluded.ativa, atualizado_em = excluded.atualizado_em`
    ).run(
      jid,
      nova.fonte_id,
      nova.termos.join("\n"),
      nova.lojas.join(","),
      nova.desconto_min,
      nova.preco_min,
      nova.preco_max,
      nova.vendas_min,
      nova.avaliacao_min,
      nova.intervalo_horas,
      nova.paginas,
      nova.por_pagina,
      Number(nova.ativa),
      agora
    );
    d.prepare("UPDATE buscas_termos SET preco_alvo = ? WHERE jid = ?").run(nova.preco_alvo, jid);
    // Termo que saiu da lista nao guarda estado nem ajuste
    const ficam = new Set(nova.termos);
    for (const e of d.prepare("SELECT termo FROM buscas_termos_estado WHERE jid = ?").all(jid) as Array<{ termo: string }>) {
      if (!ficam.has(e.termo)) d.prepare("DELETE FROM buscas_termos_estado WHERE jid = ? AND termo = ?").run(jid, e.termo);
    }
    d.prepare("DELETE FROM buscas_termos_filtros WHERE jid = ?").run(jid);
    const insFiltro = d.prepare(
      "INSERT INTO buscas_termos_filtros (jid, termo, lojas, desconto_min, preco_min, preco_max, vendas_min, avaliacao_min, preco_alvo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    for (const [termo, f] of Object.entries(nova.filtros_termos)) {
      insFiltro.run(jid, termo, f.lojas ? f.lojas.join(",") : null, f.desconto_min, f.preco_min, f.preco_max, f.vendas_min, f.avaliacao_min, f.preco_alvo);
    }
    d.exec("COMMIT");
  } catch (erro) {
    d.exec("ROLLBACK");
    throw erro;
  }
  return nova;
}

// ---------- Respostas das APIs -> item comum ----------

const numero = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export function itemDoAliExpress(p: ProdutoAliExpress): ItemBuscado | null {
  if (!p.product_id) return null;
  const preco = numero(p.target_sale_price);
  const original = numero(p.target_original_price);
  const desconto = numero(p.discount) || (original > preco && preco > 0 ? Math.round(((original - preco) / original) * 100) : 0);
  const taxa = p.evaluate_rate ? numero(p.evaluate_rate) : null;
  return {
    loja: "aliexpress",
    id: String(p.product_id),
    titulo: p.product_title || "",
    preco,
    precoAntigo: original > preco ? original : null,
    desconto: desconto || null,
    imagem: p.product_main_image_url || "",
    urlProduto: p.product_detail_url || `https://pt.aliexpress.com/item/${p.product_id}.html`,
    urlAfiliado: p.promotion_link || "",
    vendas: p.lastest_volume !== undefined ? numero(p.lastest_volume) : null,
    // evaluate_rate vem em % de avaliacoes positivas: 100% = 5 estrelas
    avaliacao: taxa !== null ? Math.round((taxa / 20) * 10) / 10 : null,
  };
}

export function itemDaShopee(p: ProdutoShopee): ItemBuscado | null {
  if (!p.itemId || !p.productLink) return null;
  const preco = numero(p.priceMin);
  const desconto = Math.round(Number(p.priceDiscountRate) || 0);
  // A API so manda o preco atual e o % de desconto: o "de" sai da conta
  const antigo = desconto > 0 && desconto < 100 && preco > 0 ? Math.round((preco / (1 - desconto / 100)) * 100) / 100 : null;
  return {
    loja: "shopee",
    id: String(p.itemId),
    titulo: p.productName || "",
    preco,
    precoAntigo: antigo,
    desconto: desconto || null,
    imagem: p.imageUrl || "",
    urlProduto: p.productLink,
    urlAfiliado: "",
    vendas: p.sales !== undefined && p.sales !== null ? Number(p.sales) || 0 : null,
    avaliacao: p.ratingStar !== undefined && p.ratingStar !== null && p.ratingStar !== "" ? numero(p.ratingStar) : null,
  };
}

export function itemDoMercadoLivre(p: ProdutoMercadoLivre): ItemBuscado | null {
  const id = String(p.id || "").toUpperCase();
  if (!/^MLB\d{6,}$/.test(id) || !p.permalink) return null;
  const preco = numero(p.price);
  const original = numero(p.original_price);
  return {
    loja: "mercadolivre",
    id,
    titulo: p.title || "",
    preco,
    precoAntigo: original > preco && preco > 0 ? original : null,
    desconto: original > preco && preco > 0 ? Math.round(((original - preco) / original) * 100) : null,
    imagem: (p.thumbnail || "").replace(/^http:/i, "https:"),
    urlProduto: p.permalink,
    // O link de afiliado sai da tag da marca no fluxo de sempre; a API de busca nao entrega um
    urlAfiliado: "",
    vendas: p.sold_quantity !== undefined ? numero(p.sold_quantity) : null,
    avaliacao: null,
  };
}

export function itemDaAmazon(p: ProdutoAmazon): ItemBuscado | null {
  const asin = String(p.asin || "").toUpperCase();
  const preco = numero(p.offersV2?.listings?.[0]?.price?.money?.amount);
  if (!/^[A-Z0-9]{10}$/.test(asin) || !p.detailPageURL) return null;
  const base = numero(p.offersV2?.listings?.[0]?.price?.savingBasis?.money?.amount);
  const desconto = Math.round(numero(p.offersV2?.listings?.[0]?.price?.savings?.percentage));
  return {
    loja: "amazon",
    id: asin,
    titulo: p.itemInfo?.title?.displayValue || "",
    preco,
    precoAntigo: base > preco && preco > 0 ? base : null,
    desconto: desconto || null,
    imagem: p.images?.primary?.large?.url || p.images?.primary?.medium?.url || "",
    urlProduto: `https://www.amazon.com.br/dp/${asin}`,
    // detailPageURL ja leva a tag de afiliado da Creators API
    urlAfiliado: p.detailPageURL,
    vendas: null,
    avaliacao: null,
  };
}

/** Le as paginas do termo numa loja, ate o limite de paginas da busca. */
async function buscarNaLoja(loja: LojaBusca, termo: string, b: BuscaTermos): Promise<{ itens: ItemBuscado[]; erro?: string; cotaAte?: number }> {
  const itens: ItemBuscado[] = [];
  for (let pagina = 1; pagina <= b.paginas; pagina++) {
    if (loja === "mercadolivre") {
      const r = await buscarProdutosMercadoLivre(termo, { pagina, porPagina: b.por_pagina });
      if (!r.ok) return { itens, erro: r.erro, cotaAte: r.cotaAte };
      itens.push(...r.produtos.map(itemDoMercadoLivre).filter((i): i is ItemBuscado => Boolean(i)));
      if (!r.temMais) break;
    } else if (loja === "amazon") {
      const r = await buscarProdutosAmazon(termo, { pagina });
      if (!r.ok) return { itens, erro: r.erro, cotaAte: r.cotaAte };
      itens.push(...r.produtos.map(itemDaAmazon).filter((i): i is ItemBuscado => Boolean(i)));
      if (!r.temMais) break;
    } else if (loja === "aliexpress") {
      const r = await buscarProdutosAliExpress(termo, { pagina, porPagina: b.por_pagina });
      if (!r.ok) return { itens, erro: r.erro, cotaAte: r.cotaAte };
      itens.push(...r.produtos.map(itemDoAliExpress).filter((i): i is ItemBuscado => Boolean(i)));
      if (r.produtos.length < b.por_pagina) break;
    } else {
      const r = await buscarProdutosShopee(termo, { pagina, porPagina: b.por_pagina });
      if (!r.ok) return { itens, erro: r.erro, cotaAte: r.cotaAte };
      itens.push(...r.produtos.map(itemDaShopee).filter((i): i is ItemBuscado => Boolean(i)));
      if (!r.temMais) break;
    }
  }
  return { itens };
}

/** Busca UM termo do grupo em todas as lojas marcadas e grava as ofertas. */
export async function buscarTermo(jid: string, termo: string): Promise<ResultadoColeta | null> {
  const d = db();
  const b = lerBuscaDoGrupo(jid);
  if (!b?.ativa || !b.termos.includes(termo)) return null;
  const ef = filtrosEfetivos(b, termo);
  const lojas = disponibilidadeLojas(ef.lojas).liberadas;
  if (!lojas.length) return null;
  const fonte = d.prepare("SELECT * FROM fontes WHERE id = ?").get(b.fonte_id) as unknown as Fonte | undefined;
  const marca = fonte && (d.prepare("SELECT * FROM marcas WHERE id = ?").get(fonte.marca_id) as unknown as Marca | undefined);
  const res: ResultadoColeta = { fonte_id: b.fonte_id, fonte_nome: fonte?.nome || "", lidas: 0, novas: 0, duplicadas: 0, filtradas: 0 };
  const erros: ErrosLojas = {};
  const lojasOk: LojaBusca[] = [];
  if (!fonte || !marca) {
    res.erro = ERRO_FONTE;
  } else {
    // Mercado Livre e Amazon sem credencial nao fingem busca: o erro aparece junto com as lojas que responderam
    for (const loja of ef.lojas) {
      const motivo = LOJAS_NOVAS.includes(loja) && motivoLojaIndisponivel(loja);
      if (motivo) erros[loja] = motivo;
    }
    for (const loja of lojas) {
      const { itens, erro, cotaAte } = await buscarNaLoja(loja, termo, b);
      if (cotaAte) {
        d.prepare(`INSERT INTO buscas_termos_cota VALUES (?, ?)
          ON CONFLICT(loja) DO UPDATE SET ate = MAX(ate, excluded.ate)`).run(loja, cotaAte);
      }
      if (!erro) lojasOk.push(loja);
      if (erro) {
        erros[loja] = erro;
        if (!itens.length) continue;
      }
      const r = await salvarItensBuscados(fonte, marca, termo, itens, { ...ef, jid });
      res.lidas += r.lidas;
      res.novas += r.novas;
      res.duplicadas += r.duplicadas;
      res.filtradas += r.filtradas;
    }
  }
  const resumo = resumirErrosLojas(erros);
  if (resumo) res.erro = resumo;

  // Um termo removido durante a coleta não deve reaparecer no histórico.
  if (!lerBuscaDoGrupo(jid)?.termos.includes(termo)) return res;
  const agora = Date.now();
  // 2 h (padrao) + ate 1 h de folga: os termos nao batem na API todos juntos
  const proxima = new Date(agora + b.intervalo_horas * 3_600_000 + Math.random() * 3_600_000).toISOString();
  d.prepare(
    `INSERT INTO buscas_termos_estado (jid, termo, ultima_busca, proxima_busca, novas, erro, lojas_ok) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(jid, termo) DO UPDATE SET ultima_busca = excluded.ultima_busca, proxima_busca = excluded.proxima_busca,
       novas = excluded.novas, erro = excluded.erro, lojas_ok = excluded.lojas_ok`
  ).run(jid, termo, new Date(agora).toISOString(), proxima, res.novas,
    resumo ? PREFIXO_ERROS_LOJAS + JSON.stringify(erros) : res.erro || "", lojasOk.join(","));
  return res;
}

/** Proximo termo vencido entre todas as buscas ligadas (o que espera ha mais tempo primeiro). */
export function proximoTermoVencido(agora = Date.now(), somenteJid?: string, termos?: ReadonlySet<string>): { jid: string; termo: string } | null {
  const d = db();
  const buscas = (
    d.prepare("SELECT b.* FROM buscas_termos b JOIN grupos_auto g ON g.jid = b.jid WHERE b.ativa = 1 AND g.ativo = 1").all() as unknown as LinhaBusca[]
  ).map(paraBusca);
  const proxima = d.prepare("SELECT proxima_busca FROM buscas_termos_estado WHERE jid = ? AND termo = ?");
  let melhor: { jid: string; termo: string; quando: number } | null = null;
  for (const b of buscas) {
    if (somenteJid && b.jid !== somenteJid) continue;
    for (const termo of b.termos) {
      if (termos && !termos.has(termo)) continue;
      if (!disponibilidadeLojas(filtrosEfetivos(b, termo).lojas, agora).liberadas.length) continue;
      const e = proxima.get(b.jid, termo) as { proxima_busca: string } | undefined;
      const quando = e?.proxima_busca ? Date.parse(e.proxima_busca) : 0;
      if (quando <= agora && (!melhor || quando < melhor.quando)) melhor = { jid: b.jid, termo, quando };
    }
  }
  return melhor && { jid: melhor.jid, termo: melhor.termo };
}

const LOJAS_NOVAS: LojaBusca[] = ["mercadolivre", "amazon"];

/** Por que a loja nao pode buscar agora ("" = pode). Nao fala com a rede nem usa credenciais. */
export function motivoLojaIndisponivel(loja: LojaBusca): string {
  if (loja === "aliexpress") return credenciaisAliExpress() ? "" : "Configure a App Key e o Secret do AliExpress em Afiliados.";
  if (loja === "shopee") return credenciaisShopee() ? "" : "Configure o AppID e o Secret da Shopee em Afiliados.";
  if (loja === "mercadolivre") {
    if (!credenciaisMercadoLivre()) return "Sem credenciais da API do Mercado Livre.";
    const marca = db().prepare("SELECT mercadolivre_tag FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as { mercadolivre_tag?: string } | undefined;
    return lerTagMercadoLivre(marca?.mercadolivre_tag).completa ? "" : "Configure a tag de afiliado do Mercado Livre em Afiliados.";
  }
  return credenciaisAmazon() ? "" : "Sem credenciais da Creators API da Amazon.";
}

export function credenciaisBusca(): Record<LojaBusca, boolean> {
  return Object.fromEntries(LOJAS_BUSCA.map((loja) => [loja, !motivoLojaIndisponivel(loja)])) as Record<LojaBusca, boolean>;
}

/** Motivo de cada loja indisponivel; lojas disponiveis nao aparecem. */
export function motivosLojasBusca(): Partial<Record<LojaBusca, string>> {
  return Object.fromEntries(LOJAS_BUSCA.map((loja) => [loja, motivoLojaIndisponivel(loja)]).filter(([, m]) => m));
}

function disponibilidadeLojas(lojas: LojaBusca[], agora = Date.now()) {
  const credenciais = credenciaisBusca();
  const cota = db().prepare("SELECT ate FROM buscas_termos_cota WHERE loja = ?");
  const comChave = lojas.filter((loja) => credenciais[loja]);
  const esperas = comChave.map((loja) => (cota.get(loja) as { ate: number } | undefined)?.ate ?? 0);
  return {
    comChave,
    liberadas: comChave.filter((_, i) => esperas[i] <= agora),
    ate: esperas.length ? Math.min(...esperas) : 0,
  };
}

export type DisponibilidadeBusca =
  | { estado: "pronta" | "buscando" }
  | { estado: "espera"; ate: number }
  | { estado: "bloqueada"; motivo: string };

export function disponibilidadeBusca(jid: string, b = lerBuscaDoGrupo(jid)): DisponibilidadeBusca {
  const agora = Date.now();
  const grupo = db().prepare("SELECT ativo FROM grupos_auto WHERE jid = ?").get(jid) as { ativo: number } | undefined;
  if (!grupo?.ativo) return { estado: "bloqueada", motivo: "Ative o grupo para buscar." };
  if (!b?.termos.length) return { estado: "bloqueada", motivo: "Adicione e salve um termo para buscar." };
  if (!b.ativa) return { estado: "bloqueada", motivo: "Ligue a busca automática para buscar." };
  const lojas = disponibilidadeLojas([...new Set(b.termos.flatMap((termo) => filtrosEfetivos(b, termo).lojas))], agora);
  if (!lojas.comChave.length) return { estado: "bloqueada", motivo: "Selecione uma loja com chave da API." };
  if (db().prepare("SELECT 1 FROM buscas_termos_execucao WHERE expira > ?").get(agora)) return { estado: "buscando" };

  const proximas = new Map(b.estado.map((e) => [e.termo, Date.parse(e.proxima_busca) || 0]));
  const ate = Math.max(lojas.ate, Math.min(...b.termos.map((termo) => proximas.get(termo) ?? 0)));
  return ate > agora ? { estado: "espera", ate } : { estado: "pronta" };
}

// O relógio e a rota Next podem carregar módulos separados. O SQLite arbitra
// a execução e libera a vaga depois de uma interrupção do processo.
function iniciarExecucao() {
  const d = db();
  const token = randomUUID();
  const agora = Date.now();
  const validade = 60_000;
  const tomada = d.prepare(`INSERT INTO buscas_termos_execucao VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET token = excluded.token, expira = excluded.expira
    WHERE expira <= ?`).run(token, agora + validade, agora);
  if (!tomada.changes) return null;
  const timer = setInterval(() => {
    d.prepare("UPDATE buscas_termos_execucao SET expira = ? WHERE token = ?").run(Date.now() + validade, token);
  }, validade / 3);
  timer.unref();
  return () => {
    clearInterval(timer);
    d.prepare("DELETE FROM buscas_termos_execucao WHERE token = ?").run(token);
  };
}

export async function buscarAgora(jid: string): Promise<
  { disponibilidade: DisponibilidadeBusca } | { novas: number; consultados: number; falhas: number }
> {
  const disponibilidade = disponibilidadeBusca(jid);
  if (disponibilidade.estado !== "pronta") return { disponibilidade };
  const liberar = iniciarExecucao();
  if (!liberar) return { disponibilidade: { estado: "buscando" } as const };
  try {
    let novas = 0;
    let consultados = 0;
    let falhas = 0;
    const termos = new Set(lerBuscaDoGrupo(jid)?.termos);
    while (termos.size) {
      const vez = proximoTermoVencido(Date.now(), jid, termos);
      if (!vez) break;
      termos.delete(vez.termo);
      const res = await buscarTermo(jid, vez.termo);
      if (!res) continue;
      consultados++;
      novas += res.novas;
      if (res.erro) falhas++;
    }
    if (novas) triarTodos();
    return { novas, consultados, falhas };
  } finally {
    liberar();
  }
}

/** Relógio da busca por termos: um termo por chamada, com o Piloto ligado. */
export async function tickBuscaPorTermos(): Promise<ResultadoColeta | null> {
  const auto = getConfigAutomacao();
  if (!auto.ativo || !auto.coletar_rss) return null;
  const liberar = iniciarExecucao();
  if (!liberar) return null;
  try {
    const vez = proximoTermoVencido();
    if (!vez) return null;
    const res = await buscarTermo(vez.jid, vez.termo);
    if (res?.novas) triarTodos();
    if (res?.erro) console.warn(`[busca] "${vez.termo}": ${res.erro}`);
    else if (res) console.log(`[busca] "${vez.termo}": +${res.novas} nova(s), ${res.duplicadas} repetida(s), ${res.filtradas} filtrada(s)`);
    return res;
  } finally {
    liberar();
  }
}
