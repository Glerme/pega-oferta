import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export interface Marca {
  id: string;
  nome: string;
  slug: string;
  nichos: string; // comma-separated
  palavras_bloqueadas: string;
  preco_min: number;
  preco_max: number;
  amazon_tag: string;
  shopee_id: string;
  mercadolivre_tag: string;
  aliexpress_id: string;
  awin_id: string;
  template_mensagem: string;
  ativa: number;
  criado_em: string;
}

export interface Fonte {
  id: string;
  nome: string;
  tipo: "rss" | "manual" | "espelho" | "webhook" | "busca";
  url: string;
  loja_padrao: string;
  marca_id: string;
  ativa: number;
  intervalo_min: number;
  ultima_coleta: string | null;
  total_coletadas: number;
  criado_em: string;
}

export interface Oferta {
  id: string;
  marca_id: string;
  fonte_id: string | null;
  titulo: string;
  nome_produto: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string;
  hash_dedup: string;
  status: "nova" | "aprovada" | "enviada" | "descartada";
  cliques: number;
  exemplo: number;
  origem_label?: string;
  texto_original: string;
  criado_em: string;
  enviada_em: string | null;
}

export interface Conexao {
  id: string;
  tipo: "telegram" | "whatsapp_evolution" | "whatsapp_wuzapi" | "whatsapp_zapi" | "whatsapp_baileys" | "webhook";
  nome: string;
  marca_id: string;
  destino: string; // chat_id, group_jid, ou URL
  endpoint: string; // URL base da Evolution/Z-API/Wuzapi ou vazio no Telegram
  token: string;
  instancia: string;
  ativa: number;
  ultimo_status: string;
  criado_em: string;
}

export interface Envio {
  id: string;
  oferta_id: string;
  conexao_id: string | null;
  canal: string;
  destino: string;
  status: "enviado" | "simulado" | "erro" | "bloqueado";
  detalhe: string;
  mensagem: string;
  criado_em: string;
  msg_id?: string;
  instancia?: string;
  avisado_em?: string;
  publicar_em?: string;
}

export interface ConfigOperacao {
  modo_teste: boolean;
  palavras_bloqueadas: string;
  substituto_palavras: string;
  bloquear_sem_imagem: boolean;
  limite_diario: number;
  /** Intervalo minimo entre envios (o sorteio do proximo intervalo vai de min ate intervalo_max_segundos). */
  intervalo_segundos: number;
  /** Intervalo maximo; sem valor salvo e igual ao minimo (intervalo fixo, como era antes). */
  intervalo_max_segundos: number;
  /** Rodada automatica: o grupo ha mais tempo sem enviar tem a vez primeiro (desligado = ordem de criacao). */
  revezar_grupos: boolean;
  janela_dedup_horas: number;
  expirar_ofertas_horas: number;
  horario_inicio: string;
  horario_fim: string;
  nome_vitrine: string;
  subtitulo_vitrine: string;
  arroba_marca: string;
  logo_data_url: string;
  awin_api_token: string;
  /** Link de convite do grupo (vai no story "Entrar no grupo gratis"). */
  link_grupo: string;
  /** Hashtags fixas da legenda dos posts de feed (depois do #publi e das do nicho). */
  hashtags_feed: string;
}

const DEFAULT_CONFIG: ConfigOperacao = {
  modo_teste: false,
  palavras_bloqueadas: "",
  substituto_palavras: "",
  bloquear_sem_imagem: false,
  limite_diario: 80,
  intervalo_segundos: 45,
  intervalo_max_segundos: 45,
  revezar_grupos: false,
  janela_dedup_horas: 24,
  expirar_ofertas_horas: 24,
  horario_inicio: "08:00",
  horario_fim: "23:00",
  nome_vitrine: "Pega Oferta",
  subtitulo_vitrine: "Achados verificados do dia com cupom e link direto.",
  arroba_marca: "@pegaoferta",
  logo_data_url: "",
  awin_api_token: "",
  link_grupo: "",
  hashtags_feed: "",
};

