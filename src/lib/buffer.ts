/**
 * Outras redes pela API oficial do Buffer (https://developers.buffer.com).
 * Instagram vira story com a arte do pega; X, Threads, Bluesky, Mastodon, Facebook e LinkedIn
 * viram post com texto, link e foto. Cada canal do Buffer e um destino da esteira: "buffer:<id>".
 */
import { gerarId, getConfigOperacao, getDb, type Oferta } from "./db";
import { gerarArteGrupo, gerarArteStory, lerModeloArte, modeloComIdentidade, numeroAchado } from "./arte-story";
import type { TemaArte } from "./arte-temas";
import { avisoMoedas } from "./mensagem-oferta";
import { textoParaRede } from "./texto-redes";

const API = "https://api.buffer.com";
const UPLOADS = "https://uploads.buffer.com/uploads";
const CONTAS = "buffer_contas";
// Versao antiga guardava uma chave so; migra na primeira leitura
const CHAVE_ANTIGA = "buffer_chave";
const ORG_ANTIGA = "buffer_org";

export const PREFIXO_BUFFER = "buffer:";

/** Redes que o pega publica pelo Buffer. As outras (TikTok, YouTube, Pinterest...) pedem video ou outro formato. */
export const REDES_BUFFER: Record<string, string> = {
  instagram: "Instagram (story)",
  twitter: "X",
  threads: "Threads",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
  facebook: "Facebook",
  linkedin: "LinkedIn",
};

/**
 * Uma conta do Buffer. Da para ligar varias: o plano gratis tem 3 canais por conta,
 * entao quem tem mais perfis junta contas gratis em vez de pagar o plano pago.
 */
export interface ContaBuffer {
  id: string;
  nome: string;
  chave: string;
  org: string;
  criado_em: string;
}

export interface CanalBuffer {
  id: string;
  nome: string;
  rede: string;
  tipo: string;
  avatar: string;
  conta_id: string;
  suportado: boolean;
  /** Instagram pessoal so aceita lembrete no celular: nao da para publicar sozinho. */
  so_lembrete: boolean;
  bloqueado: boolean;
}

function lerCfg(chave: string): string {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined;
  return row?.valor || "";
}

function gravarCfg(chave: string, valor: string) {
  getDb()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(chave, valor);
}

export function contasBuffer(): ContaBuffer[] {
  const bruto = lerCfg(CONTAS);
  if (!bruto) {
    const chave = lerCfg(CHAVE_ANTIGA);
    const org = lerCfg(ORG_ANTIGA);
    if (!chave || !org) return [];
    const contas = [{ id: "conta_1", nome: "Conta 1", chave, org, criado_em: new Date().toISOString() }];
    gravarContas(contas);
    getDb().prepare("DELETE FROM configuracoes WHERE chave IN (?, ?)").run(CHAVE_ANTIGA, ORG_ANTIGA);
    return contas;
  }
  try {
    const lista = JSON.parse(bruto) as ContaBuffer[];
    return Array.isArray(lista) ? lista.filter((c) => c && c.id && c.chave && c.org) : [];
  } catch {
    return [];
  }
}

function gravarContas(contas: ContaBuffer[]) {
  gravarCfg(CONTAS, JSON.stringify(contas));
  cacheCanais = null;
}

export function bufferConfigurado(): boolean {
  return contasBuffer().length > 0;
}

/** Final da chave, para a tela mostrar qual esta salva sem expor a chave. */
export function mascararChave(chave: string): string {
  return chave ? `••••${chave.slice(-4)}` : "";
}

async function graphql<T>(chave: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (!chave) throw new Error("Conecte uma conta do Buffer em Outras Redes.");
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("O Buffer recusou a chave. Confira ou gere outra em Buffer → API.");
  if (res.status === 429) throw new Error("Limite de pedidos do Buffer atingido. Tente mais tarde.");
  const corpo = (await res.json().catch(() => null)) as { data?: T; errors?: Array<{ message?: string; extensions?: { code?: string } }> } | null;
  if (!res.ok || !corpo) throw new Error(`Buffer respondeu HTTP ${res.status}.`);
  if (corpo.errors?.length) {
    if (corpo.errors[0].extensions?.code === "UNAUTHENTICATED") {
      throw new Error("Chave expirada ou revogada. Gere outra em Buffer → API e troque aqui.");
    }
    throw new Error(corpo.errors[0].message || "Erro no Buffer.");
  }
  return corpo.data as T;
}

