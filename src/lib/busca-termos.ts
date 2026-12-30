import { randomUUID } from "node:crypto";
import { chegouNaLoja, ehPaginaDeProduto, idProdutoAliExpress } from "./afiliado";
import { gerarId, type Fonte, type Marca } from "./db";
import { getConfigAutomacao } from "./db-v4";
import { getDbGrupos, listarGrupos, triarTodos } from "./grupos";
import {
  salvarItensBuscados,
  type FiltrosBusca,
  type ItemBuscado,
  type ResultadoColetaBusca,
} from "./coletor";
import { buscarProdutosAliExpress, credenciaisAliExpress, type ProdutoAliExpress } from "./aliexpress-api";
import { buscarProdutosShopee, credenciaisShopee, type ProdutoShopee } from "./shopee-api";
import {
  buscarProdutosMercadoLivre,
  disponibilidadeMercadoLivre,
  type ProdutoMercadoLivre,
} from "./mercadolivre-api";
import {
  buscarProdutosAmazon,
  disponibilidadeAmazon,
  POLITICA_AMAZON,
  type DisponibilidadeLoja,
  type ProdutoAmazon,
} from "./amazon-api";
import {
  ehLojaBusca,
  LIMITES_BUSCA,
  LOJAS_BUSCA,
  LOJAS_BUSCA_PADRAO,
  NOMES_LOJAS,
  lerTermosBusca,
  type LojaBusca,
} from "./termos-busca";
import {
  normalizarTermoChave,
  resolverFiltrosTermo,
  validarFiltrosGrupoETermos,
  type MensagemValidacaoBusca,
  type RegraTermoBusca,
} from "./busca-termos-regras";

export { LIMITES_BUSCA, LOJAS_BUSCA, LOJAS_BUSCA_PADRAO, lerTermosBusca, type LojaBusca };
export type { DisponibilidadeLoja, RegraTermoBusca };

/**
 * Busca por termos: o grupo diz o que procurar (ex.: "pokemon pelucia") e o sistema pergunta
 * nas APIs oficiais permitidas (AliExpress, Shopee, Mercado Livre OAuth e Amazon Creators API).
 * Suporta filtros individuais por termo com heranca do grupo, preco-alvo inclusivo em centavos,
 * historico de precos em repetidos (respeitando restricoes da API), isolamento por grupo e
 * priorizacao explicavel apenas nas ofertas da fila das buscas.
 */

type ErrosLojas = Partial<Record<LojaBusca, string>>;

export interface BuscaTermos extends FiltrosBusca {
  jid: string;
  fonte_id: string;
  termos: string[];
  lojas: LojaBusca[];
  intervalo_horas: number;
  paginas: number;
  por_pagina: number;
  ativa: boolean;
  regras?: RegraTermoBusca[];
}

export interface EstadoTermo {
  termo: string;
  ultima_busca: string;
  proxima_busca: string;
  novas: number;
  erro: string;
  erros_lojas: ErrosLojas;
  lojas_ok?: LojaBusca[];
  retidos_sem_preco?: number;
}

export class ErroValidacaoBusca extends Error {
  erros: MensagemValidacaoBusca[];
  avisos: MensagemValidacaoBusca[];
  constructor(erros: MensagemValidacaoBusca[], avisos: MensagemValidacaoBusca[] = []) {
    super(erros[0]?.mensagem || "Confira os filtros da busca por termos.");
    this.name = "ErroValidacaoBusca";
    this.erros = erros;
    this.avisos = avisos;
  }
}

const ERRO_FONTE = "Fonte ou marca da busca não encontrada.";
const PREFIXO_ERROS_LOJAS = "lojas:";

function resumirErrosLojas(erros: ErrosLojas): string {
  return LOJAS_BUSCA.filter((loja) => erros[loja])
    .map((loja) => `${NOMES_LOJAS[loja]}: ${erros[loja]}`)
    .join(" | ");
}

