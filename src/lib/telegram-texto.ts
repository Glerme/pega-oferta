// O texto da oferta e escrito com as marcas do WhatsApp (*negrito*, _italico_, ~riscado~, `codigo`). O Telegram pede HTML.

const LINK = /(https?:\/\/\S+)/;

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const marcas = (t: string) =>
  t
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/(^|[^\p{L}\p{N}*])\*(?=\S)([^*\n]*[^*\s])\*(?![\p{L}\p{N}*])/gu, "$1<b>$2</b>")
    .replace(/(^|[^\p{L}\p{N}_])_(?=\S)([^_\n]*[^_\s])_(?![\p{L}\p{N}_])/gu, "$1<i>$2</i>")
    .replace(/(^|[^\p{L}\p{N}~])~(?=\S)([^~\n]*[^~\s])~(?![\p{L}\p{N}~])/gu, "$1<s>$2</s>");

/** Marca so vale na mesma linha e nunca dentro de link: o "_" de matt_word nao pode virar italico. */
export function paraTelegram(texto: string): string {
  return escapar(texto)
    .split("\n")
    .map((linha) => {
      const links: string[] = [];
      const sem = linha.split(LINK).map((p, i) => (i % 2 ? `\u0000${links.push(p) - 1}\u0000` : p)).join("");
      // eslint-disable-next-line no-control-regex
      return marcas(sem).replace(/\u0000(\d+)\u0000/g, (_, n) => links[Number(n)]);
    })
    .join("\n");
}

/** Legenda de foto no Telegram vai ate 1024 letras, contadas sem as marcas. */
export const cabeNaLegenda = (texto: string) => texto.length <= 1024;

/** "@canal", "t.me/canal" ou "-100123" -> o que a API entende. null se nao der para achar por isso. */
export function chatDigitado(valor: string): string | null {
  const v = valor.trim();
  if (/^-?\d{5,20}$/.test(v)) return v;
  const nome = v.replace(/^(https?:\/\/)?(www\.)?(t|telegram)\.me\/(s\/)?/i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(nome) && !/^joinchat$/i.test(nome) ? `@${nome}` : null;
}

export const tokenDeBot = (v: string) => /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(v.trim());

/** Os erros do Telegram em portugues, dizendo o que fazer. */
export function erroDoTelegram(status: number, descricao: string, espera = 0): string {
  if (status === 401 || status === 404) return "O Telegram não aceitou o token. Pegue outro no @BotFather.";
  if (status === 429) return `O Telegram pediu para esperar${espera ? ` ${espera} segundos` : ""}.`;
  if (/chat not found/i.test(descricao)) return "Não achei esse canal. Confira o nome e ponha o bot como administrador dele.";
  if (/kicked|not a member|blocked/i.test(descricao)) return "O bot saiu desse canal. Ponha ele de novo como administrador.";
  if (/rights|admin|CHAT_WRITE_FORBIDDEN|forbidden/i.test(descricao)) return "O bot não pode postar aí. Ponha ele como administrador do canal.";
  return descricao ? `O Telegram recusou: ${descricao.slice(0, 160)}` : `O Telegram respondeu ${status}.`;
}