/** Confere a chave no Buffer e guarda a conta (ou troca a chave de uma conta que ja existe). */
export async function salvarContaBuffer(entrada: { id?: string; nome?: string; chave: string }): Promise<ContaBuffer> {
  const chave = entrada.chave.trim();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(chave)) throw new Error("Chave do Buffer inválida.");
  const d = await graphql<{ account: { organizations: Array<{ id: string }> } }>(chave, "query { account { organizations { id } } }");
  const org = d.account?.organizations?.[0]?.id;
  if (!org) throw new Error("Essa conta do Buffer não tem organização.");

  const contas = contasBuffer();
  const repetida = contas.find((c) => c.org === org && c.id !== entrada.id);
  if (repetida) throw new Error(`Essa chave é da mesma conta que "${repetida.nome}".`);
  const nome = (entrada.nome || "").trim().slice(0, 40);
  const existente = entrada.id ? contas.find((c) => c.id === entrada.id) : undefined;
  let conta: ContaBuffer;
  if (existente) {
    conta = { ...existente, chave, org, nome: nome || existente.nome };
    gravarContas(contas.map((c) => (c.id === conta.id ? conta : c)));
  } else {
    const n = contas.reduce((m, c) => Math.max(m, Number(c.id.replace(/\D/g, "")) || 0), 0) + 1;
    conta = { id: `conta_${n}`, nome: nome || `Conta ${n}`, chave, org, criado_em: new Date().toISOString() };
    gravarContas([...contas, conta]);
  }
  return conta;
}

export function renomearContaBuffer(id: string, nome: string) {
  const limpo = nome.trim().slice(0, 40);
  if (!limpo) throw new Error("Dê um nome para a conta.");
  gravarContas(contasBuffer().map((c) => (c.id === id ? { ...c, nome: limpo } : c)));
}

/** Tira a conta. Devolve os canais dela que conhecia, para a esteira tirar os destinos tambem. */
export function removerContaBuffer(id: string): string[] {
  const canais = (cacheCanais?.canais || []).filter((c) => c.conta_id === id).map((c) => c.id);
  gravarContas(contasBuffer().filter((c) => c.id !== id));
  return canais;
}

let cacheCanais: { em: number; canais: CanalBuffer[]; erros: Record<string, string> } | null = null;

type CanalApi = { id: string; name: string; service: string; type: string; avatar?: string; isLocked: boolean; isDisconnected: boolean };

/** Canais de todas as contas. Uma conta com problema nao derruba as outras: o erro vem em "erros". */
export async function listarCanaisBuffer(forcar = false): Promise<{ canais: CanalBuffer[]; erros: Record<string, string> }> {
  if (!forcar && cacheCanais && Date.now() - cacheCanais.em < 5 * 60_000) return cacheCanais;
  const contas = contasBuffer();
  const respostas = await Promise.all(
    contas.map(async (conta) => {
      try {
        const consulta = (campos: string) =>
          graphql<{ channels: CanalApi[] }>(
            conta.chave,
            `query($org: OrganizationId!) { channels(input: { organizationId: $org }) { ${campos} } }`,
            { org: conta.org }
          );
        const campos = "id name service type isLocked isDisconnected";
        // A foto do perfil e um extra: se o Buffer nao tiver o campo, lista sem ela
        const d = await consulta(`${campos} avatar`).catch((e: Error) => {
          if (/avatar/i.test(e.message)) return consulta(campos);
          throw e;
        });
        return { conta, canais: d.channels || [], erro: "" };
      } catch (e) {
        return { conta, canais: [] as CanalApi[], erro: e instanceof Error ? e.message : "Falha ao listar os canais." };
      }
    })
  );
  const vistos = new Set<string>();
  const canais: CanalBuffer[] = [];
  const erros: Record<string, string> = {};
  for (const r of respostas) {
    if (r.erro) erros[r.conta.id] = r.erro;
    for (const c of r.canais) {
      if (vistos.has(c.id)) continue;
      vistos.add(c.id);
      canais.push({
        id: c.id,
        nome: c.name,
        rede: c.service,
        tipo: c.type,
        avatar: /^https:\/\//.test(c.avatar || "") ? c.avatar || "" : "",
        conta_id: r.conta.id,
        suportado: c.service in REDES_BUFFER,
        so_lembrete: c.service === "instagram" && c.type === "profile",
        bloqueado: c.isLocked || c.isDisconnected,
      });
    }
  }
  cacheCanais = { em: Date.now(), canais, erros };
  return cacheCanais;
}

