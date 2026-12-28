import {
  getConfigOperacao,
  getDb,
  gerarId,
  type ConfigOperacao,
  type Conexao,
  type Marca,
  type Oferta,
} from "./db";
import { extrasMensagemOferta, formatarMensagemOferta, garantirAvisoMoedas, limparTituloOferta, linkCurtoOferta } from "./mensagem-oferta";
import { aplicarPalavrasBloqueadas } from "./filtro-oferta";
import { linkDoDestino } from "./rastreio";
import { origemDosLinksDoGrupo } from "./dominios";
import { grupoPorJid } from "./grupos";
import { MSG_LINK_AGREGADOR, MSG_LISTA_OUTRO_PERFIL, MSG_LISTA_SEM_TAG, MSG_SEM_SUA_TAG } from "./motivos-link";
export { MSG_LISTA_OUTRO_PERFIL, MSG_LISTA_SEM_TAG } from "./motivos-link";
import { canalDoDestino, PREFIXO_CONEXAO, PREFIXO_TELEGRAM } from "./canais";
import { EnderecoBloqueado, SemInternet, fetchConexao } from "./rede-segura";
import { lerTagMercadoLivre, linkComTagDoUsuario, linkDeLojaOficial, listaDeOutroPerfil } from "./afiliado";
import { credenciaisShopee } from "./shopee-api";
import { credenciaisAliExpress } from "./aliexpress-api";
import { cabecalhosWhatsapp } from "./segredo-interno";
import { PREFIXO_BUFFER, publicarOfertaNoBuffer } from "./buffer";
import { lerRegrasTelegram, postarNoTelegram } from "./telegram";
import type { TemaArte } from "./arte-temas";

/** Mensagem de quem ainda nao escreveu a sua. */
export const TEMPLATE_PADRAO = "🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n\n🛒 {{link}}";

/** O envio saiu daqui mas ninguem confirmou: pode ter chegado. Nao se tenta de novo sozinho. */
export const NAO_CONFIRMOU = /não confirmou|nao respondeu ao envio/;

export interface ResultadoDisparo {
  ok: boolean;
  status: "enviado" | "simulado" | "erro" | "bloqueado";
  detalhe: string;
  mensagem: string;
  enviosCriados: number;
}

/** So link oficial de loja vai pro grupo (nunca pagina de agregador ou site qualquer). */
export function linkDeAgregador(url: string | null | undefined, tagMercadoLivre?: string | null): boolean {
  return !linkDeLojaOficial(url, tagMercadoLivre);
}

/** Texto de bloqueio da lista social (ou null se o link nao e lista ou e lista do dono). */
export function motivoListaSocial(url: string | null | undefined, marca: Pick<Marca, "mercadolivre_tag"> | undefined): string | null {
  const tag = marca?.mercadolivre_tag;
  if (!url || !listaDeOutroPerfil(url, tag)) return null;
  return lerTagMercadoLivre(tag).completa ? MSG_LISTA_OUTRO_PERFIL : MSG_LISTA_SEM_TAG;
}

/** Motivo para bloquear o envio, ou null se o link e de loja oficial e tem a sua tag. */
export function motivoBloqueioLink(
  oferta: Pick<Oferta, "url_afiliado" | "url_original">,
  marca: Marca | undefined,
  // Quem lista varias ofertas le as credenciais uma vez e passa aqui.
  apis = { shopeeApiAtiva: Boolean(credenciaisShopee()), aliexpressApiAtiva: Boolean(credenciaisAliExpress()) }
): string | null {
  const lista = motivoListaSocial(oferta.url_afiliado, marca);
  if (lista) return lista;
  if (linkDeAgregador(oferta.url_afiliado, marca?.mercadolivre_tag)) return MSG_LINK_AGREGADOR;
  const comTag = linkComTagDoUsuario(oferta.url_afiliado, marca, {
    ...apis,
    urlOriginal: oferta.url_original,
  });
  return comTag ? null : MSG_SEM_SUA_TAG;
}


/** Texto padrao de quando o modo teste segura um envio. */
export const MSG_MODO_TESTE = "Modo teste ativo: nada foi enviado de verdade (registrado como simulado).";

export const MSG_OFERTA_SEM_IMAGEM = "Oferta sem imagem: envio bloqueado para não sair sem prévia no WhatsApp.";

/** Motivo visivel na esteira dos grupos quando a oferta nao tem foto. */
export const MOTIVO_SEM_FOTO = "Sem foto";

