import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { lerBusca, semEnfeite, tituloAtende } from "./busca";
import { comPais, mesmoTelefone } from "./comandos";
import { gerarId, type Marca, type Oferta } from "./db";
import type { CrmContato } from "./db-v3";
import { emModoTeste, motivoBloqueioLink } from "./disparador";
import { ehWebm, webmParaOgg } from "./ogg";
import { getDbQuebra } from "./quebra";
import { ErroZap, pedirAoZap } from "./zap";

/**
 * Conversas uma a uma do WhatsApp, guardadas so neste computador e so depois que a pessoa liga a tela.
 * O que chega vem do servico local; o que sai passa por ele.
 */

export type TipoMensagem = "texto" | "imagem" | "video" | "audio" | "figurinha" | "documento" | "vista_unica" | "celular";
export type Entrega = "" | "enviada" | "entregue" | "lida" | "falhou";

export interface Conversa {
  id: string;
  instancia: string;
  jid: string;
  telefone: string;
  nome: string;
  foto: string;
  recado: string;
  comercial: string;
  verificado: number;
  nao_lidas: number;
  fixada: number;
  arquivada: number;
  bloqueada: number;
  ultima_em: string;
}
export interface Mensagem {
  id: string;
  minha: number;
  tipo: TipoMensagem;
  texto: string;
  arquivo: string;
  cita_id: string;
  cita_texto: string;
  cita_minha: number;
  reacao_eu: string;
  reacao_eles: string;
  entrega: Entrega;
  /** Saiu sozinha: resposta automatica ou de comando. */
  robo: number;
  editada: number;
  apagada: number;
  favorita: number;
  em: string;
}
export type NaLista = Conversa & { previa: Pick<Mensagem, "minha" | "tipo" | "texto" | "entrega" | "apagada"> | null };
export interface Presenca {
  estado: "online" | "digitando" | "gravando" | "";
  visto: string;
  em: number;
}

