// Uma porta so para a IA que a pessoa ligar. Claude e Gemini tem formato proprio; os outros falam /chat/completions.
// A chave nunca aparece em mensagem de erro.

export type ProvedorIa = "anthropic" | "openai" | "google" | "xai" | "deepseek" | "openrouter" | "compativel";
export interface MensagemIa {
  papel: "usuario" | "ia";
  texto: string;
}
export interface PedidoIa {
  provedor: ProvedorIa;
  chave: string;
  modelo: string;
  /** So no "compativel": Ollama, LM Studio, proxy. */
  url: string;
  sistema: string;
  mensagens: MensagemIa[];
  maxTokens?: number;
  timeoutMs?: number;
}
export interface RespostaIa {
  texto: string;
  entrada: number;
  saida: number;
  /** Custo que o provedor ja contou (OpenRouter). */
  usd: number | null;
}

export const PROVEDORES: Record<ProvedorIa, { nome: string; modelo: string; onde: string }> = {
  anthropic: { nome: "Claude", modelo: "claude-haiku-5-5", onde: "https://platform.claude.com/settings/keys" },
  openai: { nome: "OpenAI", modelo: "gpt-5-mini", onde: "https://platform.openai.com/api-keys" },
  google: { nome: "Gemini", modelo: "gemini-2.5-flash", onde: "https://aistudio.google.com/apikey" },
  xai: { nome: "Grok", modelo: "grok-4.3", onde: "https://console.x.ai" },
  deepseek: { nome: "DeepSeek", modelo: "deepseek-v4-flash", onde: "https://platform.deepseek.com/api_keys" },
  openrouter: { nome: "OpenRouter", modelo: "", onde: "https://openrouter.ai/keys" },
  compativel: { nome: "No seu computador", modelo: "", onde: "" },
};

const BASE: Partial<Record<ProvedorIa, string>> = {
  openai: "https://api.openai.com/v1",
  xai: "https://api.x.ai/v1",
  deepseek: "https://api.deepseek.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
};

export class ErroIa extends Error {}

const PARECE_CHAVE = /(sk-[\w-]{4,}|xai-[\w-]{4,}|AIza[\w-]{10,}|Bearer\s+\S+)/g;
const semChave = (t: string, chave: string) => (chave ? t.split(chave).join("[chave]") : t).replace(PARECE_CHAVE, "[chave]");

export function explicarErro(p: ProvedorIa, status: number, corpo: string, chave = ""): string {
  const c = corpo.toLowerCase();
  const n = PROVEDORES[p].nome;
  if (status === 402 || /credit balance|insufficient_quota|insufficient balance|exceeded your current quota|billing/.test(c)) return `${n}: a conta está sem crédito.`;
  if (status === 401 || status === 403 || /invalid api key|incorrect api key|invalid x-api-key|api key not valid|authentication_error/.test(c)) return `${n}: a chave não foi aceita.`;
  if (status === 404 || /model_not_found|not_found_error|model .*(not found|does not exist)|invalid model|unknown model/.test(c)) return `${n}: esse modelo não existe ou a sua conta não tem acesso.`;
  if (status === 429) return `${n}: limite de uso atingido. Tente daqui a pouco.`;
  if (status >= 500) return `${n}: fora do ar agora.`;
  return `${n} respondeu ${status}: ${semChave(corpo, chave).slice(0, 200)}`;
}

async function buscar(p: ProvedorIa, chave: string, url: string, init: RequestInit, ms: number): Promise<Record<string, unknown>> {
  let r: Response;
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms), cache: "no-store" });
  } catch (e) {
    const demorou = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new ErroIa(`${PROVEDORES[p].nome}: ${demorou ? "demorou demais para responder." : "sem conexão."}`);
  }
  const corpo = await r.text().catch(() => "");
  if (!r.ok) throw new ErroIa(explicarErro(p, r.status, corpo, chave));
  try {
    return JSON.parse(corpo) as Record<string, unknown>;
  } catch {
    throw new ErroIa(`${PROVEDORES[p].nome}: resposta que não deu para ler.`);
  }
}