/** Foto utilizavel: URL http(s). Vazio ou qualquer outra coisa nao vale (a pessoa precisa ver o que e). */
export function temFoto(url: string | null | undefined): boolean {
  return /^(\/fotos\/|https?:\/\/)\S+$/i.test((url || "").trim());
}

/** Modo teste ligado? Todo envio pro WhatsApp tem que perguntar isso antes de sair. */
export function emModoTeste(): boolean {
  return getConfigOperacao().modo_teste;
}

/** Fuso das travas. O servidor (ex.: Docker) costuma rodar em UTC; o horario do painel e o do Brasil. */
const FUSO = process.env.PEGA_FUSO || "America/Sao_Paulo";

/** Hora, minuto e segundo de agora no fuso das travas. */
function relogioNoFuso(): { h: number; m: number; s: number } {
  try {
    const partes = new Intl.DateTimeFormat("en-GB", {
      timeZone: FUSO,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const v = (t: string) => Number(partes.find((p) => p.type === t)?.value) || 0;
    return { h: v("hour") % 24, m: v("minute"), s: v("second") };
  } catch {
    const d = new Date();
    return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds() };
  }
}

/** Meia-noite de hoje (no fuso das travas), em ISO, para contar os envios do dia. */
export function inicioDoDiaISO(): string {
  const { h, m, s } = relogioNoFuso();
  const agora = Date.now();
  const desde = ((h * 60 + m) * 60 + s) * 1000 + (agora % 1000);
  return new Date(agora - desde).toISOString();
}

function minutosDe(hhmm: string, padrao: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || "").trim());
  if (!m) return padrao;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

/** Dentro da janela de envio? Aceita janela que vira a meia-noite (ex.: 18:00–02:00). */
export function dentroDaJanela(inicio: string, fim: string): boolean {
  const { h, m } = relogioNoFuso();
  const atual = h * 60 + m;
  const ini = minutosDe(inicio, 0);
  const fi = minutosDe(fim, 23 * 60 + 59);
  if (ini === fi) return true;
  return ini < fi ? atual >= ini && atual < fi : atual >= ini || atual < fi;
}

function contarEnviosHoje(): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) as total FROM envios WHERE status IN ('enviado', 'simulado') AND criado_em >= ? AND oferta_id != 'story_grupo' AND conexao_id IS NOT 'feed'")
    .get(inicioDoDiaISO()) as { total: number };
  return row.total;
}

export function midiaOfertaWhatsApp(oferta: Oferta, url = linkCurtoOferta(oferta)) {
  const { palavras_bloqueadas, substituto_palavras } = getConfigOperacao();
  // O titulo do cartao de previa tambem aparece no WhatsApp: passa pelo mesmo filtro da mensagem.
  const titulo = aplicarPalavrasBloqueadas(limparTituloOferta(oferta.titulo), palavras_bloqueadas, substituto_palavras).trim();
  return {
    imagem_url: oferta.imagem_url,
    previa_oferta: { url, titulo },
  };
}

/** Intervalo sorteado entre min e max (inteiro, em segundos). */
export function sortearIntervalo(min: number, max: number, aleatorio = Math.random): number {
  return min + Math.floor(aleatorio() * (max - min + 1));
}

/**
 * Guarda o horário de liberação por envio e faixa, para que cada volta do relógio use o mesmo sorteio.
 */
function liberacaoDoUltimoEnvio(id: string, enviadoEm: number, min: number, max: number): number {
  if (min === max) return enviadoEm + min * 1000;
  const db = getDb();
  const salvo = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'intervalo_sorteado'").get() as { valor: string } | undefined;
  try {
    const s = JSON.parse(salvo?.valor || "{}") as { id?: string; enviadoEm?: number; min?: number; max?: number; liberaEm?: number };
    if (s.id === id && s.enviadoEm === enviadoEm && s.min === min && s.max === max && typeof s.liberaEm === "number") {
      return s.liberaEm;
    }
  } catch {
    /* valor estragado: sorteia de novo */
  }
  const liberaEm = enviadoEm + sortearIntervalo(min, max) * 1000;
  db.prepare(
    "INSERT INTO configuracoes (chave, valor) VALUES ('intervalo_sorteado', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
  ).run(JSON.stringify({ id, enviadoEm, min, max, liberaEm }));
  return liberaEm;
}