/** Uma conexao so por processo: o Next carrega este arquivo mais de uma vez (telas, API e relogios). */
const processo = globalThis as typeof globalThis & { __pegaDb?: DatabaseSync; __pegaDbPath?: string };

/** Mesma pasta que o segredo interno e o servico do WhatsApp usam (systemd/pm2 rodam com outro cwd). */
export const pastaDados = () => process.env.PEGA_DADOS_DIR?.trim() || path.join(process.cwd(), "dados");

/** Banco estragado nao derruba o painel: ele vai para o lado, inteiro, e entra a copia mais nova que abre. */
function abrirBanco(dbPath: string): DatabaseSync {
  const abre = (caminho: string) => {
    const db = new DatabaseSync(caminho);
    try {
      db.exec("PRAGMA busy_timeout = 5000;");
      db.prepare("SELECT COUNT(*) FROM sqlite_master").get();
      return db;
    } catch (e) {
      db.close();
      throw e;
    }
  };
  try {
    return abre(dbPath);
  } catch (e) {
    // Ocupado ou sem permissao nao e estrago: so troca quando o proprio arquivo nao presta
    if (!/malformed|not a database/i.test(e instanceof Error ? e.message : "")) throw e;
    const pasta = path.join(path.dirname(dbPath), "copias");
    const copias = fs.existsSync(pasta) ? fs.readdirSync(pasta).filter((f) => f.endsWith(".db")).sort().reverse() : [];
    for (const nome of copias) {
      const copia = path.join(pasta, nome);
      try {
        const teste = new DatabaseSync(copia, { readOnly: true });
        const { quick_check } = teste.prepare("PRAGMA quick_check(1)").get() as { quick_check: string };
        teste.close();
        if (quick_check !== "ok") continue;
      } catch {
        continue;
      }
      const lado = `${dbPath}.estragado-${Date.now()}`;
      for (const fim of ["", "-wal", "-shm"]) if (fs.existsSync(dbPath + fim)) fs.renameSync(dbPath + fim, lado + fim);
      fs.copyFileSync(copia, dbPath);
      console.error(`[banco] O banco estava estragado. Voltei a copia ${nome}; o antigo ficou em ${lado}.`);
      return abre(dbPath);
    }
    throw e;
  }
}