const PADRAO: Omit<BuscaTermos, "jid" | "fonte_id"> = {
  termos: [],
  lojas: [...LOJAS_BUSCA_PADRAO],
  desconto_min: 0,
  preco_min: 0,
  preco_max: 0,
  vendas_min: 0,
  avaliacao_min: 0,
  intervalo_horas: 2,
  paginas: 1,
  por_pagina: 20,
  ativa: true,
  regras: [],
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
      atualizado_em TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS buscas_termos_estado (
      jid TEXT NOT NULL,
      termo TEXT NOT NULL,
      ultima_busca TEXT NOT NULL DEFAULT '',
      proxima_busca TEXT NOT NULL DEFAULT '',
      novas INTEGER NOT NULL DEFAULT 0,
      erro TEXT NOT NULL DEFAULT '',
      lojas_ok TEXT NOT NULL DEFAULT '',
      retidos_sem_preco INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (jid, termo)
    );
    CREATE TABLE IF NOT EXISTS buscas_termos_regras (
      jid TEXT NOT NULL,
      termo TEXT NOT NULL,
      preco_alvo_centavos INTEGER,
      lojas TEXT,
      desconto_min INTEGER,
      preco_min REAL,
      preco_max REAL,
      vendas_min INTEGER,
      avaliacao_min REAL,
      PRIMARY KEY (jid, termo)
    );
    CREATE TABLE IF NOT EXISTS buscas_termos_ofertas (
      jid TEXT NOT NULL,
      oferta_id TEXT NOT NULL,
      termo TEXT NOT NULL,
      preco_alvo_centavos INTEGER,
      vendas INTEGER,
      avaliacao REAL,
      criado_em TEXT NOT NULL,
      PRIMARY KEY (jid, oferta_id)
    );
    CREATE INDEX IF NOT EXISTS idx_bto_oferta ON buscas_termos_ofertas(oferta_id);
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
  // Instalações anteriores ao estado por loja / retidos sem preco.
  d.exec("BEGIN IMMEDIATE");
  try {
    const colunas = d.prepare("PRAGMA table_info(buscas_termos_estado)").all() as Array<{ name: string }>;
    if (!colunas.some(({ name }) => name === "lojas_ok")) {
      d.exec("ALTER TABLE buscas_termos_estado ADD COLUMN lojas_ok TEXT NOT NULL DEFAULT ''");
    }
    if (!colunas.some(({ name }) => name === "retidos_sem_preco")) {
      d.exec("ALTER TABLE buscas_termos_estado ADD COLUMN retidos_sem_preco INTEGER NOT NULL DEFAULT 0");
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
}

interface LinhaRegra {
  termo: string;
  preco_alvo_centavos: number | null;
  lojas: string | null;
  desconto_min: number | null;
  preco_min: number | null;
  preco_max: number | null;
  vendas_min: number | null;
  avaliacao_min: number | null;
}

const faixa = (v: unknown, padrao: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

function lerRegrasDoGrupo(d: ReturnType<typeof db>, jid: string, termos: string[]): RegraTermoBusca[] {
  const linhas = d
    .prepare(
      `SELECT termo, preco_alvo_centavos, lojas, desconto_min, preco_min, preco_max, vendas_min, avaliacao_min
       FROM buscas_termos_regras WHERE jid = ?`
    )
    .all(jid) as unknown as LinhaRegra[];
  const porTermo = new Map<string, RegraTermoBusca>();
  for (const r of linhas) {
    const chave = normalizarTermoChave(r.termo);
    if (!chave) continue;
    porTermo.set(chave, {
      termo: chave,
      preco_alvo_centavos: r.preco_alvo_centavos !== null && r.preco_alvo_centavos > 0 ? Math.round(r.preco_alvo_centavos) : null,
      lojas: r.lojas !== null ? r.lojas.split(",").filter(ehLojaBusca) : null,
      desconto_min: r.desconto_min !== null ? Number(r.desconto_min) : null,
      preco_min: r.preco_min !== null ? Number(r.preco_min) : null,
      preco_max: r.preco_max !== null ? Number(r.preco_max) : null,
      vendas_min: r.vendas_min !== null ? Number(r.vendas_min) : null,
      avaliacao_min: r.avaliacao_min !== null ? Number(r.avaliacao_min) : null,
    });
  }
  return termos
    .map((termo) => porTermo.get(normalizarTermoChave(termo)))
    .filter((r): r is RegraTermoBusca => Boolean(r));
}

function paraBusca(l: LinhaBusca, regras: RegraTermoBusca[] = []): BuscaTermos {
  return {
    jid: l.jid,
    fonte_id: l.fonte_id,
    termos: l.termos.split("\n").filter(Boolean),
    lojas: l.lojas.split(",").filter(ehLojaBusca),
    desconto_min: Number(l.desconto_min) || 0,
    preco_min: Number(l.preco_min) || 0,
    preco_max: Number(l.preco_max) || 0,
    vendas_min: Number(l.vendas_min) || 0,
    avaliacao_min: Number(l.avaliacao_min) || 0,
    intervalo_horas: Number(l.intervalo_horas) || PADRAO.intervalo_horas,
    paginas: Math.round(faixa(l.paginas, PADRAO.paginas, 1, LIMITES_BUSCA.paginas)),
    por_pagina: Math.round(faixa(l.por_pagina, PADRAO.por_pagina, 1, LIMITES_BUSCA.porPagina)),
    ativa: Boolean(l.ativa),
    regras,
  };
}

export function lerBuscaDoGrupo(jid: string): (BuscaTermos & { estado: EstadoTermo[]; regras: RegraTermoBusca[] }) | null {
  const d = db();
  const l = d.prepare("SELECT * FROM buscas_termos WHERE jid = ?").get(jid) as LinhaBusca | undefined;
  if (!l) return null;
  const termos = l.termos.split("\n").filter(Boolean);
  const regras = lerRegrasDoGrupo(d, jid, termos);
  const linhas = d
    .prepare(
      "SELECT termo, ultima_busca, proxima_busca, novas, erro, lojas_ok, retidos_sem_preco FROM buscas_termos_estado WHERE jid = ?"
    )
    .all(jid) as unknown as Array<
    Omit<EstadoTermo, "erros_lojas" | "lojas_ok"> & { lojas_ok: string; retidos_sem_preco?: number }
  >;
  const estado = linhas.map(({ erro, lojas_ok, retidos_sem_preco, ...dados }): EstadoTermo => {
    const linha = {
      ...dados,
      lojas_ok: LOJAS_BUSCA.filter((loja) => lojas_ok.split(",").includes(loja)),
      retidos_sem_preco: Number(retidos_sem_preco) || 0,
    };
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
  return { ...paraBusca(l, regras), regras, estado };
}

export function padraoBusca(jid: string): BuscaTermos & { regras: RegraTermoBusca[] } {
  return { ...PADRAO, jid, fonte_id: "", regras: [] };
}

function limparRegraEntrada(r: RegraTermoBusca): RegraTermoBusca | null {
  const termo = normalizarTermoChave(r.termo);
  if (!termo) return null;
  const limpa: RegraTermoBusca = {
    termo,
    preco_alvo_centavos: r.preco_alvo_centavos ?? null,
    lojas: r.lojas === undefined || r.lojas === null ? null : [...new Set(r.lojas)],
    desconto_min: r.desconto_min === undefined || r.desconto_min === null ? null : Math.round(r.desconto_min),
    preco_min: r.preco_min === undefined || r.preco_min === null ? null : r.preco_min,
    preco_max: r.preco_max === undefined || r.preco_max === null ? null : r.preco_max,
    vendas_min: r.vendas_min === undefined || r.vendas_min === null ? null : Math.round(r.vendas_min),
    avaliacao_min: r.avaliacao_min === undefined || r.avaliacao_min === null ? null : r.avaliacao_min,
  };
  return limpa;
}

function regraTemPersonalizacao(r: RegraTermoBusca): boolean {
  return (
    (r.preco_alvo_centavos !== undefined && r.preco_alvo_centavos !== null) ||
    (r.lojas !== undefined && r.lojas !== null) ||
    (r.desconto_min !== undefined && r.desconto_min !== null) ||
    (r.preco_min !== undefined && r.preco_min !== null) ||
    (r.preco_max !== undefined && r.preco_max !== null) ||
    (r.vendas_min !== undefined && r.vendas_min !== null) ||
    (r.avaliacao_min !== undefined && r.avaliacao_min !== null)
  );
}

/** Cria ou atualiza a busca do grupo (e a fonte dela, para as ofertas saberem de onde vieram). */
export function salvarBuscaDoGrupo(
  jid: string,
  parcial: Partial<Omit<BuscaTermos, "jid" | "fonte_id">>
): (BuscaTermos & { regras: RegraTermoBusca[] }) | null {
  const d = db();
  const grupo = listarGrupos().find((g) => g.jid === jid);
  if (!grupo) return null;
  const atual = lerBuscaDoGrupo(jid) ?? padraoBusca(jid);
  const termos = parcial.termos !== undefined ? lerTermosBusca(parcial.termos.join("\n")) : atual.termos;
  const lojas = parcial.lojas !== undefined ? parcial.lojas.filter(ehLojaBusca) : atual.lojas;
  const regrasBrutas =
    parcial.regras !== undefined
      ? parcial.regras.map(limparRegraEntrada).filter((r): r is RegraTermoBusca => Boolean(r))
      : atual.regras;
  const conjuntoTermos = new Set(termos);
  const regras = regrasBrutas.filter((r) => conjuntoTermos.has(r.termo));

  const nova: BuscaTermos & { regras: RegraTermoBusca[] } = {
    ...atual,
    termos,
    lojas,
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
    regras: regras.filter(regraTemPersonalizacao),
  };

  const validacao = validarFiltrosGrupoETermos(nova, regras);
  if (!validacao.valido) {
    throw new ErroValidacaoBusca(validacao.erros, validacao.avisos);
  }

  const agora = new Date().toISOString();
  const nomeFonte = `Busca por termos · ${grupo.nome || jid}`.slice(0, 120);
  // O nicho do grupo vai na fonte: as ofertas buscadas passam no filtro de nicho do proprio grupo
  const nicho = grupo.nichos[0] || "";

  d.exec("BEGIN IMMEDIATE");
  try {
    const fonteExiste = nova.fonte_id && d.prepare("SELECT 1 FROM fontes WHERE id = ?").get(nova.fonte_id);
    if (fonteExiste) {
      d.prepare("UPDATE fontes SET nome = ?, ativa = ?, nicho = ? WHERE id = ?").run(
        nomeFonte,
        Number(nova.ativa),
        nicho,
        nova.fonte_id
      );
    } else {
      const marca = d.prepare("SELECT id FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as { id: string } | undefined;
      nova.fonte_id = gerarId("fnt");
      d.prepare(
        `INSERT INTO fontes (id, nome, tipo, url, loja_padrao, marca_id, ativa, intervalo_min, ultima_coleta, total_coletadas, criado_em, nicho)
         VALUES (?, ?, 'busca', '', 'outra', ?, ?, ?, NULL, 0, ?, ?)`
      ).run(
        nova.fonte_id,
        nomeFonte,
        marca?.id || "mrc_principal",
        Number(nova.ativa),
        Math.round(nova.intervalo_horas * 60),
        agora,
        nicho
      );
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

    // Sincroniza sobrescritas por termo (preservando termos legados sem sobrescrita).
    if (parcial.regras !== undefined) {
      d.prepare("DELETE FROM buscas_termos_regras WHERE jid = ?").run(jid);
      const insRegra = d.prepare(
        `INSERT INTO buscas_termos_regras
          (jid, termo, preco_alvo_centavos, lojas, desconto_min, preco_min, preco_max, vendas_min, avaliacao_min)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of nova.regras) {
        insRegra.run(
          jid,
          r.termo,
          r.preco_alvo_centavos ?? null,
          r.lojas ? r.lojas.join(",") : null,
          r.desconto_min ?? null,
          r.preco_min ?? null,
          r.preco_max ?? null,
          r.vendas_min ?? null,
          r.avaliacao_min ?? null
        );
      }
    } else {
      for (const r of d.prepare("SELECT termo FROM buscas_termos_regras WHERE jid = ?").all(jid) as Array<{ termo: string }>) {
        if (!conjuntoTermos.has(r.termo)) {
          d.prepare("DELETE FROM buscas_termos_regras WHERE jid = ? AND termo = ?").run(jid, r.termo);
        }
      }
    }

    // Termo que saiu da lista nao guarda estado
    for (const e of d.prepare("SELECT termo FROM buscas_termos_estado WHERE jid = ?").all(jid) as Array<{ termo: string }>) {
      if (!conjuntoTermos.has(e.termo)) {
        d.prepare("DELETE FROM buscas_termos_estado WHERE jid = ? AND termo = ?").run(jid, e.termo);
      }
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

/** Titulos do AliExpress quebram Pokemons em "Pok É Mon"; so esse caso vira "Pokémon" para os filtros do grupo. */
export function normalizarTituloBuscaAliExpress(titulo: string): string {
  return titulo.replace(/\bPok\s+É\s+Mon\b/gi, "Pokémon");
}

/** So aceita promotion_link /e/ no host exato da AliExpress; encurtador /s/ ou host parecido caem no gerador proprio. */
function linkPromocaoAliExpress(valor: string): string {
  try {
    const u = new URL(valor.trim());
    if (u.origin !== "https://s.click.aliexpress.com" || u.username || u.password) return "";
    return /^\/e\/[^/]+/.test(u.pathname) ? valor.trim() : "";
  } catch {
    return "";
  }
}

export function itemDoAliExpress(p: ProdutoAliExpress): ItemBuscado | null {
  if (!p.product_id) return null;
  const id = String(p.product_id).trim();
  if (!/^\d+$/.test(id)) return null;
  const preco = numero(p.target_sale_price);
  const original = numero(p.target_original_price);
  const desconto =
    numero(p.discount) || (original > preco && preco > 0 ? Math.round(((original - preco) / original) * 100) : 0);
  const taxa = p.evaluate_rate ? numero(p.evaluate_rate) : null;
  const varianteId = (p as { sku_id?: string | number }).sku_id;
  const declarada = (p.product_detail_url || "").trim();
  const urlProduto =
    declarada.startsWith("https://") && chegouNaLoja(declarada) && ehPaginaDeProduto(declarada) && idProdutoAliExpress(declarada) === id
      ? declarada
      : `https://pt.aliexpress.com/item/${id}.html`;
  const urlAfiliado = linkPromocaoAliExpress(p.promotion_link || "");
  return {
    loja: "aliexpress",
    id,
    varianteId: varianteId !== undefined && varianteId !== null && String(varianteId).trim() ? String(varianteId).trim() : undefined,
    titulo: normalizarTituloBuscaAliExpress(p.product_title || ""),
    preco,
    precoAntigo: original > preco ? original : null,
    desconto: desconto || null,
    imagem: p.product_main_image_url || "",
    urlProduto,
    urlAfiliado,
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
  if (!p.id || !p.urlProduto) return null;
  return {
    loja: "mercadolivre",
    id: p.id,
    varianteId: p.varianteId,
    titulo: p.titulo,
    preco: p.preco,
    precoAntigo: p.precoAntigo,
    desconto: p.desconto,
    imagem: p.imagem,
    urlProduto: p.urlProduto,
    // Reaproveita o formato oficial ja usado no repositorio (converterLinkAfiliado -> matt_word + matt_tool)
    urlAfiliado: "",
    vendas: p.vendas,
    avaliacao: p.avaliacao,
  };
}

export function itemDaAmazon(p: ProdutoAmazon): ItemBuscado | null {
  if (!p.asin || !p.urlProduto) return null;
  return {
    loja: "amazon",
    id: p.asin,
    titulo: p.titulo,
    preco: p.preco,
    precoAntigo: p.precoAntigo,
    desconto: p.desconto,
    imagem: p.imagem,
    urlProduto: p.urlProduto,
    // Link direto oficial da Amazon com partnerTag (nunca encurtado)
    urlAfiliado: p.urlAfiliado,
    vendas: null,
    avaliacao: p.avaliacao,
  };
}

function marcaPrincipal(): Pick<Marca, "amazon_tag" | "mercadolivre_tag"> | undefined {
  return db()
    .prepare("SELECT amazon_tag, mercadolivre_tag FROM marcas ORDER BY criado_em ASC LIMIT 1")
    .get() as Pick<Marca, "amazon_tag" | "mercadolivre_tag"> | undefined;
}

/** Disponibilidade independente e requisito exato de cada loja (usada pela API e pela UI). */
export function disponibilidadeLojasBusca(): Record<LojaBusca, DisponibilidadeLoja> {
  const marca = marcaPrincipal();
  const aliOk = Boolean(credenciaisAliExpress());
  const shpOk = Boolean(credenciaisShopee());
  return {
    aliexpress: {
      disponivel: aliOk,
      motivo: aliOk ? "" : "App Key e Secret do AliExpress não configurados.",
      requisito: "Configure App Key e App Secret da AliExpress Affiliate API em Afiliados.",
    },
    shopee: {
      disponivel: shpOk,
      motivo: shpOk ? "" : "AppID e Secret da Shopee não configurados.",
      requisito: "Configure AppID e Secret da Shopee Affiliate Open API em Afiliados.",
    },
    mercadolivre: disponibilidadeMercadoLivre(marca?.mercadolivre_tag),
    amazon: disponibilidadeAmazon(marca?.amazon_tag),
  };
}

export function credenciaisBusca(): Record<LojaBusca, boolean> {
  const disp = disponibilidadeLojasBusca();
  return {
    aliexpress: disp.aliexpress.disponivel,
    shopee: disp.shopee.disponivel,
    mercadolivre: disp.mercadolivre.disponivel,
    amazon: disp.amazon.disponivel,
  };
}

/** Le as paginas do termo numa loja, ate o limite de paginas da busca. */
async function buscarNaLoja(
  loja: LojaBusca,
  termo: string,
  b: BuscaTermos,
  marca: Marca
): Promise<{ itens: ItemBuscado[]; erro?: string; cotaAte?: number }> {
  const itens: ItemBuscado[] = [];
  for (let pagina = 1; pagina <= b.paginas; pagina++) {
    if (loja === "aliexpress") {
      const r = await buscarProdutosAliExpress(termo, { pagina, porPagina: b.por_pagina });
      if (!r.ok) return { itens, erro: r.erro, cotaAte: r.cotaAte };
      itens.push(...r.produtos.map(itemDoAliExpress).filter((i): i is ItemBuscado => Boolean(i)));
      if (r.produtos.length < b.por_pagina) break;
    } else if (loja === "shopee") {
      const r = await buscarProdutosShopee(termo, { pagina, porPagina: b.por_pagina });
      if (!r.ok) return { itens, erro: r.erro, cotaAte: r.cotaAte };
      itens.push(...r.produtos.map(itemDaShopee).filter((i): i is ItemBuscado => Boolean(i)));
      if (!r.temMais) break;
    } else if (loja === "mercadolivre") {
      const r = await buscarProdutosMercadoLivre(termo, { pagina, porPagina: b.por_pagina });
      if (!r.ok) return { itens, erro: r.erro, cotaAte: r.motivo === "cota" ? Date.now() + 60_000 : undefined };
      itens.push(...r.produtos.map(itemDoMercadoLivre).filter((i): i is ItemBuscado => Boolean(i)));
      if (!r.temMais) break;
    } else {
      const porPaginaAmazon = Math.min(POLITICA_AMAZON.maxPorPagina, b.por_pagina);
      const r = await buscarProdutosAmazon(termo, {
        pagina,
        porPagina: porPaginaAmazon,
        partnerTag: marca.amazon_tag,
      });
      if (!r.ok) return { itens, erro: r.erro, cotaAte: r.motivo === "cota" ? Date.now() + 60_000 : undefined };
      itens.push(...r.produtos.map(itemDaAmazon).filter((i): i is ItemBuscado => Boolean(i)));
      if (!r.temMais) break;
    }
  }
  return { itens };
}

function lojasEfetivasDaBusca(b: BuscaTermos): LojaBusca[] {
  const conjunto = new Set<LojaBusca>(b.lojas);
  for (const r of b.regras ?? []) {
    if (r.lojas?.length) {
      for (const l of r.lojas) conjunto.add(l);
    }
  }
  return LOJAS_BUSCA.filter((l) => conjunto.has(l));
}

function disponibilidadeLojas(b: BuscaTermos, agora = Date.now(), lojasAlvo?: LojaBusca[]) {
  const credenciais = credenciaisBusca();
  const cota = db().prepare("SELECT ate FROM buscas_termos_cota WHERE loja = ?");
  const base = lojasAlvo ?? lojasEfetivasDaBusca(b);
  const comChave = base.filter((loja) => credenciais[loja]);
  const esperas = comChave.map((loja) => (cota.get(loja) as { ate: number } | undefined)?.ate ?? 0);
  return {
    comChave,
    liberadas: comChave.filter((_, i) => esperas[i] <= agora),
    ate: esperas.length ? Math.min(...esperas) : 0,
  };
}

/** Busca UM termo do grupo em todas as lojas efetivas do termo (herdando padrao do grupo) e grava as ofertas. */
export async function buscarTermo(jid: string, termo: string): Promise<ResultadoColetaBusca | null> {
  const d = db();
  const b = lerBuscaDoGrupo(jid);
  if (!b?.ativa || !b.termos.includes(termo)) return null;
  const regra = b.regras.find((r) => r.termo === termo) ?? null;
  const filtrosTermo = resolverFiltrosTermo(b, regra);
  const dispTodas = disponibilidadeLojasBusca();
  const cotaLojas = disponibilidadeLojas(b, Date.now(), filtrosTermo.lojas);
  if (!cotaLojas.liberadas.length) return null;

  const fonte = d.prepare("SELECT * FROM fontes WHERE id = ?").get(b.fonte_id) as unknown as Fonte | undefined;
  const marca = fonte && (d.prepare("SELECT * FROM marcas WHERE id = ?").get(fonte.marca_id) as unknown as Marca | undefined);
  const res: ResultadoColetaBusca = {
    fonte_id: b.fonte_id,
    fonte_nome: fonte?.nome || "",
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
    retidos_sem_preco: 0,
    vinculadas_grupo: 0,
  };
  const erros: ErrosLojas = {};
  const lojasOk: LojaBusca[] = [];

  if (!fonte || !marca) {
    res.erro = ERRO_FONTE;
  } else {
    for (const loja of filtrosTermo.lojas) {
      if (!dispTodas[loja].disponivel) {
        erros[loja] = dispTodas[loja].motivo;
        continue;
      }
      if (!cotaLojas.liberadas.includes(loja)) continue;
      const { itens, erro, cotaAte } = await buscarNaLoja(loja, termo, b, marca);
      if (cotaAte) {
        d.prepare(
          `INSERT INTO buscas_termos_cota VALUES (?, ?)
           ON CONFLICT(loja) DO UPDATE SET ate = MAX(ate, excluded.ate)`
        ).run(loja, cotaAte);
      }
      if (!erro) lojasOk.push(loja);
      if (erro) {
        erros[loja] = erro;
        if (!itens.length) continue;
      }
      const r = await salvarItensBuscados(fonte, marca, termo, itens, filtrosTermo, {
        jid,
        preco_alvo_centavos: filtrosTermo.preco_alvo_centavos,
        lojas: [loja],
      });
      res.lidas += r.lidas;
      res.novas += r.novas;
      res.duplicadas += r.duplicadas;
      res.filtradas += r.filtradas;
      res.retidos_sem_preco = (res.retidos_sem_preco || 0) + (r.retidos_sem_preco || 0);
      res.vinculadas_grupo = (res.vinculadas_grupo || 0) + (r.vinculadas_grupo || 0);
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
    `INSERT INTO buscas_termos_estado (jid, termo, ultima_busca, proxima_busca, novas, erro, lojas_ok, retidos_sem_preco)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(jid, termo) DO UPDATE SET ultima_busca = excluded.ultima_busca, proxima_busca = excluded.proxima_busca,
       novas = excluded.novas, erro = excluded.erro, lojas_ok = excluded.lojas_ok, retidos_sem_preco = excluded.retidos_sem_preco`
  ).run(
    jid,
    termo,
    new Date(agora).toISOString(),
    proxima,
    res.novas,
    resumo ? PREFIXO_ERROS_LOJAS + JSON.stringify(erros) : res.erro || "",
    lojasOk.join(","),
    res.retidos_sem_preco || 0
  );
  return res;
}

/** Proximo termo vencido entre todas as buscas ligadas (o que espera ha mais tempo primeiro). */
export function proximoTermoVencido(
  agora = Date.now(),
  somenteJid?: string,
  termos?: ReadonlySet<string>
): { jid: string; termo: string } | null {
  const d = db();
  const buscas = (
    d
      .prepare("SELECT b.* FROM buscas_termos b JOIN grupos_auto g ON g.jid = b.jid WHERE b.ativa = 1 AND g.ativo = 1")
      .all() as unknown as LinhaBusca[]
  ).map((l) => paraBusca(l, lerRegrasDoGrupo(d, l.jid, l.termos.split("\n").filter(Boolean))));
  const proxima = d.prepare("SELECT proxima_busca FROM buscas_termos_estado WHERE jid = ? AND termo = ?");
  let melhor: { jid: string; termo: string; quando: number } | null = null;
  for (const b of buscas) {
    if (somenteJid && b.jid !== somenteJid) continue;
    for (const termo of b.termos) {
      if (termos && !termos.has(termo)) continue;
      const regra = b.regras?.find((r) => r.termo === termo) ?? null;
      const lojasTermo = resolverFiltrosTermo(b, regra).lojas;
      if (!disponibilidadeLojas(b, agora, lojasTermo).liberadas.length) continue;
      const e = proxima.get(b.jid, termo) as { proxima_busca: string } | undefined;
      const quando = e?.proxima_busca ? Date.parse(e.proxima_busca) : 0;
      if (quando <= agora && (!melhor || quando < melhor.quando)) melhor = { jid: b.jid, termo, quando };
    }
  }
  return melhor && { jid: melhor.jid, termo: melhor.termo };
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
  const lojas = disponibilidadeLojas(b, agora);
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
  const tomada = d
    .prepare(
      `INSERT INTO buscas_termos_execucao VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET token = excluded.token, expira = excluded.expira
       WHERE expira <= ?`
    )
    .run(token, agora + validade, agora);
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

export async function buscarAgora(
  jid: string
): Promise<{ disponibilidade: DisponibilidadeBusca } | { novas: number; consultados: number; falhas: number }> {
  const disponibilidade = disponibilidadeBusca(jid);
  if (disponibilidade.estado !== "pronta") return { disponibilidade };
  const liberar = iniciarExecucao();
  if (!liberar) return { disponibilidade: { estado: "buscando" } as const };
  try {
    let novas = 0;
    let vinculadas = 0;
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
      vinculadas += res.vinculadas_grupo || 0;
      if (res.erro) falhas++;
    }
    if (novas || vinculadas) triarTodos();
    return { novas, consultados, falhas };
  } finally {
    liberar();
  }
}

/** Relógio da busca por termos: um termo por chamada, com o Piloto ligado. */
export async function tickBuscaPorTermos(): Promise<ResultadoColetaBusca | null> {
  const auto = getConfigAutomacao();
  if (!auto.ativo || !auto.coletar_rss) return null;
  const liberar = iniciarExecucao();
  if (!liberar) return null;
  try {
    const vez = proximoTermoVencido();
    if (!vez) return null;
    const res = await buscarTermo(vez.jid, vez.termo);
    if (res?.novas || res?.vinculadas_grupo) triarTodos();
    if (res?.erro) console.warn(`[busca] "${vez.termo}": ${res.erro}`);
    else if (res)
      console.log(
        `[busca] "${vez.termo}": +${res.novas} nova(s), ${res.duplicadas} repetida(s), ${res.filtradas} filtrada(s)`
      );
    return res;
  } finally {
    liberar();
  }
}