/** Espera que falta para o proximo envio liberado (falta 0 = pode enviar) e o intervalo que esta valendo. */
function esperaParaProximoEnvio(cfg: ConfigOperacao): { falta: number; intervalo: number } {
  if (!(cfg.intervalo_max_segundos > 0)) return { falta: 0, intervalo: 0 };
  const row = getDb()
    .prepare(
      `SELECT id, criado_em FROM envios
       WHERE status IN ('enviado', 'simulado') AND oferta_id != 'story_grupo' AND conexao_id IS NOT 'feed'
       ORDER BY criado_em DESC, rowid DESC LIMIT 1`
    )
    .get() as { id: string; criado_em: string } | undefined;
  if (!row) return { falta: 0, intervalo: 0 };
  const enviadoEm = Date.parse(row.criado_em);
  if (!Number.isFinite(enviadoEm)) return { falta: 0, intervalo: 0 };
  const liberaEm = liberacaoDoUltimoEnvio(row.id, enviadoEm, cfg.intervalo_segundos, cfg.intervalo_max_segundos);
  return { falta: Math.max(0, Math.ceil((liberaEm - Date.now()) / 1000)), intervalo: (liberaEm - enviadoEm) / 1000 };
}

function agendarProximoEnvio(cfg: ConfigOperacao) {
  if (cfg.intervalo_segundos < cfg.intervalo_max_segundos) esperaParaProximoEnvio(cfg);
}

async function linkDoGrupo(oferta: Oferta, jid: string, grupo = grupoPorJid(jid)) {
  const origem = await origemDosLinksDoGrupo(grupo?.dominio_links || "");
  return linkDoDestino(oferta, jid, grupo?.nome || "", "whatsapp", origem);
}