export function getDb(): DatabaseSync {
  const dadosDir = pastaDados();
  const dbPath = path.join(dadosDir, "pega-oferta.db");
  if (processo.__pegaDb && processo.__pegaDb.isOpen && processo.__pegaDbPath === dbPath) {
    return processo.__pegaDb;
  }

  if (!fs.existsSync(dadosDir)) {
    fs.mkdirSync(dadosDir, { recursive: true });
  }

  const db = abrirBanco(dbPath);
  // O banco guarda o segredo do login e as chaves das lojas: so o dono do sistema le
  for (const f of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
    try {
      if (process.platform !== "win32" && fs.existsSync(f)) fs.chmodSync(f, 0o600);
    } catch {
      /* sem permissao para mudar: segue */
    }
  }
  // Painel, relogios e coletor usam o banco ao mesmo tempo: quem chega ocupado espera, nao da erro
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA cache_size = -32000; PRAGMA temp_store = MEMORY;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS marcas (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      nichos TEXT NOT NULL DEFAULT '',
      palavras_bloqueadas TEXT NOT NULL DEFAULT '',
      preco_min REAL NOT NULL DEFAULT 0,
      preco_max REAL NOT NULL DEFAULT 0,
      amazon_tag TEXT NOT NULL DEFAULT '',
      shopee_id TEXT NOT NULL DEFAULT '',
      mercadolivre_tag TEXT NOT NULL DEFAULT '',
      aliexpress_id TEXT NOT NULL DEFAULT '',
      awin_id TEXT NOT NULL DEFAULT '',
      template_mensagem TEXT NOT NULL,
      ativa INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fontes (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      tipo TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      loja_padrao TEXT NOT NULL DEFAULT 'outra',
      marca_id TEXT NOT NULL,
      ativa INTEGER NOT NULL DEFAULT 1,
      intervalo_min INTEGER NOT NULL DEFAULT 15,
      ultima_coleta TEXT,
      total_coletadas INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ofertas (
      id TEXT PRIMARY KEY,
      marca_id TEXT NOT NULL,
      fonte_id TEXT,
      titulo TEXT NOT NULL,
      loja TEXT NOT NULL,
      preco REAL NOT NULL DEFAULT 0,
      preco_antigo REAL,
      desconto_pct INTEGER,
      cupom TEXT NOT NULL DEFAULT '',
      url_original TEXT NOT NULL,
      url_afiliado TEXT NOT NULL,
      imagem_url TEXT NOT NULL DEFAULT '',
      hash_dedup TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'nova',
      cliques INTEGER NOT NULL DEFAULT 0,
      exemplo INTEGER NOT NULL DEFAULT 0,
      texto_original TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL,
      enviada_em TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_ofertas_hash ON ofertas(hash_dedup);
    CREATE INDEX IF NOT EXISTS idx_ofertas_status ON ofertas(status);
    CREATE INDEX IF NOT EXISTS idx_ofertas_data ON ofertas(criado_em);
    CREATE INDEX IF NOT EXISTS idx_ofertas_url ON ofertas(url_original);
    CREATE INDEX IF NOT EXISTS idx_ofertas_titulo ON ofertas(LOWER(TRIM(titulo)), criado_em);
    CREATE INDEX IF NOT EXISTS idx_ofertas_vivas ON ofertas(id) WHERE exemplo = 0 AND status != 'descartada';

    CREATE TABLE IF NOT EXISTS conexoes (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL,
      nome TEXT NOT NULL,
      marca_id TEXT NOT NULL,
      destino TEXT NOT NULL DEFAULT '',
      endpoint TEXT NOT NULL DEFAULT '',
      token TEXT NOT NULL DEFAULT '',
      instancia TEXT NOT NULL DEFAULT '',
      ativa INTEGER NOT NULL DEFAULT 1,
      ultimo_status TEXT NOT NULL DEFAULT 'nao_testada',
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS envios (
      id TEXT PRIMARY KEY,
      oferta_id TEXT NOT NULL,
      conexao_id TEXT,
      canal TEXT NOT NULL,
      destino TEXT NOT NULL,
      status TEXT NOT NULL,
      detalhe TEXT NOT NULL DEFAULT '',
      mensagem TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL,
      msg_id TEXT NOT NULL DEFAULT '',
      instancia TEXT NOT NULL DEFAULT '',
      avisado_em TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_envios_oferta ON envios(oferta_id, destino, status);
    CREATE INDEX IF NOT EXISTS idx_envios_destino ON envios(destino, criado_em, status);
    CREATE INDEX IF NOT EXISTS idx_envios_canal ON envios(status, criado_em, canal, oferta_id);
    CREATE INDEX IF NOT EXISTS idx_envios_data ON envios(criado_em, status, destino);

    CREATE TABLE IF NOT EXISTS configuracoes (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    );
  `);

  const colunas = db.prepare("PRAGMA table_info(envios)").all() as { name: string }[];
  // Quando o post de feed sai no Instagram (fila ou agendado): a /bio so mostra depois disso
  if (!colunas.some((c) => c.name === "publicar_em")) {
    db.exec("ALTER TABLE envios ADD COLUMN publicar_em TEXT NOT NULL DEFAULT ''");
    // Posts de feed de antes da coluna: a hora do envio e a melhor que temos
    db.exec("UPDATE envios SET publicar_em = criado_em WHERE conexao_id = 'feed' AND publicar_em = ''");
  }
  for (const coluna of ["msg_id", "instancia", "avisado_em"]) {
    if (!colunas.some((c) => c.name === coluna)) {
      db.exec(`ALTER TABLE envios ADD COLUMN ${coluna} TEXT NOT NULL DEFAULT ''`);
    }
  }

  seedInitialData(db);
  limparDemosEDuplicadas(db);
  migrarOfertasLegado(db);
  processo.__pegaDb = db;
  processo.__pegaDbPath = dbPath;
  return db;
}

/**
 * Ofertas que já existiam antes da validação estrita de /ir/<id> mantêm o destino gravado (com a
 * validação defensiva de destino-link). Só esta migração, uma vez, escreve na tabela; nenhuma API, painel ou
 * coletor a toca, e a linha vale apenas para o url_afiliado de então: trocar o destino perde o legado.
 */
export function migrarOfertasLegado(db: DatabaseSync) {
  db.exec("CREATE TABLE IF NOT EXISTS ofertas_legado (oferta_id TEXT PRIMARY KEY, url TEXT NOT NULL)");
  // BEGIN IMMEDIATE serializa processos que sobem juntos: a checagem da sentinela e a marcação
  // ficam na mesma transação de escrita, e quem chega depois vê a sentinela e sai.
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!db.prepare("SELECT 1 FROM ofertas_legado WHERE oferta_id = '__migrado'").get()) {
      db.exec("INSERT OR IGNORE INTO ofertas_legado (oferta_id, url) SELECT id, url_afiliado FROM ofertas");
      db.exec("INSERT INTO ofertas_legado (oferta_id, url) VALUES ('__migrado', '')");
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function gerarId(prefixo: string): string {
  return `${prefixo}_${crypto.randomBytes(5).toString("hex")}`;
}

function numeroSalvo(v: string | undefined, padrao: number): number {
  if (v === undefined || v.trim() === "") return padrao;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : padrao;
}

export function getConfigOperacao(): ConfigOperacao {
  const db = getDb();
  const rows = db.prepare("SELECT chave, valor FROM configuracoes").all() as Array<{
    chave: string;
    valor: string;
  }>;
  const map = new Map(rows.map((r) => [r.chave, r.valor]));
  const intervaloMin = numeroSalvo(map.get("intervalo_segundos"), DEFAULT_CONFIG.intervalo_segundos);
  return {
    modo_teste: map.has("modo_teste") ? map.get("modo_teste") === "true" : DEFAULT_CONFIG.modo_teste,
    palavras_bloqueadas: map.get("palavras_bloqueadas") ?? DEFAULT_CONFIG.palavras_bloqueadas,
    substituto_palavras: map.get("substituto_palavras") ?? DEFAULT_CONFIG.substituto_palavras,
    bloquear_sem_imagem: map.has("bloquear_sem_imagem") ? map.get("bloquear_sem_imagem") === "true" : DEFAULT_CONFIG.bloquear_sem_imagem,
    limite_diario: numeroSalvo(map.get("limite_diario"), DEFAULT_CONFIG.limite_diario),
    intervalo_segundos: intervaloMin,
    intervalo_max_segundos: Math.max(intervaloMin, numeroSalvo(map.get("intervalo_max_segundos"), intervaloMin)),
    revezar_grupos: map.get("revezar_grupos") === "true",
    janela_dedup_horas: numeroSalvo(map.get("janela_dedup_horas"), DEFAULT_CONFIG.janela_dedup_horas),
    expirar_ofertas_horas: numeroSalvo(map.get("expirar_ofertas_horas"), DEFAULT_CONFIG.expirar_ofertas_horas),
    horario_inicio: map.get("horario_inicio") ?? DEFAULT_CONFIG.horario_inicio,
    horario_fim: map.get("horario_fim") ?? DEFAULT_CONFIG.horario_fim,
    nome_vitrine: map.get("nome_vitrine") ?? DEFAULT_CONFIG.nome_vitrine,
    subtitulo_vitrine: map.get("subtitulo_vitrine") ?? DEFAULT_CONFIG.subtitulo_vitrine,
    arroba_marca: map.get("arroba_marca") ?? DEFAULT_CONFIG.arroba_marca,
    logo_data_url: map.get("logo_data_url") ?? DEFAULT_CONFIG.logo_data_url,
    awin_api_token: map.get("awin_api_token") ?? DEFAULT_CONFIG.awin_api_token,
    link_grupo: map.get("link_grupo") ?? DEFAULT_CONFIG.link_grupo,
    hashtags_feed: map.get("hashtags_feed") ?? DEFAULT_CONFIG.hashtags_feed,
  };
}

/** Endereco da logo com a versao dela: embutida, ia inteira dentro de cada tela aberta. */
export function enderecoDaLogo(logo: string): string {
  return logo.startsWith("data:") ? `/logo?v=${crypto.createHash("sha1").update(logo).digest("hex").slice(0, 12)}` : logo;
}

/** Numero valido dentro da faixa; lixo (texto, NaN, negativo) mantem o valor atual. */
function numeroNaFaixa(v: unknown, atual: number, min: number, max: number): number {
  if (v === undefined || v === null || v === "") return atual;
  const n = Number(v);
  if (!Number.isFinite(n)) return atual;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function horarioValido(v: unknown, atual: string): string {
  if (typeof v !== "string") return atual;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return atual;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

/** Link https (ou vazio, para tirar); qualquer outra coisa mantem o salvo. */
function linkValido(v: unknown, atual: string): string {
  if (typeof v !== "string") return atual;
  const t = v.trim();
  if (!t) return "";
  try {
    return new URL(t).protocol === "https:" && t.length <= 300 ? t : atual;
  } catch {
    return atual;
  }
}

export function salvarConfigOperacao(parcial: Partial<ConfigOperacao>): ConfigOperacao {
  const db = getDb();
  const atual = getConfigOperacao();
  const p = (parcial || {}) as Record<string, unknown>;
  const texto = (k: keyof ConfigOperacao) => (typeof p[k] === "string" ? (p[k] as string) : (atual[k] as string));
  const intervaloMin = numeroNaFaixa(p.intervalo_segundos, atual.intervalo_segundos, 0, 86_400);
  // Chamadores antigos que só ajustam um intervalo fixo continuam ajustando os dois limites.
  const maximoPadrao = atual.intervalo_segundos === atual.intervalo_max_segundos
    ? intervaloMin
    : atual.intervalo_max_segundos;
  // So as chaves da configuracao (nada de gravar auth_secret ou outra chave interna pelo PATCH)
  const proximo: ConfigOperacao = {
    modo_teste: p.modo_teste === undefined ? atual.modo_teste : p.modo_teste === true || p.modo_teste === "true",
    palavras_bloqueadas: texto("palavras_bloqueadas"),
    substituto_palavras: texto("substituto_palavras"),
    bloquear_sem_imagem: p.bloquear_sem_imagem === undefined ? atual.bloquear_sem_imagem : p.bloquear_sem_imagem === true || p.bloquear_sem_imagem === "true",
    limite_diario: numeroNaFaixa(p.limite_diario, atual.limite_diario, 0, 100_000),
    intervalo_segundos: intervaloMin,
    // Maximo menor que o minimo vira o minimo (intervalo fixo)
    intervalo_max_segundos: Math.max(intervaloMin, numeroNaFaixa(p.intervalo_max_segundos, maximoPadrao, 0, 86_400)),
    revezar_grupos: p.revezar_grupos === undefined ? atual.revezar_grupos : p.revezar_grupos === true || p.revezar_grupos === "true",
    janela_dedup_horas: numeroNaFaixa(p.janela_dedup_horas, atual.janela_dedup_horas, 0, 24 * 90),
    expirar_ofertas_horas: numeroNaFaixa(p.expirar_ofertas_horas, atual.expirar_ofertas_horas, 0, 24 * 90),
    horario_inicio: horarioValido(p.horario_inicio, atual.horario_inicio),
    horario_fim: horarioValido(p.horario_fim, atual.horario_fim),
    nome_vitrine: texto("nome_vitrine"),
    subtitulo_vitrine: texto("subtitulo_vitrine"),
    arroba_marca: texto("arroba_marca"),
    logo_data_url: texto("logo_data_url"),
    awin_api_token: texto("awin_api_token"),
    link_grupo: linkValido(p.link_grupo, atual.link_grupo),
    hashtags_feed: typeof p.hashtags_feed === "string" ? p.hashtags_feed.slice(0, 500) : atual.hashtags_feed,
  };
  const stmt = db.prepare(
    "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
  );
  for (const [k, v] of Object.entries(proximo)) {
    stmt.run(k, String(v));
  }
  return proximo;
}

let ultimaExpiracao = 0;

export function expirarOfertasAntigas(): number {
  // As telas chamam a cada poucos segundos: uma vez por minuto basta
  if (Date.now() - ultimaExpiracao < 60_000) return 0;
  ultimaExpiracao = Date.now();
  const cfg = getConfigOperacao();
  const horas = Number(cfg.expirar_ofertas_horas) || 0;
  if (horas <= 0) return 0;
  const db = getDb();
  const limiteIso = new Date(Date.now() - horas * 3600 * 1000).toISOString();
  const r = db
    .prepare(
      "UPDATE ofertas SET status = 'descartada' WHERE status IN ('nova', 'aprovada') AND criado_em < ?"
    )
    .run(limiteIso);
  // Remove definitivamente descartadas com mais de 7 dias para manter o banco leve
  const seteDias = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  db.prepare("DELETE FROM ofertas WHERE id IN (SELECT id FROM ofertas WHERE status = 'descartada' AND criado_em < ? LIMIT 300)").run(seteDias);
  return Number(r.changes || 0);
}

/**
 * Instalacao limpa: tira os dados de demonstracao antigos (ofertas, envios e
 * conexao ficticia) e junta fontes repetidas (mesma URL) numa so.
 */
function limparDemosEDuplicadas(db: DatabaseSync) {
  try {
    db.prepare("DELETE FROM envios WHERE id LIKE 'env_demo%' OR oferta_id IN (SELECT id FROM ofertas WHERE exemplo = 1)").run();
    db.prepare("DELETE FROM ofertas WHERE exemplo = 1 OR id LIKE 'ofr_demo%'").run();
    db.prepare("DELETE FROM conexoes WHERE id = 'cnx_telegram_demo' AND (token IS NULL OR token = '')").run();
    db.prepare(
      "UPDATE marcas SET amazon_tag = CASE WHEN amazon_tag = 'suatag-20' THEN '' ELSE amazon_tag END, shopee_id = CASE WHEN shopee_id = 'seu_id_shopee' THEN '' ELSE shopee_id END, mercadolivre_tag = CASE WHEN mercadolivre_tag = 'sua_tag_ml' THEN '' ELSE mercadolivre_tag END"
    ).run();

    const fontes = db
      .prepare("SELECT id, url, ativa FROM fontes WHERE url != '' ORDER BY criado_em ASC, id ASC")
      .all() as Array<{ id: string; url: string; ativa: number }>;
    const manter = new Map<string, { id: string; ativa: number }>();
    for (const f of fontes) {
      const chave = normalizarUrlFonte(f.url);
      const ficou = manter.get(chave);
      if (!ficou) {
        manter.set(chave, { id: f.id, ativa: f.ativa });
        continue;
      }
      db.prepare("UPDATE ofertas SET fonte_id = ? WHERE fonte_id = ?").run(ficou.id, f.id);
      if (f.ativa === 1 && ficou.ativa !== 1) {
        db.prepare("UPDATE fontes SET ativa = 1 WHERE id = ?").run(ficou.id);
        ficou.ativa = 1;
      }
      db.prepare("DELETE FROM fontes WHERE id = ?").run(f.id);
    }
  } catch {
    /* banco antigo sem alguma coluna: segue */
  }
}

/** Mesma fonte = mesma URL, ignorando http/https, www, barra final e maiusculas. */
export function normalizarUrlFonte(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

function seedInitialData(db: DatabaseSync) {
  // Migra feed antigo do Gatry (hoje SPA sem XML) para Promobit real em bancos existentes
  try {
    db.prepare(
      "UPDATE fontes SET nome = 'Promobit · Ofertas & Cupons ao vivo', url = 'https://www.promobit.com.br/', intervalo_min = 10, ativa = 1 WHERE url LIKE '%gatry.com/feed%'"
    ).run();
    const temPromobitCupons = db
      .prepare("SELECT id FROM fontes WHERE url LIKE '%promobit.com.br/cupons%' LIMIT 1")
      .get() as { id: string } | undefined;
    const marca = db
      .prepare("SELECT id FROM marcas ORDER BY criado_em ASC LIMIT 1")
      .get() as { id: string } | undefined;
    if (!temPromobitCupons && marca?.id) {
      db.prepare(
        "INSERT INTO fontes (id, nome, tipo, url, loja_padrao, marca_id, ativa, intervalo_min, ultima_coleta, total_coletadas, criado_em) VALUES (?, ?, 'rss', ?, 'outra', ?, 1, 15, NULL, 0, ?)"
      ).run(
        "fnt_promobit_cupons",
        "Promobit · Central de Cupons",
        "https://www.promobit.com.br/cupons/",
        marca.id,
        new Date().toISOString()
      );
    }
  } catch {
    /* ignora */
  }

  const count = db.prepare("SELECT COUNT(*) as total FROM marcas").get() as { total: number };
  if (count.total > 0) return;

  const agora = new Date().toISOString();
  const marcaPrincipalId = "mrc_principal";
  const templatePadrao = [
    "*{{titulo}}*",
    "",
    "{{bloco_preco}}",
    "{{bloco_cupom}}",
    "Loja: {{loja}}",
    "Pegar oferta: {{link}}",
  ].join("\n");

  db.prepare(`
    INSERT INTO marcas (
      id, nome, slug, nichos, palavras_bloqueadas, preco_min, preco_max,
      amazon_tag, shopee_id, mercadolivre_tag, aliexpress_id, awin_id,
      template_mensagem, ativa, criado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    marcaPrincipalId,
    "Achados Tech & Casa",
    "achados-tech",
    "ssd, fone, monitor, cafeteira, airfryer, teclado, mouse, notebook, carregador",
    "usado, recondicionado, peca de reposicao",
    20,
    5000,
    "",
    "",
    "",
    "",
    "",
    templatePadrao,
    1,
    agora
  );

  // Fontes iniciais prontas para testar
  const fontesStmt = db.prepare(`
    INSERT INTO fontes (id, nome, tipo, url, loja_padrao, marca_id, ativa, intervalo_min, ultima_coleta, total_coletadas, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  fontesStmt.run(
    "fnt_promobit",
    "Promobit · Ofertas & Cupons ao vivo",
    "rss",
    "https://www.promobit.com.br/",
    "outra",
    marcaPrincipalId,
    1,
    10,
    null,
    0,
    agora
  );

  fontesStmt.run(
    "fnt_manual",
    "Cola Rapida / Espelhamento",
    "espelho",
    "",
    "outra",
    marcaPrincipalId,
    1,
    5,
    null,
    0,
    agora
  );

  // Salvar config padrao
  const cfgStmt = db.prepare("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES (?, ?)");
  for (const [k, v] of Object.entries(DEFAULT_CONFIG)) {
    cfgStmt.run(k, String(v));
  }
}

/** Um valor solto da tabela de configuracoes. */
export function lerChave(chave: string): string | undefined {
  return (getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined)?.valor;
}

export function gravarChave(chave: string, valor: string) {
  getDb().prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(chave, valor);
}
