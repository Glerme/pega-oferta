/** Autoridade HTTP recebida no Host. Cabeçalhos encaminhados não decidem o host. */
export function hostDaAutoridade(valor: string): string {
  if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]{1,5})?$/i.test(valor)) return "";
  try {
    const host = new URL(`http://${valor}`).hostname;
    return host === valor.toLowerCase().replace(/:\d+$/, "") ? host : "";
  } catch {
    return "";
  }
}

export function urlDoPainel(): URL | null {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_URL || "");
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export const HOSTS_LOCAIS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function urlPadraoDosLinks(): string {
  const painel = urlDoPainel();
  return painel?.protocol === "https:" && !HOSTS_LOCAIS.has(painel.hostname) ? painel.origin : "";
}