const base = (p: ProvedorIa, url: string) => {
  const b = p === "compativel" ? url.trim().replace(/\/+$/, "") : BASE[p] || "";
  if (!/^https?:\/\//.test(b)) throw new ErroIa("Falta o endereço da IA.");
  return b;
};

/** Modelos de Claude em que da para pedir para pensar menos. */
const CLAUDE_COM_ESFORCO = /^claude-(opus|sonnet|haiku|fable)-5/;

export async function chamar(p: PedidoIa): Promise<RespostaIa> {
  if (!p.modelo) throw new ErroIa("Escolha um modelo.");
  if (!p.chave && p.provedor !== "compativel") throw new ErroIa("Falta a chave da IA.");
  // Folga de proposito: em modelo que pensa, o pensamento conta aqui
  const max = p.maxTokens ?? 6_000;
  const ms = p.timeoutMs ?? 90_000;
  const json = { "content-type": "application/json" };
  const recusou = new ErroIa(`${PROVEDORES[p.provedor].nome} não quis responder isso.`);

  if (p.provedor === "anthropic") {
    const d = (await buscar(p.provedor, p.chave, "https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { ...json, "x-api-key": p.chave, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: p.modelo,
        max_tokens: max,
        system: p.sistema,
        messages: p.mensagens.map((m) => ({ role: m.papel === "usuario" ? "user" : "assistant", content: m.texto })),
        ...(CLAUDE_COM_ESFORCO.test(p.modelo) ? { output_config: { effort: "low" } } : {}),
      }),
    }, ms)) as { content?: Array<{ type: string; text?: string }>; stop_reason?: string; usage?: { input_tokens?: number; output_tokens?: number } };
    if (d.stop_reason === "refusal") throw recusou;
    return {
      texto: (d.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(),
      entrada: d.usage?.input_tokens ?? 0,
      saida: d.usage?.output_tokens ?? 0,
      usd: null,
    };
  }

  if (p.provedor === "google") {
    const d = (await buscar(p.provedor, p.chave, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.modelo)}:generateContent`, {
      method: "POST",
      headers: { ...json, "x-goog-api-key": p.chave },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: p.sistema }] },
        contents: p.mensagens.map((m) => ({ role: m.papel === "usuario" ? "user" : "model", parts: [{ text: m.texto }] })),
        generationConfig: { maxOutputTokens: max },
      }),
    }, ms)) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; finishReason?: string }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    const c = d.candidates?.[0];
    if (c?.finishReason === "SAFETY") throw recusou;
    const u = d.usageMetadata ?? {};
    return {
      texto: (c?.content?.parts ?? []).filter((x) => !x.thought && x.text).map((x) => x.text).join("").trim(),
      entrada: u.promptTokenCount ?? 0,
      saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
      usd: null,
    };
  }

  const d = (await buscar(p.provedor, p.chave, `${base(p.provedor, p.url)}/chat/completions`, {
    method: "POST",
    headers: { ...json, ...(p.chave ? { authorization: `Bearer ${p.chave}` } : {}) },
    body: JSON.stringify({
      model: p.modelo,
      messages: [{ role: "system", content: p.sistema }, ...p.mensagens.map((m) => ({ role: m.papel === "usuario" ? "user" : "assistant", content: m.texto }))],
      ...(p.provedor === "openai" ? { max_completion_tokens: max } : { max_tokens: max }),
      ...(p.provedor === "openrouter" ? { usage: { include: true } } : {}),
    }),
  }, ms)) as {
    choices?: Array<{ message?: { content?: string | null; refusal?: string | null } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  const m = d.choices?.[0]?.message;
  if (m?.refusal) throw recusou;
  return {
    texto: (m?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim(),
    entrada: d.usage?.prompt_tokens ?? 0,
    saida: d.usage?.completion_tokens ?? 0,
    usd: typeof d.usage?.cost === "number" ? d.usage.cost : null,
  };
}

/** Os modelos que a chave enxerga. Serve tambem para saber se a chave vale. */
export async function listarModelos(p: ProvedorIa, chave: string, url: string): Promise<string[]> {
  const [endereco, headers]: [string, Record<string, string>] =
    p === "anthropic"
      ? ["https://api.anthropic.com/v1/models?limit=100", { "x-api-key": chave, "anthropic-version": "2023-06-01" }]
      : p === "google"
        ? ["https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { "x-goog-api-key": chave }]
        : [`${base(p, url)}/models`, chave ? { authorization: `Bearer ${chave}` } : {}];
  const d = (await buscar(p, chave, endereco, { headers }, 15_000)) as {
    data?: Array<{ id: string }>;
    models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
  };
  const ids = d.data
    ? d.data.map((m) => m.id)
    : (d.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent") ?? true).map((m) => m.name.replace(/^models\//, ""));
  // Tira o que nao conversa: som, imagem, busca
  return ids.filter((id) => id && !/embed|whisper|tts|audio|image|dall-e|moderation|realtime|transcribe|sora|imagen|veo|rerank/i.test(id)).sort();
}

/** US$ por 1 milhao de tokens: [entrada, saida]. Referencia de 12/2026; o que vale e a fatura do provedor. */
const PRECOS: Record<string, [number, number]> = {
  "claude-opus-5-6": [4, 20],
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-6": [2, 10],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
  "gpt-5": [1.25, 10],
  "gpt-5-mini": [0.25, 2],
  "gemini-2.5-flash": [0.3, 2.5],
  "grok-4.3": [1.25, 2.5],
  "deepseek-v4-flash": [0.14, 0.28],
};

/** null = modelo sem preco na tabela. Versao com data no fim vale; outro modelo da familia, nao. */
export function custo(provedor: ProvedorIa, modelo: string, entrada: number, saida: number): number | null {
  if (provedor === "compativel") return 0;
  const p = PRECOS[modelo.toLowerCase().split("/").pop()!.replace(/\./g, "-").replace(/-\d{4}-?\d{2}-?\d{2}$/, "")] ?? PRECOS[modelo.toLowerCase().replace(/-\d{4}-?\d{2}-?\d{2}$/, "")];
  return p ? (entrada * p[0] + saida * p[1]) / 1_000_000 : null;
}

/** Quanto custam mais ou menos mil respostas no WhatsApp (uns 2.000 tokens de ida e 300 de volta cada). null = sem preco na tabela. */
export const custoDeMil = (provedor: ProvedorIa, modelo: string) => custo(provedor, modelo, 2_000_000, 300_000);

/** O JSON que veio no meio da resposta. null = nao veio nenhum que preste. */
export function lerJson<T>(texto: string): T | null {
  const a = texto.search(/[[{]/);
  const b = Math.max(texto.lastIndexOf("}"), texto.lastIndexOf("]"));
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(texto.slice(a, b + 1)) as T;
  } catch {
    return null;
  }
}