export async function canaisBuffer(forcar = false): Promise<CanalBuffer[]> {
  return (await listarCanaisBuffer(forcar)).canais;
}

/** Conta do Buffer dona do canal. Se o canal e novo, atualiza a lista uma vez antes de desistir. */
async function contaDoCanal(canalId: string): Promise<ContaBuffer> {
  let canal = (await canaisBuffer()).find((c) => c.id === canalId);
  if (!canal) canal = (await canaisBuffer(true)).find((c) => c.id === canalId);
  const conta = canal && contasBuffer().find((c) => c.id === canal.conta_id);
  if (!conta) throw new Error("Esse canal não está em nenhuma conta do Buffer conectada.");
  return conta;
}

export function nomeDestinoBuffer(c: Pick<CanalBuffer, "nome" | "rede">): string {
  return `${REDES_BUFFER[c.rede] || c.rede} · ${c.nome}`;
}

/** Sobe a arte para o Buffer (o upload nao conta no limite de pedidos) e devolve o id do arquivo. */
async function subirImagem(conta: ContaBuffer, jpeg: Buffer): Promise<string> {
  const b64 = (v: string) => Buffer.from(v).toString("base64");
  const res = await fetch(UPLOADS, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${conta.chave}`,
      "Tus-Resumable": "1.0.0",
      "Content-Type": "application/offset+octet-stream",
      "Upload-Length": String(jpeg.length),
      "Upload-Metadata": `filename ${b64("oferta.jpg")},organizationId ${b64(conta.org)}`,
    },
    body: new Uint8Array(jpeg),
    signal: AbortSignal.timeout(60_000),
  });
  const d = (await res.json().catch(() => ({}))) as { id?: string; status?: string; message?: string };
  if (res.status === 403) throw new Error("A chave do Buffer não tem permissão de enviar imagem (assets:write).");
  if (!res.ok || !d.id) throw new Error(d.message || `Upload no Buffer falhou (HTTP ${res.status}).`);
  return d.id;
}

type ResultadoPost = { createPost: { post?: { id: string; status: string; dueAt?: string | null }; message?: string } };
const CRIAR_POST = `mutation($input: CreatePostInput!) {
  createPost(input: $input) {
    ... on PostActionSuccess { post { id status dueAt } }
    ... on MutationError { message }
  }
}`;

/**
 * Modo lembrete: a API do Instagram nao poe adesivo de link, entao o Buffer so avisa no celular
 * e o dono posta a arte pronta e cola o link (que vai no texto do post) no adesivo.
 * customScheduled daqui a 1 min: foi o modo testado com a API real (o shareNow nao).
 */
export function comoLembrete(input: Record<string, unknown>, agora = Date.now()) {
  input.schedulingType = "notification";
  input.mode = "customScheduled";
  input.dueAt = new Date(agora + 60_000).toISOString();
}

/** Cria o post e traduz a resposta do Buffer. */
async function criarPost(conta: ContaBuffer, input: Record<string, unknown>): Promise<{ ok: boolean; detalhe: string; dueAt?: string }> {
  const d = await graphql<ResultadoPost>(conta.chave, CRIAR_POST, { input });
  const post = d.createPost?.post;
  if (!post) return { ok: false, detalhe: d.createPost?.message || "O Buffer não aceitou o post." };
  if (post.status === "error") return { ok: false, detalhe: "O Buffer aceitou, mas a rede recusou o post." };
  return { ok: true, detalhe: "", dueAt: post.dueAt || undefined };
}

const AVISO_LEMBRETE = "o Buffer vai avisar no seu celular: poste a arte e cole o link no adesivo.";

/**
 * Publica a oferta agora no canal do Buffer. A rede vem da esteira (salva quando o canal foi ligado).
 * lembrete: story do Instagram com a area do adesivo de link, avisado no celular em vez de publicado sozinho.
 */
export async function publicarOfertaNoBuffer(
  canalId: string,
  rede: string,
  oferta: Oferta,
  mensagem: string,
  filtrarMensagem: (texto: string) => string,
  /** achado: envio pelo modal de Arte de Ofertas, que publica a mesma arte da previa (Achado, tema e categoria). */
  opcoes: { lembrete?: boolean; achado?: { tema: TemaArte; categoria: string } } = {}
): Promise<{ ok: boolean; detalhe: string }> {
  try {
    if (!(rede in REDES_BUFFER)) return { ok: false, detalhe: `O pega ainda não publica em ${rede} pelo Buffer.` };
    const conta = await contaDoCanal(canalId);
    const lembrete = rede === "instagram" && Boolean(opcoes.lembrete);
    let achado = false;

    const input: Record<string, unknown> = { channelId: canalId, schedulingType: "automatic", mode: "shareNow" };
    if (rede === "instagram") {
      const titulo = filtrarMensagem(oferta.titulo);
      // O numero do "ACHADO 0N" so e gasto depois que o post der certo (la embaixo)
      // A previa do modal usa o Achado com o logo e o @ de Configuracoes (modeloComIdentidade)
      const modelo = opcoes.achado ? { ...modeloComIdentidade(), layout: "achado" as const } : lerModeloArte();
      achado = modelo.layout === "achado";
      const arte = await gerarArteStory({ ...oferta, titulo, cupom: filtrarMensagem(oferta.cupom) }, modelo, {
        tema: opcoes.achado?.tema,
        categoria: opcoes.achado?.categoria,
        sticker: lembrete,
      });
      // Story automatico: o texto nao aparece, vai so para o historico do Buffer.
      // Lembrete: o texto e o link, para copiar e colar no adesivo.
      input.text = lembrete ? oferta.url_afiliado : titulo.slice(0, 200);
      input.assets = [{ image: { id: await subirImagem(conta, arte) } }];
      input.metadata = { instagram: { type: "story", shouldShareToFeed: false } };
      if (lembrete) comoLembrete(input);
    } else {
      input.text = filtrarMensagem(textoParaRede(rede, { ...oferta, aviso: avisoMoedas(oferta) }, mensagem));
      if (/^https:\/\//i.test(oferta.imagem_url || "")) input.assets = [{ image: { url: oferta.imagem_url } }];
      if (rede === "facebook") input.metadata = { facebook: { type: "post" } };
    }

    const r = await criarPost(conta, input);
    if (!r.ok) return r;
    if (achado) numeroAchado(oferta.id, true);
    return { ok: true, detalhe: lembrete ? `Lembrete criado no Buffer: ${AVISO_LEMBRETE}` : `Publicado pelo Buffer (${REDES_BUFFER[rede]}).` };
  } catch (e) {
    return { ok: false, detalhe: e instanceof Error ? e.message : "Falha ao falar com o Buffer." };
  }
}

const STORY_GRUPO = "story_grupo";
/** Trava contra dois cliques seguidos virarem dois lembretes (mesma janela do disparador). */
const storyGrupoRecente = new Map<string, number>();

/**
 * Story fixo "Entrar no grupo gratis" em modo lembrete, com o link do grupo (Configuracao de ofertas) no texto.
 * Fica em envios (oferta_id "story_grupo") como os outros posts do Buffer.
 */
export async function publicarStoryGrupoNoBuffer(canalId: string): Promise<{ ok: boolean; detalhe: string }> {
  const { link_grupo: link, modo_teste } = getConfigOperacao();
  if (modo_teste) return { ok: false, detalhe: "Modo teste ligado: nada foi ao Buffer." };
  if (!link) return { ok: false, detalhe: "Salve o link do grupo em Ofertas → Configuração de ofertas." };
  if (Date.now() - (storyGrupoRecente.get(canalId) || 0) < 8000) {
    return { ok: false, detalhe: "Esse story do grupo acabou de ser enviado. Espere alguns segundos." };
  }
  storyGrupoRecente.set(canalId, Date.now());
  let r: { ok: boolean; detalhe: string };
  try {
    const canal = (await canaisBuffer()).find((c) => c.id === canalId);
    if (canal?.rede !== "instagram") {
      storyGrupoRecente.delete(canalId);
      return { ok: false, detalhe: "Escolha um canal do Instagram." };
    }
    const conta = await contaDoCanal(canalId);
    const input: Record<string, unknown> = {
      channelId: canalId,
      text: link,
      assets: [{ image: { id: await subirImagem(conta, await gerarArteGrupo()) } }],
      metadata: { instagram: { type: "story", shouldShareToFeed: false } },
    };
    comoLembrete(input);
    r = await criarPost(conta, input);
    if (r.ok) r = { ok: true, detalhe: `Story do grupo enviado: ${AVISO_LEMBRETE}` };
  } catch (e) {
    r = { ok: false, detalhe: e instanceof Error ? e.message : "Falha ao falar com o Buffer." };
  }
  if (!r.ok) storyGrupoRecente.delete(canalId);
  getDb()
    .prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'buffer', ?, ?, ?, ?, ?)"
    )
    .run(gerarId("env"), STORY_GRUPO, `${PREFIXO_BUFFER}${canalId}`, r.ok ? "enviado" : "erro", r.detalhe, link, new Date().toISOString());
  return r;
}

/** Como o post de feed entra no Buffer: fila (padrao), na hora ou numa data. */
export type EnvioFeed = { modo: "fila" | "agora" | "agendar"; quando?: string };

/** Confere o envio vindo da tela. Agendar pede data futura (ate 1 ano). */
export function lerEnvioFeed(bruto: unknown, agora = Date.now()): EnvioFeed | { erro: string } {
  const b = (bruto && typeof bruto === "object" ? bruto : {}) as { modo?: unknown; quando?: unknown };
  if (b.modo === undefined || b.modo === "fila") return { modo: "fila" };
  if (b.modo === "agora") return { modo: "agora" };
  if (b.modo !== "agendar") return { erro: "Escolha fila, agora ou agendar." };
  const quando = Date.parse(String(b.quando || ""));
  if (!Number.isFinite(quando)) return { erro: "Escolha a data e a hora do post." };
  if (quando < agora + 60_000) return { erro: "Agende para daqui a pelo menos 1 minuto." };
  if (quando > agora + 365 * 86_400_000) return { erro: "Agende para no máximo daqui a 1 ano." };
  return { modo: "agendar", quando: new Date(quando).toISOString() };
}

/** Canais do Instagram que recebem post de feed (o pessoal so por lembrete). */
export async function canaisFeedBuffer(): Promise<CanalBuffer[]> {
  if (!bufferConfigurado()) return [];
  return (await canaisBuffer()).filter((c) => c.rede === "instagram" && !c.bloqueado);
}

/**
 * Post de feed do Instagram: 1 imagem ou carrossel (ate 10), legenda pronta e o modo de envio.
 * Canal so_lembrete (Instagram pessoal): o Buffer so avisa no celular e o dono posta.
 */
export async function publicarFeedNoBuffer(
  canalId: string,
  imagens: Buffer[],
  texto: string,
  envio: EnvioFeed
): Promise<{ ok: boolean; detalhe: string; publicar_em?: string }> {
  try {
    const canal = (await canaisFeedBuffer()).find((c) => c.id === canalId);
    if (!canal) return { ok: false, detalhe: "Escolha um canal do Instagram conectado no Buffer." };
    if (imagens.length < 1 || imagens.length > 10) return { ok: false, detalhe: "O Instagram aceita de 1 a 10 imagens por post." };
    const conta = await contaDoCanal(canalId);
    const ids: string[] = [];
    // Em ordem: a ordem dos assets e a ordem dos slides
    for (const img of imagens) ids.push(await subirImagem(conta, img));
    const input: Record<string, unknown> = {
      channelId: canalId,
      text: texto,
      assets: ids.map((id) => ({ image: { id } })),
      // Carrossel e "post" com varias imagens: a API recusa o tipo "carousel" no Instagram
      metadata: { instagram: { type: "post", shouldShareToFeed: true } },
      schedulingType: "automatic",
      mode: { fila: "addToQueue", agora: "shareNow", agendar: "customScheduled" }[envio.modo],
    };
    if (envio.modo === "agendar") input.dueAt = envio.quando;
    if (canal.so_lembrete) {
      if (envio.modo === "agora") comoLembrete(input);
      else input.schedulingType = "notification";
    }
    const r = await criarPost(conta, input);
    if (!r.ok) return r;
    const quando =
      envio.modo === "agendar"
        ? `agendado para ${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(envio.quando!))}`
        : envio.modo === "fila"
          ? "na fila do Buffer"
          : "publicado agora";
    return {
      ok: true,
      // Hora em que o post sai: a do Buffer (fila e agendado) ou agora
      // shortcut: se o dono mudar a fila no Buffer, a /bio usa a hora antiga; buscar o post no Buffer se isso pesar
      publicar_em: r.dueAt ? new Date(r.dueAt).toISOString() : (envio.modo === "agendar" ? envio.quando : envio.modo === "agora" ? new Date().toISOString() : ""),
      detalhe: canal.so_lembrete
        ? `Lembrete criado (${quando}): o Buffer vai avisar no seu celular para você postar.`
        : `Post do feed ${quando} (Instagram · ${canal.nome}).`,
    };
  } catch (e) {
    return { ok: false, detalhe: e instanceof Error ? e.message : "Falha ao falar com o Buffer." };
  }
}
