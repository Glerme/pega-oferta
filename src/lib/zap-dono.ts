import { limpar, comPais, ehONumero, lerComando } from "./comandos";
import { ofertasPara, type EventoZap } from "./conversas";
import { getDb } from "./db";
import { inicioDoDiaISO } from "./disparador";
import { listarGrupos } from "./grupos";
import { iaLigada } from "./ia/config";
import { ErroIa } from "./ia/modelo";
import { escreverResumo, responder } from "./ia/tarefas";
import { listarPausas, segurar, soltar, type Pausa } from "./pausas";
import type { Pronta } from "./mandar";
import { lerPedido } from "./pedido-zap";
import { comecarFila, responderNaConversa, respostaPara } from "./responder-sozinho";
import { numerosDeHoje, oQueArrumar } from "./saude";
import { emReais } from "./veredito";
import { ErroZap, pedirAoZap } from "./zap";

// O pega-oferta no WhatsApp da propria pessoa: resumo do dia e comandos. Tudo comeca desligado.

export interface ConfigDono {
  /** "" = a conversa com voce mesmo, no numero conectado. */
  telefone: string;
  comandos: boolean;
  resumo: boolean;
  /** HH:MM */
  hora: string;
}
const PADRAO: ConfigDono = { telefone: "", comandos: false, resumo: false, hora: "20:00" };

const lerValor = (chave: string) => (getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined)?.valor || "";
const gravarValor = (chave: string, valor: string) =>
  getDb().prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(chave, valor);

export function lerDono(): ConfigDono {
  try {
    return { ...PADRAO, ...(JSON.parse(lerValor("zap_dono") || "{}") as Partial<ConfigDono>) };
  } catch {
    return PADRAO;
  }
}
export function salvarDono(b: Record<string, unknown>): ConfigDono {
  const novo = lerDono();
  if (typeof b.telefone === "string") {
    const t = comPais(b.telefone);
    if (t && (t.length < 10 || t.length > 15)) throw new ErroZap("Confira o seu número, com DDD.");
    novo.telefone = t;
  }
  if (typeof b.comandos === "boolean") novo.comandos = b.comandos;
  if (typeof b.resumo === "boolean") novo.resumo = b.resumo;
  if (typeof b.hora === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.hora)) novo.hora = b.hora;
  gravarValor("zap_dono", JSON.stringify(novo));
  return novo;
}

/** A mensagem veio da pessoa dona do painel? So duas portas: a conversa com voce mesmo ou o numero que voce escreveu. */
export function ehDoDono(e: EventoZap): boolean {
  const { telefone, comandos } = lerDono();
  return Boolean(e.eu && e.minha) || Boolean(telefone && comandos && !e.minha && ehONumero(e.telefone || "", telefone));
}

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
const ateQuando = (p: Pick<Pausa, "ate">) => {
  if (!p.ate) return "até você soltar";
  const fim = Date.parse(inicioDoDiaISO()) + 86_400_000;
  return Math.abs(Date.parse(p.ate) - fim) < 60_000 ? "até o fim do dia" : `até ${new Date(p.ate).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}`;
};

const AJUDA = `*O que dá para pedir*
segura a Shopee hoje
segura tudo por 2 horas
segura o grupo Achados
solta a Shopee
resumo
o que arrumar
link do grupo
pega, procura air fryer até 300`;

async function textoDoResumo(): Promise<string> {
  const n = numerosDeHoje();
  const linhas = [
    "*Resumo de hoje*",
    `${plural(n.chegaram, "oferta chegou", "ofertas chegaram")}, ${plural(n.lixo, "foi barrada", "foram barradas")}, ${plural(n.sairam, "saiu", "saíram")}`,
    `${plural(n.cliques, "clique", "cliques")}, ${plural(n.vendas, "venda", "vendas")}, ${emReais(n.comissao)} de comissão`,
  ];
  if (iaLigada()) {
    try {
      return [...linhas, "", await escreverResumo()].join("\n");
    } catch (e) {
      if (!(e instanceof ErroIa)) console.error("[resumo]", e);
    }
  }
  const p = await oQueArrumar();
  return [...linhas, ...(p.length ? ["", "*Para arrumar*", ...p.slice(0, 5).map((x) => `- ${x.texto}`)] : [])].join("\n");
}