async function enviarParaConexao(
  conexao: Conexao,
  mensagem: string,
  oferta: Oferta,
  url?: string
): Promise<{ ok: boolean; detalhe: string }> {
  const imagemUrl = oferta.imagem_url;
  try {
    if (conexao.tipo === "telegram") {
      if (!conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Token ou Chat ID do Telegram nao configurado." };
      }
      // Legenda de foto no Telegram vai ate 1024 caracteres: passou disso, manda so o texto.
      const comFoto = Boolean(imagemUrl) && mensagem.length <= 1024;
      const enviarTelegram = async (markdown: boolean) => {
        const endpoint = `https://api.telegram.org/bot${conexao.token}/${comFoto ? "sendPhoto" : "sendMessage"}`;
        const body: Record<string, unknown> = comFoto
          ? { chat_id: conexao.destino, photo: imagemUrl, caption: mensagem }
          : { chat_id: conexao.destino, text: mensagem, disable_web_page_preview: false };
        if (markdown) body.parse_mode = "Markdown";
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
        return { ok: Boolean(res.ok && data.ok), detalhe: data.description || `Telegram HTTP ${res.status}` };
      };
      let r = await enviarTelegram(true);
      // "_" do link (matt_word, aff_short_key) quebra o Markdown: manda de novo sem formatacao
      if (!r.ok && /parse entities/i.test(r.detalhe)) r = await enviarTelegram(false);
      return r.ok ? { ok: true, detalhe: "Enviado via Telegram Bot API." } : { ok: false, detalhe: r.detalhe };
    }

    if (conexao.tipo === "whatsapp_evolution") {
      if (!conexao.endpoint || !conexao.instancia || !conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Configure URL, instancia, apikey e grupo na Evolution API." };
      }
      const base = conexao.endpoint.replace(/\/+$/, "");
      const url = imagemUrl ? `${base}/message/sendMedia/${encodeURIComponent(conexao.instancia)}` : `${base}/message/sendText/${encodeURIComponent(conexao.instancia)}`;
      const res = await fetchConexao(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: conexao.token,
        },
        body: JSON.stringify(imagemUrl ? { number: conexao.destino, mediatype: "image", media: imagemUrl, caption: mensagem } : { number: conexao.destino, text: mensagem }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Evolution API retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Evolution API." };
    }

    if (conexao.tipo === "whatsapp_wuzapi") {
      if (!conexao.endpoint || !conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Configure URL, token e destino do WuzAPI." };
      }
      const base = conexao.endpoint.replace(/\/+$/, "");
      const res = await fetchConexao(`${base}/chat/send/${imagemUrl ? "image" : "text"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", token: conexao.token },
        body: JSON.stringify(imagemUrl
          ? { Phone: conexao.destino, Image: imagemUrl, Caption: mensagem }
          : { Phone: conexao.destino, Body: mensagem }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `WuzAPI retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via WuzAPI." };
    }

    if (conexao.tipo === "whatsapp_zapi") {
      if (!conexao.endpoint || !conexao.destino) {
        return { ok: false, detalhe: "Configure a URL da Z-API e o destino." };
      }
      const res = await fetchConexao(conexao.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { "Client-Token": conexao.token } : {}),
        },
        body: JSON.stringify({
          phone: conexao.destino,
          message: mensagem,
        }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Z-API retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Z-API." };
    }

    if (conexao.tipo === "whatsapp_baileys") {
      const base = (conexao.endpoint || process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
      if (!conexao.destino) {
        return { ok: false, detalhe: "Informe o JID do grupo ou numero destino." };
      }
      const res = await fetch(`${base}/enviar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...cabecalhosWhatsapp(conexao.token),
        },
        body: JSON.stringify({ destino: conexao.destino, texto: mensagem, ...midiaOfertaWhatsApp(oferta, url) }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Servico Baileys retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via WhatsApp QR (Baileys)." };
    }

    if (conexao.tipo === "webhook") {
      if (!conexao.endpoint) {
        return { ok: false, detalhe: "URL do webhook nao configurada." };
      }
      const res = await fetchConexao(conexao.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { Authorization: `Bearer ${conexao.token}` } : {}),
        },
        body: JSON.stringify({
          destino: conexao.destino,
          mensagem,
          imagem_url: imagemUrl,
        }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Webhook retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Webhook." };
    }

    return { ok: false, detalhe: "Tipo de conexao desconhecido." };
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") return { ok: false, detalhe: "A conexão demorou e não confirmou o envio." };
    return {
      ok: false,
      detalhe:
        err instanceof SemInternet
          ? err.message
          : err instanceof EnderecoBloqueado
          ? "Endereço local ou da rede interna bloqueado. Se a sua API roda na sua rede, coloque PEGA_PERMITIR_ENDPOINT_LOCAL=1 no .env e reinicie."
          : err instanceof Error
          ? err.message
          : "Falha na comunicacao externa.",
    };
  }
}

export async function dispararOferta(
  ofertaId: string,
  ignorarTravas = false
): Promise<ResultadoDisparo> {
  const db = getDb();
  const oferta = db
    .prepare("SELECT * FROM ofertas WHERE id = ?")
    .get(ofertaId) as Oferta | undefined;
  if (!oferta) {
    return {
      ok: false,
      status: "erro",
      detalhe: "Oferta nao encontrada.",
      mensagem: "",
      enviosCriados: 0,
    };
  }

  const marca = db
    .prepare("SELECT * FROM marcas WHERE id = ?")
    .get(oferta.marca_id) as Marca | undefined;
  if (!marca) {
    return {
      ok: false,
      status: "erro",
      detalhe: "Marca nao encontrada.",
      mensagem: "",
      enviosCriados: 0,
    };
  }

  const cfg = getConfigOperacao();
  const mensagem = aplicarPalavrasBloqueadas(
    formatarMensagemOferta(oferta, marca.template_mensagem, extrasMensagemOferta(marca)),
    cfg.palavras_bloqueadas,
    cfg.substituto_palavras
  );
  const bloqueioImagem = checarImagemObrigatoria(oferta, mensagem);
  if (bloqueioImagem) return bloqueioImagem;

  const bloqueioLink = motivoBloqueioLink(oferta, marca);
  if (bloqueioLink) {
    return { ok: false, status: "erro", detalhe: bloqueioLink, mensagem, enviosCriados: 0 };
  }

  // Travas de seguranca (anti-ban). Valem no modo teste tambem, senao a simulacao nao mostra o ritmo real.
  if (!ignorarTravas) {
    const bloqueio = checarTravas(oferta.id, mensagem);
    if (bloqueio) return bloqueio;
  }
  const conexoes = db
    .prepare("SELECT * FROM conexoes WHERE marca_id = ? AND ativa = 1")
    .all(marca.id) as unknown as Conexao[];

  if (!cfg.modo_teste && conexoes.length === 0) {
    return {
      ok: false,
      status: "erro",
      detalhe: "Nenhum destino: escolha os grupos do WhatsApp na Esteira ou cadastre uma conexao.",
      mensagem,
      enviosCriados: 0,
    };
  }

  const prepararConexao = async (cnx?: Conexao) => {
    if (!cnx?.tipo.startsWith("whatsapp_") || !cnx.destino.endsWith("@g.us")) return { texto: mensagem };
    const url = await linkDoGrupo(oferta, cnx.destino);
    const texto = aplicarPalavrasBloqueadas(
      formatarMensagemOferta(oferta, marca.template_mensagem, { ...extrasMensagemOferta(marca), link: url }),
      cfg.palavras_bloqueadas,
      cfg.substituto_palavras
    );
    return { texto, url };
  };

  if (cfg.modo_teste) {
    const { texto } = await prepararConexao(conexoes[0]);
    const destino = conexoes[0]?.destino || "simulacao-local";
    const canal = conexoes[0]?.tipo || "simulacao";
    const detalhe = cfg.modo_teste
      ? "Modo teste ativo — mensagem gerada e registrada sem disparar para grupos."
      : "Nenhuma conexao ativa vinculada a esta marca.";

    db.prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, 'simulado', ?, ?, ?)"
    ).run(
      gerarId("env"),
      oferta.id,
      conexoes[0]?.id || null,
      canal,
      destino,
      detalhe,
      texto,
      new Date().toISOString()
    );
    agendarProximoEnvio(cfg);

    db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(
      new Date().toISOString(),
      oferta.id
    );

    return {
      ok: true,
      status: "simulado",
      detalhe,
      mensagem: texto,
      enviosCriados: 1,
    };
  }

  let sucessos = 0;
  let ultimoDetalhe = "";

  for (const cnx of conexoes) {
    const { texto, url } = await prepararConexao(cnx);
    const r = await enviarParaConexao(cnx, texto, oferta, url);
    db.prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      gerarId("env"),
      oferta.id,
      cnx.id,
      cnx.tipo,
      cnx.destino || cnx.nome,
      r.ok ? "enviado" : "erro",
      r.detalhe,
      texto,
      new Date().toISOString()
    );
    if (r.ok) {
      sucessos++;
      agendarProximoEnvio(cfg);
    }
    ultimoDetalhe = r.detalhe;
  }

  if (sucessos > 0) {
    db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(
      new Date().toISOString(),
      oferta.id
    );
  }

  return {
    ok: sucessos > 0,
    status: sucessos > 0 ? "enviado" : "erro",
    detalhe:
      sucessos > 0
        ? `Enviada para ${sucessos} de ${conexoes.length} conexao(oes).`
        : ultimoDetalhe || "Falha ao enviar para as conexoes.",
    mensagem,
    enviosCriados: conexoes.length,
  };
}

function registrarBloqueio(ofertaId: string, mensagem: string, destino: string, detalhe: string): ResultadoDisparo {
  getDb().prepare(
    "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'sistema', ?, 'bloqueado', ?, ?, ?)"
  ).run(gerarId("env"), ofertaId, destino, detalhe, mensagem, new Date().toISOString());
  return { ok: false, status: "bloqueado", detalhe, mensagem, enviosCriados: 1 };
}

/** Trava final: oferta sem foto nunca sai, por nenhum caminho (regra fixa do dono, nao configuravel). */
export function checarImagemObrigatoria(oferta: Pick<Oferta, "id" | "imagem_url">, mensagem: string): ResultadoDisparo | null {
  if (temFoto(oferta.imagem_url)) return null;
  return registrarBloqueio(oferta.id, mensagem, "imagem", MSG_OFERTA_SEM_IMAGEM);
}

/** Trava global, consultada também pelo relógio antes de escolher uma oferta. */
export function bloqueioGlobal(): { motivo: "limite" | "horario" | "intervalo"; detalhe: string } | null {
  const cfg = getConfigOperacao();
  if (contarEnviosHoje() >= cfg.limite_diario) {
    return { motivo: "limite", detalhe: `Limite diario de ${cfg.limite_diario} envios atingido.` };
  }
  if (!dentroDaJanela(cfg.horario_inicio, cfg.horario_fim)) {
    return { motivo: "horario", detalhe: `Fora da janela de envio (${cfg.horario_inicio}–${cfg.horario_fim}).` };
  }
  const { falta, intervalo } = esperaParaProximoEnvio(cfg);
  return falta > 0
    ? { motivo: "intervalo", detalhe: `Intervalo de ${intervalo}s entre envios: faltam ${falta}s.` }
    : null;
}

/**
 * D4: um limite diario unico somando WhatsApp, Telegram e Redes, horario unico e intervalo sorteado
 * entre minimo e maximo valendo para todos os canais juntos.
 */
export function travaDoDestino(_destino: string): string | null {
  return bloqueioGlobal()?.detalhe ?? null;
}

export function checarTravas(ofertaId: string, mensagem: string): ResultadoDisparo | null {
  const bloqueio = bloqueioGlobal();
  if (!bloqueio) return null;
  if (bloqueio.motivo === "intervalo") {
    return { ok: false, status: "bloqueado", detalhe: bloqueio.detalhe, mensagem, enviosCriados: 0 };
  }
  return registrarBloqueio(ofertaId, mensagem, bloqueio.motivo, bloqueio.detalhe);
}

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
const enviosGrupoRecentes = new Map<string, number>();

export interface ResultadoDisparoGrupos {
  ok: boolean;
  status: "enviado" | "simulado" | "erro" | "bloqueado";
  detalhe: string;
  enviados: number;
  total: number;
  mensagem: string;
  imagem_url: string;
  /** O canal esta fora do ar: trocar de oferta nao resolve. */
  fora?: boolean;
  resultados: { destino: string; ok: boolean; erro?: string; ignorado_duplicado?: boolean }[];
}

/** Posta a oferta direto nos grupos do WhatsApp (QR/Baileys). Usado pelo botao da Esteira e pelo Piloto. */
export async function dispararOfertaEmGrupos(
  ofertaId: string,
  destinosBrutos: string[],
  /** lembrete e achado: so para story do Instagram pelo Buffer (ver publicarOfertaNoBuffer). */
  opcoes: {
    instancia?: string;
    mensagemCustom?: string;
    ignorarTravas?: boolean;
    lembrete?: boolean;
    achado?: { tema: TemaArte; categoria: string };
  } = {}
): Promise<ResultadoDisparoGrupos | null> {
  const db = getDb();
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(ofertaId) as Oferta | undefined;
  if (!oferta) return null;
  const marca = db.prepare("SELECT * FROM marcas WHERE id = ?").get(oferta.marca_id) as Marca | undefined;
  const templatePadrao =
    marca?.template_mensagem || "🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n\n🛒 {{link}}";
  const cfg = getConfigOperacao();
  const filtrarMensagem = (texto: string) => aplicarPalavrasBloqueadas(texto, cfg.palavras_bloqueadas, cfg.substituto_palavras);
  const customBruta = opcoes.mensagemCustom?.trim();
  const mensagemCustom = customBruta ? garantirAvisoMoedas(customBruta, oferta) : customBruta;
  const textoOriginal = mensagemCustom || formatarMensagemOferta(oferta, templatePadrao, extrasMensagemOferta(marca));
  const mensagem = filtrarMensagem(textoOriginal);
  const destinos = Array.from(new Set(destinosBrutos.map((d) => d.trim()).filter(Boolean)));
  const base = {
    mensagem,
    imagem_url: oferta.imagem_url || "",
    total: destinos.length,
  };
  const bloqueioImagem = checarImagemObrigatoria(oferta, mensagem);
  if (bloqueioImagem) {
    return { ...base, ok: false, status: "bloqueado", detalhe: bloqueioImagem.detalhe, enviados: 0, resultados: [] };
  }

  const bloqueioLink = motivoBloqueioLink(oferta, marca);
  if (bloqueioLink) {
    return { ...base, ok: false, status: "erro", detalhe: bloqueioLink, enviados: 0, resultados: [] };
  }

  if (!opcoes.ignorarTravas) {
    const bloqueio = checarTravas(oferta.id, mensagem);
    if (bloqueio) return { ...base, ok: false, status: "bloqueado", detalhe: bloqueio.detalhe, enviados: 0, resultados: [] };
  }

  const agora = Date.now();
  const resultados: ResultadoDisparoGrupos["resultados"] = [];
  // Com as travas ligadas, um disparo pra varios grupos nao passa do limite do dia.
  const vagas = opcoes.ignorarTravas
    ? destinos.length
    : Math.max(0, cfg.limite_diario - contarEnviosHoje());
  let usados = 0;
  let fora = 0;
  const modoTeste = cfg.modo_teste;
  for (const destino of destinos) {
    if (usados >= vagas) {
      resultados.push({ destino, ok: false, erro: "Limite diario de envios atingido." });
      continue;
    }
    // Com as travas ligadas, o intervalo entre envios vale entre um grupo e outro tambem
    if (!opcoes.ignorarTravas && usados > 0) {
      const { falta } = esperaParaProximoEnvio(cfg);
      if (falta > 0) {
        resultados.push({ destino, ok: false, erro: `Intervalo entre envios: tente esse grupo daqui a ${falta}s.` });
        continue;
      }
    }
    const canal = canalDoDestino(destino);
    const viaBuffer = canal === "redes";
    const viaTelegram = canal === "telegram";
    const viaConexao = destino.startsWith(PREFIXO_CONEXAO);
    const conexao = viaConexao
      ? (db.prepare("SELECT * FROM conexoes WHERE id = ? AND ativa = 1").get(destino.slice(PREFIXO_CONEXAO.length)) as Conexao | undefined)
      : undefined;
    // D5: conexao antiga (ex.: Wuzapi) recebe apenas ofertas da propria marca
    if (viaConexao && (!conexao || conexao.marca_id !== oferta.marca_id)) {
      resultados.push({
        destino,
        ok: false,
        erro: conexao ? "Essa conexão pertence a outra marca." : "Essa conexão não está ativa.",
      });
      if (!conexao) fora++;
      continue;
    }
    // Rastreamento: o link sai com a identificacao deste destino (tag, etiqueta, sub-ID)
    const infoDestino = grupoPorJid(destino);
    const rede = viaBuffer ? infoDestino?.instancia || "" : viaTelegram ? "telegram" : "whatsapp";
    const origemDestino = !viaBuffer ? await origemDosLinksDoGrupo(infoDestino?.dominio_links || "") : undefined;
    const urlCanal = viaBuffer
      ? await linkDoDestino(oferta, destino, infoDestino?.nome || "", rede)
      : await linkDoDestino(oferta, destino, infoDestino?.nome || "", rede, origemDestino);
    const ofertaCanal = urlCanal === oferta.url_afiliado ? oferta : { ...oferta, url_afiliado: urlCanal };
    const modeloDestino = (viaTelegram && lerRegrasTelegram().texto) || templatePadrao;
    const textoCanal = mensagemCustom
      ? viaBuffer
        ? mensagemCustom.split(oferta.url_afiliado).join(urlCanal)
        : mensagemCustom.split(oferta.url_afiliado).join(urlCanal).split(linkCurtoOferta(oferta)).join(urlCanal)
      : formatarMensagemOferta(ofertaCanal, modeloDestino, {
          ...extrasMensagemOferta(marca),
          link: viaBuffer ? undefined : urlCanal,
        });
    const mensagemCanal = textoCanal === textoOriginal ? mensagem : filtrarMensagem(textoCanal);
    const nomeCanalBanco = viaBuffer ? "buffer" : viaTelegram ? "telegram" : conexao?.tipo || "whatsapp_baileys";
    // Modo teste: registra como simulado e nao manda nada (WhatsApp, Telegram, conexoes ou redes)
    if (modoTeste) {
      db.prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em, msg_id, instancia) VALUES (?, ?, ?, ?, ?, 'simulado', ?, ?, ?, '', ?)"
      ).run(
        gerarId("env"),
        oferta.id,
        conexao?.id || null,
        nomeCanalBanco,
        destino,
        MSG_MODO_TESTE,
        mensagemCanal,
        new Date().toISOString(),
        viaTelegram ? infoDestino?.instancia || "" : opcoes.instancia || ""
      );
      agendarProximoEnvio(cfg);
      usados++;
      resultados.push({ destino, ok: true });
      continue;
    }
    const chave = `${oferta.id}::${destino}`;
    if (agora - (enviosGrupoRecentes.get(chave) || 0) < 8000) {
      resultados.push({ destino, ok: true, ignorado_duplicado: true });
      continue;
    }
    enviosGrupoRecentes.set(chave, agora);
    // Outras redes (Buffer): a rede do canal fica salva no destino da esteira (campo instancia)
    if (viaBuffer) {
      const r = await publicarOfertaNoBuffer(destino.slice(PREFIXO_BUFFER.length), rede, ofertaCanal, textoCanal, filtrarMensagem, {
        lembrete: opcoes.lembrete,
        achado: opcoes.achado,
      });
      if (r.ok) usados++;
      else enviosGrupoRecentes.delete(chave);
      resultados.push({ destino, ok: r.ok, erro: r.ok ? undefined : r.detalhe });
      db.prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'buffer', ?, ?, ?, ?, ?)"
      ).run(gerarId("env"), oferta.id, destino, r.ok ? "enviado" : "erro", r.detalhe, mensagemCanal, new Date().toISOString());
      if (r.ok) agendarProximoEnvio(cfg);
      continue;
    }
    if (viaTelegram) {
      const r = await postarNoTelegram(infoDestino?.instancia || "", destino.slice(PREFIXO_TELEGRAM.length), mensagemCanal, oferta.imagem_url);
      if (r.ok) usados++;
      else enviosGrupoRecentes.delete(chave);
      resultados.push({ destino, ok: r.ok, erro: r.ok ? undefined : r.detalhe });
      db.prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em, msg_id, instancia) VALUES (?, ?, NULL, 'telegram', ?, ?, ?, ?, ?, ?, ?)"
      ).run(gerarId("env"), oferta.id, destino, r.ok ? "enviado" : "erro", r.detalhe, mensagemCanal, new Date().toISOString(), r.msg_id || "", infoDestino?.instancia || "");
      if (r.ok) agendarProximoEnvio(cfg);
      continue;
    }
    if (viaConexao && conexao) {
      const r = await enviarParaConexao(conexao, mensagemCanal, ofertaCanal, urlCanal);
      if (r.ok) usados++;
      else enviosGrupoRecentes.delete(chave);
      resultados.push({ destino, ok: r.ok, erro: r.ok ? undefined : r.detalhe });
      db.prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(gerarId("env"), oferta.id, conexao.id, conexao.tipo, destino, r.ok ? "enviado" : "erro", r.detalhe, mensagemCanal, new Date().toISOString());
      if (r.ok) agendarProximoEnvio(cfg);
      continue;
    }
    try {
      const res = await fetch(`${WA_URL}/enviar`, {
        method: "POST",
        // O servico espera ate 25s uma reconexao e 60s o envio: passou disso, algo travou
        signal: AbortSignal.timeout(100_000),
        headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
        body: JSON.stringify({
          destino,
          texto: mensagemCanal,
          ...(opcoes.instancia ? { instancia: opcoes.instancia } : {}),
          ...midiaOfertaWhatsApp(oferta, urlCanal),
        }),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string; id?: string; instancia?: string };
      const ok = Boolean(res.ok && d.ok);
      if (ok) usados++;
      else enviosGrupoRecentes.delete(chave);
      if (res.status === 503) fora++;
      resultados.push({ destino, ok, erro: d.erro });
      if (res.status !== 503) {
        db.prepare(
          "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em, msg_id, instancia) VALUES (?, ?, NULL, 'whatsapp_baileys', ?, ?, ?, ?, ?, ?, ?)"
        ).run(
          gerarId("env"),
          oferta.id,
          destino,
          ok ? "enviado" : "erro",
          ok ? "Enviado direto para grupo via WhatsApp QR." : d.erro || "Falha no envio.",
          mensagemCanal,
          new Date().toISOString(),
          d.id || "",
          d.instancia || opcoes.instancia || ""
        );
      }
      if (ok) agendarProximoEnvio(cfg);
    } catch (e) {
      enviosGrupoRecentes.delete(chave);
      fora++;
      resultados.push({
        destino,
        ok: false,
        erro: e instanceof Error && e.name === "TimeoutError"
          ? "O WhatsApp demorou e não confirmou o envio."
          : "WhatsApp nao respondeu. Ele esta conectado? (rode npm run tudo)",
      });
    }
  }

  const enviados = resultados.filter((r) => r.ok && !r.ignorado_duplicado).length;
  if (enviados > 0) {
    db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(
      new Date().toISOString(),
      oferta.id
    );
  }
  const primeiroErro = resultados.find((r) => !r.ok)?.erro;
  return {
    ...base,
    ok: resultados.some((r) => r.ok),
    status: enviados > 0 ? (modoTeste ? "simulado" : "enviado") : "erro",
    detalhe:
      enviados > 0
        ? modoTeste
          ? `${MSG_MODO_TESTE} ${enviados} de ${destinos.length} grupo(s).`
          : `Enviada em ${enviados} de ${destinos.length} grupo(s).`
        : primeiroErro || "WhatsApp nao respondeu. Ele esta conectado?",
    enviados,
    fora: fora > 0 && !enviados,
    resultados,
  };
}