let pronta: unknown = null;
export function getDbConversas() {
  const db = getDbQuebra();
  if (pronta === db) return db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversas (
      id TEXT PRIMARY KEY,
      instancia TEXT NOT NULL,
      jid TEXT NOT NULL,
      telefone TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL DEFAULT '',
      foto TEXT NOT NULL DEFAULT '',
      recado TEXT NOT NULL DEFAULT '',
      comercial TEXT NOT NULL DEFAULT '',
      verificado INTEGER NOT NULL DEFAULT 0,
      perfil_proximo TEXT NOT NULL DEFAULT '',
      nao_lidas INTEGER NOT NULL DEFAULT 0,
      fixada INTEGER NOT NULL DEFAULT 0,
      arquivada INTEGER NOT NULL DEFAULT 0,
      bloqueada INTEGER NOT NULL DEFAULT 0,
      ultima_em TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_conversas_jid ON conversas(instancia, jid);
    CREATE INDEX IF NOT EXISTS idx_conversas_fone ON conversas(instancia, telefone);
    CREATE TABLE IF NOT EXISTS mensagens (
      conversa TEXT NOT NULL,
      id TEXT NOT NULL,
      minha INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      texto TEXT NOT NULL DEFAULT '',
      arquivo TEXT NOT NULL DEFAULT '',
      cita_id TEXT NOT NULL DEFAULT '',
      cita_texto TEXT NOT NULL DEFAULT '',
      cita_minha INTEGER NOT NULL DEFAULT 0,
      reacao_eu TEXT NOT NULL DEFAULT '',
      reacao_eles TEXT NOT NULL DEFAULT '',
      entrega TEXT NOT NULL DEFAULT '',
      editada INTEGER NOT NULL DEFAULT 0,
      apagada INTEGER NOT NULL DEFAULT 0,
      favorita INTEGER NOT NULL DEFAULT 0,
      lida INTEGER NOT NULL DEFAULT 0,
      em TEXT NOT NULL,
      PRIMARY KEY (conversa, id)
    );
    CREATE INDEX IF NOT EXISTS idx_mensagens_em ON mensagens(conversa, em);
    CREATE TABLE IF NOT EXISTS grupos_foto (jid TEXT PRIMARY KEY, foto TEXT NOT NULL DEFAULT '', proximo TEXT NOT NULL DEFAULT '');
  `);
  if (!(db.prepare("PRAGMA table_info(mensagens)").all() as Array<{ name: string }>).some((c) => c.name === "robo")) db.exec("ALTER TABLE mensagens ADD COLUMN robo INTEGER NOT NULL DEFAULT 0");
  pronta = db;
  return db;
}

// ---------- Ligar e desligar ----------

/** Quando a tela foi ligada, ou "" se esta desligada. Mensagem de antes disso nao e guardada. */
export function conversasLigadas(): string {
  return (getDbConversas().prepare("SELECT valor FROM configuracoes WHERE chave = 'conversas_desde'").get() as { valor: string } | undefined)?.valor || "";
}
export function ligarConversas(sim: boolean) {
  getDbConversas()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES ('conversas_desde', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(sim ? conversasLigadas() || new Date().toISOString() : "");
}

export const pastaConversas = () => path.join(process.env.PEGA_DADOS_DIR?.trim() || path.join(process.cwd(), "dados"), "conversas");
export const NOME_ARQUIVO = /^(foto-)?[0-9a-f]{32}\.[a-z0-9]{2,4}$/;
function apagarArquivo(nome: string) {
  if (NOME_ARQUIVO.test(nome)) fs.rmSync(path.join(pastaConversas(), nome), { force: true });
}
function guardarArquivo(nome: string, dados: Uint8Array) {
  fs.mkdirSync(pastaConversas(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(pastaConversas(), nome), dados, { mode: 0o600 });
}

export function apagarConversa(id: string) {
  const db = getDbConversas();
  const c = pegar(id);
  for (const m of db.prepare("SELECT arquivo FROM mensagens WHERE conversa = ? AND arquivo != ''").all(id) as Array<{ arquivo: string }>) apagarArquivo(m.arquivo);
  apagarArquivo(c.foto);
  db.prepare("DELETE FROM mensagens WHERE conversa = ?").run(id);
  db.prepare("DELETE FROM conversas WHERE id = ?").run(id);
}
export function apagarTudo() {
  for (const c of getDbConversas().prepare("SELECT id FROM conversas").all() as Array<{ id: string }>) apagarConversa(c.id);
}

// ---------- Achar ----------

export function pegar(id: string): Conversa {
  const c = getDbConversas().prepare("SELECT * FROM conversas WHERE id = ?").get(id) as Conversa | undefined;
  if (!c) throw new ErroZap("Essa conversa não existe mais.");
  return c;
}
/** A mesma pessoa pode chegar pelo numero ou pelo codigo interno do WhatsApp (@lid). */
function achar(instancia: string, jid: string, telefone = jid.endsWith("@s.whatsapp.net") ? jid.split("@")[0] : ""): Conversa | undefined {
  return getDbConversas()
    .prepare("SELECT * FROM conversas WHERE instancia = ? AND (jid = ? OR (? != '' AND telefone = ?)) ORDER BY jid = ? DESC LIMIT 1")
    .get(instancia, jid, telefone, telefone, jid) as Conversa | undefined;
}
export const conversaDo = (e: EventoZap) => achar(e.instancia || "", e.jid || "", e.telefone);
function criar(instancia: string, jid: string, telefone: string, nome: string, em: string): string {
  const id = gerarId("cnv");
  getDbConversas()
    .prepare("INSERT INTO conversas (id, instancia, jid, telefone, nome, ultima_em) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, instancia, jid, telefone, nome, em);
  return id;
}

// ---------- Chegou do WhatsApp ----------

export interface EventoZap {
  evento?: string;
  oque?: string;
  instancia?: string;
  id?: string;
  jid?: string;
  jids?: string[];
  telefone?: string;
  eu?: boolean;
  minha?: boolean;
  nome?: string;
  tipo?: string;
  texto?: string;
  cita?: { id: string; texto: string; minha: boolean } | null;
  em?: string;
  arquivo?: string;
  emoji?: string;
  entrega?: string;
  estado?: string;
  visto?: string;
}
const TIPOS = new Set(["texto", "imagem", "video", "audio", "figurinha", "documento", "vista_unica", "celular"]);
const COM_ARQUIVO = new Set(["imagem", "video", "audio", "figurinha", "documento"]);
const ORDEM: Entrega[] = ["", "enviada", "entregue", "lida"];

/** robo: 0 = pessoa, 1 = resposta automatica, 2 = continuacao dela. */
export function receberMensagem(e: EventoZap, robo: 0 | 1 | 2 = 0): { quer_arquivo: boolean } {
  const nada = { quer_arquivo: false };
  const desde = conversasLigadas();
  const { instancia = "", id = "", jid = "", tipo = "", telefone = "" } = e;
  const em = e.em && Number.isFinite(Date.parse(e.em)) ? new Date(Math.min(Date.parse(e.em), Date.now())).toISOString() : new Date().toISOString();
  if (!desde || em < desde.slice(0, 19) || !id || !jid || !TIPOS.has(tipo)) return nada;
  const db = getDbConversas();
  const nome = (e.nome || "").trim().slice(0, 120);
  const c = achar(instancia, jid, telefone);
  const conversa = c?.id ?? criar(instancia, jid, telefone, nome, em);
  // Chegou antes como "so abre no celular" e agora abriu: nao conta de novo como nao lida
  const nova = !db.prepare("SELECT 1 FROM mensagens WHERE conversa = ? AND id = ?").get(conversa, id);
  const r = db
    .prepare(
      `INSERT INTO mensagens (conversa, id, minha, tipo, texto, cita_id, cita_texto, cita_minha, entrega, robo, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(conversa, id) DO UPDATE SET tipo = excluded.tipo, texto = excluded.texto WHERE mensagens.tipo = 'celular' AND excluded.tipo != 'celular'`
    )
    .run(conversa, id, Number(Boolean(e.minha)), tipo, (e.texto || "").slice(0, 65_000), e.cita?.id || "", (e.cita?.texto || "").slice(0, 300), Number(Boolean(e.cita?.minha)), e.minha ? "enviada" : "", robo, em);
  if (!r.changes) return nada;
  db.prepare(
    `UPDATE conversas SET jid = ?, telefone = CASE WHEN ? != '' THEN ? ELSE telefone END, nome = CASE WHEN ? != '' THEN ? ELSE nome END,
       nao_lidas = CASE WHEN ? THEN 0 ELSE nao_lidas + ? END, ultima_em = MAX(ultima_em, ?) WHERE id = ?`
  ).run(jid, telefone, telefone, nome, nome, Number(Boolean(e.minha) && !robo), Number(nova && !robo), em, conversa);
  return { quer_arquivo: COM_ARQUIVO.has(tipo) };
}

export function receberMudanca(e: EventoZap) {
  const c = conversasLigadas() ? achar(e.instancia || "", e.jid || "") : undefined;
  if (!c || !e.id) return;
  const db = getDbConversas();
  const minha = Number(Boolean(e.minha));
  if (e.evento === "arquivo") {
    if (NOME_ARQUIVO.test(e.arquivo || "")) db.prepare("UPDATE mensagens SET arquivo = ? WHERE conversa = ? AND id = ? AND apagada = 0").run(e.arquivo!, c.id, e.id);
  } else if (e.oque === "reacao") {
    db.prepare(`UPDATE mensagens SET ${minha ? "reacao_eu" : "reacao_eles"} = ? WHERE conversa = ? AND id = ?`).run((e.emoji || "").slice(0, 16), c.id, e.id);
  } else if (e.oque === "edicao") {
    // So quem escreveu edita ou apaga: mensagem da outra pessoa nunca muda a sua
    db.prepare("UPDATE mensagens SET texto = ?, editada = 1 WHERE conversa = ? AND id = ? AND minha = ? AND apagada = 0").run((e.texto || "").slice(0, 65_000), c.id, e.id, minha);
  } else if (e.oque === "apagada") marcarApagada(c.id, e.id, minha);
  else if (e.oque === "entrega") {
    const novo = e.entrega as Entrega;
    const m = db.prepare("SELECT entrega FROM mensagens WHERE conversa = ? AND id = ? AND minha = 1").get(c.id, e.id) as { entrega: Entrega } | undefined;
    if (m && (novo === "falhou" ? m.entrega === "enviada" : ORDEM.indexOf(novo) > ORDEM.indexOf(m.entrega))) {
      db.prepare("UPDATE mensagens SET entrega = ? WHERE conversa = ? AND id = ?").run(novo, c.id, e.id);
    }
  }
}
function marcarApagada(conversa: string, id: string, minha: number) {
  const db = getDbConversas();
  const m = db.prepare("SELECT arquivo FROM mensagens WHERE conversa = ? AND id = ? AND minha = ?").get(conversa, id, minha) as { arquivo: string } | undefined;
  if (!m) return;
  apagarArquivo(m.arquivo);
  db.prepare("UPDATE mensagens SET apagada = 1, texto = '', arquivo = '' WHERE conversa = ? AND id = ?").run(conversa, id);
}

// ---------- Quem esta digitando (so na memoria) ----------

const memoria = globalThis as typeof globalThis & { __pegaPresencas?: { versao: number; de: Map<string, Presenca> } };
const presencas = () => (memoria.__pegaPresencas ??= { versao: 0, de: new Map() });
export const versaoDasPresencas = () => presencas().versao;
export function receberPresenca(e: EventoZap) {
  const p = presencas();
  const estado = (["online", "digitando", "gravando"] as const).find((x) => x === e.estado) ?? "";
  for (const jid of (e.jids || []).slice(0, 2)) {
    p.de.delete(jid);
    p.de.set(jid, { estado, visto: e.visto || "", em: Date.now() });
  }
  while (p.de.size > 500) p.de.delete(p.de.keys().next().value!);
  p.versao++;
}
function presencaDe(c: Conversa): Presenca | null {
  const { de } = presencas();
  return de.get(c.jid) ?? (c.telefone && de.get(`${c.telefone}@s.whatsapp.net`)) ?? null;
}

// ---------- O que a tela mostra ----------

export function lerTelaConversas(busca: string, arquivadas: boolean, aberta: string, limite: number) {
  const db = getDbConversas();
  const ligada = Boolean(conversasLigadas());
  const q = busca.trim().toLowerCase();
  const numeros = q.replace(/\D/g, "");
  const parte = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const linhas = db
    .prepare(
      `SELECT * FROM conversas c WHERE ${q ? "(LOWER(nome || ' ' || comercial) LIKE ? ESCAPE '\\' OR (? != '' AND telefone LIKE ?) OR EXISTS (SELECT 1 FROM mensagens m WHERE m.conversa = c.id AND LOWER(m.texto) LIKE ? ESCAPE '\\'))" : "arquivada = ?"}
       ORDER BY fixada DESC, ultima_em DESC LIMIT 200`
    )
    .all(...(q ? [parte, numeros.length > 3 ? numeros : "", `%${numeros}%`, parte] : [Number(arquivadas)])) as unknown as Conversa[];
  const ultima = db.prepare("SELECT minha, tipo, texto, entrega, apagada FROM mensagens WHERE conversa = ? ORDER BY em DESC, rowid DESC LIMIT 1");
  const lista: NaLista[] = linhas.map((c) => {
    const m = ultima.get(c.id) as unknown as NaLista["previa"] | undefined;
    return { ...c, previa: m ? { ...m, texto: m.texto.slice(0, 160) } : null };
  });
  const c = aberta ? (db.prepare("SELECT * FROM conversas WHERE id = ?").get(aberta) as Conversa | undefined) : undefined;
  return {
    ligada,
    modo_teste: emModoTeste(),
    arquivadas: (db.prepare("SELECT COUNT(*) AS n FROM conversas WHERE arquivada = 1").get() as { n: number }).n,
    lista,
    presencas: Object.fromEntries(linhas.map((l) => [l.id, presencaDe(l)]).filter(([, p]) => p)) as Record<string, Presenca>,
    aberta: c ? { ...lerConversa(c, limite), presenca: presencaDe(c) } : null,
  };
}
export type TelaConversas = ReturnType<typeof lerTelaConversas>;
export type ConversaAberta = NonNullable<TelaConversas["aberta"]>;

function lerConversa(c: Conversa, limite: number) {
  const db = getDbConversas();
  const ultimas = db.prepare("SELECT * FROM mensagens WHERE conversa = ? ORDER BY em DESC, rowid DESC LIMIT ?").all(c.id, limite + 1) as unknown as Mensagem[];
  return { conversa: { ...c }, mensagens: ultimas.slice(0, limite).reverse().map((m) => ({ ...m })), mais: ultimas.length > limite, pedido: pedidoDe(c.telefone) };
}

export const lerParaRascunho = (id: string) => lerConversa(pegar(id), 30);

/** O que essa pessoa pediu na tela Pedidos, com as ofertas que servem. */
export function pedidoDe(telefone: string) {
  if (!telefone) return null;
  const db = getDbConversas();
  const c = (db.prepare("SELECT * FROM crm_contatos WHERE desejo_produto != '' ORDER BY criado_em DESC").all() as unknown as CrmContato[]).find((x) => mesmoTelefone(x.telefone, telefone));
  if (!c) return null;
  return { id: c.id, produto: c.desejo_produto, teto: c.desejo_preco_max, status: c.status, ofertas: ofertasPara(c.desejo_produto, c.desejo_preco_max, 3) };
}
export type OfertaCurta = Pick<Oferta, "id" | "titulo" | "loja" | "preco" | "cupom" | "imagem_url" | "url_afiliado" | "url_original">;
/** Ofertas que passaram na Sala de quebra e batem com o que a pessoa quer, da mais barata para a mais cara. */
export function ofertasPara(texto: string, teto: number, quantas: number): OfertaCurta[] {
  const b = lerBusca(texto);
  if (!b.palavras.length) return [];
  const maximo = teto || b.teto;
  return semRepetir(
    getDbConversas()
      .prepare(
        `${PASSARAM} ${b.palavras.map(() => "AND LOWER(o.titulo) LIKE ?").join(" ")} ${maximo ? "AND o.preco > 0 AND o.preco <= ?" : ""} ORDER BY o.preco = 0, o.preco LIMIT ?`
      )
      .all(...b.palavras.map((p) => `%${p}%`), ...(maximo ? [maximo] : []), quantas * 12),
    quantas
  );
}
/** Pedido escrito por outra pessoa. */
export function ofertasPedidas(texto: string, quantas: number): OfertaCurta[] {
  const { teto } = lerBusca(texto);
  const todas = getDbConversas().prepare(`${PASSARAM} ${teto ? "AND o.preco > 0 AND o.preco <= ?" : ""} ORDER BY o.preco = 0, o.preco`).all(...(teto ? [teto] : []));
  return semRepetir(todas.filter((o) => tituloAtende(String(o.titulo), texto)), quantas);
}
/** Para a IA escolher: as que tem mais palavras em comum com o que a pessoa escreveu. */
export function ofertasParecidas(texto: string, quantas: number): OfertaCurta[] {
  const comecos = [...new Set(semEnfeite(texto).split(" "))].filter((p) => p.length > 3).slice(0, 20).map((p) => ` ${p.replace(/s$/, "")}`);
  if (!comecos.length) return [];
  const linhas = (getDbConversas().prepare(`${PASSARAM} ORDER BY o.criado_em DESC LIMIT 2000`).all() as Array<{ titulo: string }>)
    .map((o) => ({ o, n: comecos.filter((p) => ` ${semEnfeite(o.titulo)}`.includes(p)).length }))
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n);
  return semRepetir(linhas.map((x) => x.o), quantas);
}
/** As ultimas que passaram. */
export const ofertasRecentes = (quantas: number) => semRepetir(getDbConversas().prepare(`${PASSARAM} ORDER BY o.criado_em DESC LIMIT ?`).all(quantas * 12), quantas);

const PASSARAM = `SELECT o.id, o.titulo, o.loja, o.preco, o.cupom, o.imagem_url, o.url_afiliado, o.url_original FROM ofertas o
  WHERE o.exemplo = 0 AND o.status != 'descartada' AND NOT EXISTS (SELECT 1 FROM quebra q WHERE q.oferta_id = o.id AND q.passa IS NOT 1)`;
/** So link com a tag da pessoa. A mesma oferta chega por varias fontes: fica so a primeira. */
function semRepetir(linhas: unknown[], quantas: number): OfertaCurta[] {
  const marca = getDbConversas().prepare("SELECT * FROM marcas ORDER BY criado_em LIMIT 1").get() as Marca | undefined;
  const vistas = new Set<string>();
  return (linhas as OfertaCurta[]).filter((o) => !motivoBloqueioLink(o, marca) && !vistas.has(o.titulo) && vistas.add(o.titulo)).slice(0, quantas).map((o) => ({ ...o }));
}

export function lerFicha(id: string) {
  const db = getDbConversas();
  const midias = db
    .prepare("SELECT id, tipo, texto, arquivo, em FROM mensagens WHERE conversa = ? AND arquivo != '' AND tipo IN ('imagem', 'video', 'documento') ORDER BY em DESC LIMIT 60")
    .all(id) as Array<Pick<Mensagem, "id" | "tipo" | "texto" | "arquivo" | "em">>;
  const favoritas = db.prepare("SELECT id, minha, tipo, texto, em FROM mensagens WHERE conversa = ? AND favorita = 1 ORDER BY em DESC LIMIT 60").all(id) as Array<Pick<Mensagem, "id" | "minha" | "tipo" | "texto" | "em">>;
  const n = db.prepare("SELECT COALESCE(SUM(minha), 0) AS suas, COALESCE(SUM(minha = 0), 0) AS dela, MIN(em) AS desde FROM mensagens WHERE conversa = ?").get(id) as { suas: number; dela: number; desde: string | null };
  return { midias, favoritas, ...n };
}
export type Ficha = ReturnType<typeof lerFicha>;

export function totalNaoLidas(): number {
  return conversasLigadas() ? (getDbConversas().prepare("SELECT COUNT(*) AS n FROM conversas WHERE nao_lidas > 0 AND arquivada = 0 AND bloqueada = 0").get() as { n: number }).n : 0;
}

export function marcarConversa(id: string, m: { fixada?: boolean; arquivada?: boolean; nao_lida?: boolean }) {
  const db = getDbConversas();
  if (m.fixada !== undefined) db.prepare("UPDATE conversas SET fixada = ? WHERE id = ?").run(Number(m.fixada), id);
  if (m.arquivada !== undefined) db.prepare("UPDATE conversas SET arquivada = ?, fixada = CASE WHEN ? THEN 0 ELSE fixada END WHERE id = ?").run(Number(m.arquivada), Number(m.arquivada), id);
  if (m.nao_lida !== undefined) db.prepare("UPDATE conversas SET nao_lidas = CASE WHEN ? THEN MAX(nao_lidas, 1) ELSE 0 END WHERE id = ?").run(Number(m.nao_lida), id);
}
export function favoritar(id: string, mensagem: string, sim: boolean) {
  getDbConversas().prepare("UPDATE mensagens SET favorita = ? WHERE conversa = ? AND id = ?").run(Number(sim), id, mensagem);
}
export function apagarSoDaqui(id: string, mensagem: string) {
  const db = getDbConversas();
  const m = db.prepare("SELECT arquivo FROM mensagens WHERE conversa = ? AND id = ?").get(id, mensagem) as { arquivo: string } | undefined;
  if (m) apagarArquivo(m.arquivo);
  db.prepare("DELETE FROM mensagens WHERE conversa = ? AND id = ?").run(id, mensagem);
}

// ---------- Mandar ----------

function semTeste() {
  if (emModoTeste()) throw new ErroZap("O modo teste está ligado: nada sai. Desligue o modo teste para conversar.");
}
const destino = (c: Conversa) => ({ instancia: c.instancia, jid: c.jid });
function mensagemDe(conversa: string, id: string): Mensagem {
  const m = getDbConversas().prepare("SELECT * FROM mensagens WHERE conversa = ? AND id = ?").get(conversa, id) as Mensagem | undefined;
  if (!m || m.apagada) throw new ErroZap("Essa mensagem não existe mais.");
  return m;
}
const NOMES: Partial<Record<TipoMensagem, string>> = { imagem: "Foto", video: "Vídeo", audio: "Áudio", figurinha: "Figurinha", documento: "Documento" };

async function mandar(c: Conversa, rota: string, corpo: Record<string, unknown>, guardar: { tipo: TipoMensagem; texto: string; arquivo?: { ext: string; dados: Uint8Array } }, citar?: string) {
  semTeste();
  const m = citar ? mensagemDe(c.id, citar) : null;
  const cita = m ? { id: m.id, texto: (m.texto || NOMES[m.tipo] || "Mensagem").slice(0, 300), minha: Boolean(m.minha) } : null;
  const r = await pedirAoZap<{ id: string }>(rota, { ...destino(c), ...corpo, cita });
  const em = new Date().toISOString();
  let arquivo = "";
  if (guardar.arquivo) {
    arquivo = `${randomBytes(16).toString("hex")}.${guardar.arquivo.ext}`;
    guardarArquivo(arquivo, guardar.arquivo.dados);
  }
  const db = getDbConversas();
  db.prepare(
    "INSERT OR IGNORE INTO mensagens (conversa, id, minha, tipo, texto, arquivo, cita_id, cita_texto, cita_minha, entrega, em) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, 'enviada', ?)"
  ).run(c.id, r.id, guardar.tipo, guardar.texto, arquivo, cita?.id || "", cita?.texto || "", Number(Boolean(cita?.minha)), em);
  db.prepare("UPDATE conversas SET ultima_em = ?, nao_lidas = 0 WHERE id = ?").run(em, c.id);
}

export async function mandarTexto(id: string, texto: string, citar?: string) {
  if (!texto) throw new ErroZap("Escreva a mensagem.");
  await mandar(pegar(id), "/responder", { texto }, { tipo: "texto", texto }, citar);
}

const MAX = 20_000_000;
function bytes(base64: string): Buffer {
  const b = Buffer.from(base64, "base64");
  if (!b.length) throw new ErroZap("O arquivo chegou vazio.");
  if (b.length > MAX) throw new ErroZap("O arquivo pode ter até 20 MB.");
  return b;
}
export async function mandarAudio(id: string, base64: string, mime: string, citar?: string) {
  let dados: Uint8Array = bytes(base64);
  let tipo = mime.split(";")[0];
  // Chrome grava em WebM: o som e o mesmo, so troca a caixa para o WhatsApp tocar como nota de voz
  if (ehWebm(dados)) {
    try {
      dados = webmParaOgg(dados);
    } catch {
      throw new ErroZap("A gravação saiu sem som. Confira o microfone e grave de novo.");
    }
    tipo = "audio/ogg";
  }
  const ext = tipo === "audio/ogg" ? "ogg" : "m4a";
  await mandar(pegar(id), "/enviar-audio", { base64: Buffer.from(dados).toString("base64"), mime: tipo }, { tipo: "audio", texto: "", arquivo: { ext, dados } }, citar);
}
const EXTENSAO: Record<string, [TipoMensagem, string]> = { "image/jpeg": ["imagem", "jpg"], "image/png": ["imagem", "png"], "image/webp": ["imagem", "webp"], "video/mp4": ["video", "mp4"], "application/pdf": ["documento", "pdf"] };
export async function mandarArquivo(id: string, a: { base64: string; mime: string; nome: string; legenda: string }, citar?: string) {
  const dados = bytes(a.base64);
  const [tipo, ext] = EXTENSAO[a.mime] || ["documento", "bin"];
  await mandar(pegar(id), "/enviar-arquivo", { base64: a.base64, mime: a.mime, nome: a.nome, texto: a.legenda }, { tipo, texto: tipo === "documento" ? a.legenda || a.nome : a.legenda, arquivo: { ext, dados } }, citar);
}

/** Guarda a foto de uma mensagem que ja esta na conversa. */
export function anexarFoto(conversa: string, mensagem: string, mime: string, dados: Uint8Array) {
  const arquivo = `${randomBytes(16).toString("hex")}.${EXTENSAO[mime]?.[1] || "bin"}`;
  guardarArquivo(arquivo, dados);
  getDbConversas().prepare("UPDATE mensagens SET arquivo = ? WHERE conversa = ? AND id = ?").run(arquivo, conversa, mensagem);
}

/** A mesma mensagem para ate 5 conversas. */
export async function encaminhar(id: string, mensagem: string, para: string[]) {
  const m = mensagemDe(id, mensagem);
  if (!para.length || para.length > 5) throw new ErroZap("Escolha de 1 a 5 conversas.");
  if (m.tipo !== "texto" && !NOME_ARQUIVO.test(m.arquivo)) throw new ErroZap("Essa mensagem não dá para encaminhar.");
  for (const destinatario of para) {
    if (m.tipo === "texto") {
      await mandarTexto(destinatario, m.texto);
      continue;
    }
    const base64 = fs.readFileSync(path.join(pastaConversas(), m.arquivo)).toString("base64");
    const ext = m.arquivo.split(".")[1];
    if (m.tipo === "audio") await mandarAudio(destinatario, base64, ext === "ogg" ? "audio/ogg" : "audio/mp4");
    else await mandarArquivo(destinatario, { base64, mime: Object.keys(EXTENSAO).find((k) => EXTENSAO[k][1] === ext) || "application/octet-stream", nome: m.tipo === "documento" && m.texto ? m.texto : `arquivo.${ext}`, legenda: m.tipo === "documento" ? "" : m.texto });
  }
}

export async function reagir(id: string, mensagem: string, emoji: string) {
  semTeste();
  const c = pegar(id);
  const m = mensagemDe(id, mensagem);
  await pedirAoZap("/reagir", { ...destino(c), id: m.id, minha: Boolean(m.minha), emoji });
  getDbConversas().prepare("UPDATE mensagens SET reacao_eu = ? WHERE conversa = ? AND id = ?").run(emoji, id, m.id);
}
export async function editar(id: string, mensagem: string, texto: string) {
  semTeste();
  const c = pegar(id);
  const m = mensagemDe(id, mensagem);
  if (!m.minha || m.tipo !== "texto") throw new ErroZap("Só dá para editar texto que você mandou.");
  if (Date.now() - Date.parse(m.em) > 15 * 60_000) throw new ErroZap("Passou de 15 minutos: o WhatsApp não deixa mais editar.");
  if (!texto) throw new ErroZap("Escreva a mensagem.");
  await pedirAoZap("/editar", { ...destino(c), id: m.id, texto });
  getDbConversas().prepare("UPDATE mensagens SET texto = ?, editada = 1 WHERE conversa = ? AND id = ?").run(texto, id, m.id);
}
export async function apagarParaTodos(id: string, mensagem: string) {
  semTeste();
  const c = pegar(id);
  const m = mensagemDe(id, mensagem);
  if (!m.minha) throw new ErroZap("Para todos, só dá com as que você mandou.");
  if (Date.now() - Date.parse(m.em) > 48 * 3600_000) throw new ErroZap("Passou de 2 dias: o WhatsApp não apaga mais para todos.");
  await pedirAoZap("/apagar", { ...destino(c), id: m.id });
  marcarApagada(id, m.id, 1);
}
/** Abriu na tela: zera a conta daqui e poe o tique azul la. */
export async function marcarLida(id: string) {
  const db = getDbConversas();
  const c = pegar(id);
  db.prepare("UPDATE conversas SET nao_lidas = 0 WHERE id = ? AND nao_lidas != 0").run(id);
  const ids = (db.prepare("SELECT id FROM mensagens WHERE conversa = ? AND minha = 0 AND lida = 0 ORDER BY em DESC LIMIT 100").all(id) as Array<{ id: string }>).map((m) => m.id);
  if (!ids.length || emModoTeste()) return;
  await pedirAoZap("/lidas", { ...destino(c), ids });
  db.prepare("UPDATE mensagens SET lida = 1 WHERE conversa = ? AND minha = 0 AND lida = 0").run(id);
}
export async function acompanhar(id: string) {
  await pedirAoZap("/acompanhar", destino(pegar(id)), 15_000);
}
export async function digitando(id: string, oque: string) {
  if (!emModoTeste()) await pedirAoZap("/digitar", { ...destino(pegar(id)), oque }, 15_000);
}
export async function bloquear(id: string, sim: boolean) {
  semTeste();
  await pedirAoZap("/bloquear", { ...destino(pegar(id)), bloquear: sim });
  getDbConversas().prepare("UPDATE conversas SET bloqueada = ? WHERE id = ?").run(Number(sim), id);
}

/** Abre (ou comeca) a conversa com um numero. */
export async function abrirPeloTelefone(telefone: string, nome: string): Promise<string> {
  const numero = comPais(telefone);
  if (numero.length < 10) throw new ErroZap("Confira o número, com DDD.");
  const db = getDbConversas();
  const ja = (db.prepare("SELECT id, telefone FROM conversas WHERE telefone != '' ORDER BY ultima_em DESC").all() as Array<{ id: string; telefone: string }>).find((c) => mesmoTelefone(c.telefone, numero));
  if (ja) return ja.id;
  const r = await pedirAoZap<{ jid: string; instancia: string }>("/achar", { telefone: numero });
  if (!r.jid) throw new ErroZap("Esse número não tem WhatsApp.");
  const fone = r.jid.endsWith("@s.whatsapp.net") ? r.jid.split("@")[0] : numero;
  return achar(r.instancia, r.jid, fone)?.id ?? criar(r.instancia, r.jid, fone, nome.slice(0, 120), new Date().toISOString());
}

// ---------- Foto e perfil ----------

const DIA = 86_400_000;
const consultando = new Set<string>();
const daqui = (ms: number) => new Date(Date.now() + ms).toISOString();

interface Perfil {
  foto: string;
  recado: string;
  comercial: string;
  verificado: boolean;
}
/** Uma consulta por vez e no maximo uma por dia por pessoa: o WhatsApp nao gosta de quem pergunta demais. */
export async function atualizarPerfil(c: Conversa & { perfil_proximo?: string }) {
  if ((c.perfil_proximo || "") > new Date().toISOString() || consultando.has(c.id)) return;
  consultando.add(c.id);
  const db = getDbConversas();
  try {
    const p = await pedirAoZap<Perfil>("/perfil", destino(c), 40_000);
    db.prepare("UPDATE conversas SET foto = ?, recado = ?, comercial = ?, verificado = ?, perfil_proximo = ? WHERE id = ?").run(
      NOME_ARQUIVO.test(p.foto) ? p.foto : "", p.recado || "", p.comercial || "", Number(Boolean(p.verificado)), daqui(DIA), c.id
    );
  } catch {
    db.prepare("UPDATE conversas SET perfil_proximo = ? WHERE id = ?").run(daqui(10 * 60_000), c.id);
  } finally {
    consultando.delete(c.id);
  }
}
/** Roda sozinho: a proxima foto que falta, de pessoa ou de grupo. So roda com Conversas ligada. */
export async function rodadaDasFotos() {
  if (!conversasLigadas()) return;
  const db = getDbConversas();
  const agora = new Date().toISOString();
  const c = conversasLigadas()
    ? (db.prepare("SELECT * FROM conversas WHERE perfil_proximo <= ? AND ultima_em >= ? ORDER BY perfil_proximo != '', ultima_em DESC LIMIT 1").get(agora, new Date(Date.now() - 7 * DIA).toISOString()) as Conversa | undefined)
    : undefined;
  if (c) return atualizarPerfil(c);
  const g = db
    .prepare("SELECT g.jid, g.instancia FROM grupos_auto g LEFT JOIN grupos_foto f ON f.jid = g.jid WHERE g.ativo = 1 AND g.jid LIKE '%@g.us' AND COALESCE(f.proximo, '') <= ? LIMIT 1")
    .get(agora) as { jid: string; instancia: string } | undefined;
  if (!g) return;
  const gravar = (foto: string | null, proximo: string) =>
    db.prepare("INSERT INTO grupos_foto (jid, foto, proximo) VALUES (?, ?, ?) ON CONFLICT(jid) DO UPDATE SET foto = COALESCE(?, foto), proximo = excluded.proximo").run(g.jid, foto ?? "", proximo, foto);
  try {
    const p = await pedirAoZap<Perfil>("/perfil", { jid: g.jid, instancia: g.instancia }, 40_000);
    gravar(NOME_ARQUIVO.test(p.foto) ? p.foto : "", daqui(3 * DIA));
  } catch {
    gravar(null, daqui(5 * 60_000));
  }
}
export const fotosDosGrupos = () => new Map((getDbConversas().prepare("SELECT jid, foto FROM grupos_foto WHERE foto != ''").all() as Array<{ jid: string; foto: string }>).map((f) => [f.jid, f.foto]));