async function executar(e: EventoZap): Promise<string | Pronta | null> {
  const texto = e.texto || "";
  const c = lerComando(texto, listarGrupos().map((g) => ({ jid: g.jid, nome: g.nome })));
  if (!c) return null;
  switch (c.tipo) {
    case "ajuda":
      return iaLigada() ? `${AJUDA}\npega, qual fonte vale a pena desligar?` : AJUDA;
    case "nao_achei":
      return `Não achei "${c.nome}". Vale WhatsApp, Telegram, redes, loja (Shopee, Amazon, Mercado Livre, AliExpress), nome de grupo ou "tudo".`;
    case "segurar": {
      segurar(c.alvo, c.nome, c.prazo);
      const p = listarPausas().find((x) => x.alvo === c.alvo)!;
      const quem = c.alvo === "tudo" ? "Nada sai sozinho" : c.alvo.startsWith("canal:") ? `Nada sai sozinho ${c.nome === "Redes" ? "nas redes" : `no ${c.nome}`}` : c.alvo.startsWith("grupo:") ? `Nada sai sozinho no grupo ${c.nome}` : `Nada da ${c.nome} sai sozinho`;
      return `Segurei. ${quem.replace("da Mercado Livre", "do Mercado Livre").replace("da AliExpress", "do AliExpress")} ${ateQuando(p)}. Para voltar: solta ${limpar(c.nome)}`;
    }
    case "soltar": {
      const tinha = soltar(c.alvo);
      const tudo = listarPausas().find((p) => p.alvo === "tudo");
      if (tudo && c.alvo !== "tudo") return `${c.nome} solta, mas tudo continua segurado ${ateQuando(tudo)}. Para voltar: solta tudo`;
      return tinha ? `Soltei: ${c.nome}.` : `${c.nome} já não tinha nada segurado.`;
    }
    case "resumo":
      return textoDoResumo();
    case "arrumar": {
      const p = await oQueArrumar();
      return p.length ? ["*Para arrumar*", ...p.slice(0, 8).map((x) => `- ${x.texto}`)].join("\n") : "Tudo funcionando.";
    }
    case "buscar": {
      return (await comecarFila(e, ofertasPara(c.texto, 0, 10))) ?? `Nada de "${c.texto.slice(0, 80)}" entre as ofertas que passaram.`;
    }
    case "perguntar":
      if (!iaLigada()) return "Para responder perguntas eu preciso de uma IA. Ligue em Sua IA, no painel.";
      return responder([{ papel: "usuario", texto: c.texto }]);
  }
}

const vistos = new Set<string>();
const VALE_POR = 10 * 60_000;

/** Mensagem da pessoa dona. Responde na mesma conversa. false = nao era comando. */
export async function atenderDono(e: EventoZap): Promise<boolean> {
  if (!lerDono().comandos || e.tipo !== "texto" || !e.id) return false;
  if (vistos.has(e.id)) return true;
  // Computador que ficou desligado recebe comando velho: "segura hoje" de ontem nao vale mais
  if (Date.now() - Date.parse(e.em || "") > VALE_POR) return true;
  vistos.add(e.id);
  if (vistos.size > 200) vistos.delete(vistos.values().next().value!);
  let resposta: string | Pronta | null;
  try {
    resposta = await executar(e);
    // "Quero um fone" na conversa com voce mesmo pode ser so anotacao; o link do grupo e "mais" valem
    if (resposta === null && e.eu && /^(grupo|mais)$/.test(lerPedido(e.texto || "")?.tipo || "")) resposta = (await respostaPara(e))?.envios[0] ?? null;
  } catch (erro) {
    const conhecido = erro instanceof ErroIa || erro instanceof ErroZap;
    if (!conhecido) console.error("[comando]", erro);
    resposta = conhecido ? erro.message : "Não consegui fazer isso agora. Tente de novo.";
  }
  if (!resposta) return false;
  await responderNaConversa(e, typeof resposta === "string" ? { texto: resposta, foto: "" } : resposta);
  return true;
}

/** Manda para a pessoa dona, na conversa com ela mesma ou no numero que ela escreveu. */
export async function mandarParaDono(texto: string) {
  const { telefone } = lerDono();
  const numero = telefone || (await pedirAoZap<{ numero?: string | null }>("/status", undefined, 10_000)).numero || "";
  if (!numero) throw new ErroZap("O WhatsApp está desligado. Ligue em Números.");
  const { jid, instancia } = await pedirAoZap<{ jid: string; instancia: string }>("/achar", { telefone: numero.split(":")[0].split("@")[0] });
  if (!jid) throw new ErroZap("Esse número não tem WhatsApp.");
  await pedirAoZap("/responder", { instancia, jid, texto });
}
export const mandarResumo = async () => mandarParaDono(await textoDoResumo());

let tentarDepois = 0;
/** Deu a hora e ainda nao mandou hoje: manda. WhatsApp fora do ar tenta de novo em 5 minutos. */
export async function rodadaDoResumo() {
  const c = lerDono();
  if (!c.resumo || Date.now() < tentarDepois) return;
  const [dia, hora] = new Date().toLocaleString("sv-SE", { timeZone: process.env.PEGA_FUSO || "America/Sao_Paulo" }).split(" ");
  if (hora.slice(0, 5) < c.hora || lerValor("zap_resumo_dia") === dia) return;
  tentarDepois = Date.now() + 5 * 60_000;
  await mandarResumo();
  gravarValor("zap_resumo_dia", dia);
}
