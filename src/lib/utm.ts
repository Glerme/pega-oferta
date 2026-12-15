export function parametrosUtm(params: URLSearchParams): URLSearchParams {
  const utms = new URLSearchParams();
  for (const [nome, valor] of params) {
    if (nome.startsWith("utm_")) utms.append(nome, valor);
  }
  return utms;
}

export function repassarUtms(destino: URL, utms: URLSearchParams): URL {
  for (const nome of new Set(utms.keys())) destino.searchParams.delete(nome);
  for (const [nome, valor] of utms) destino.searchParams.append(nome, valor);
  return destino;
}

export function dimensoesUtm(utms: URLSearchParams): [string, string, string] {
  function valor(nome: string) {
    const texto = utms.get(nome)?.trim() ?? "";
    return texto.length <= 120 && !/[\p{Cc}\p{Cf}\uFFFD]/u.test(texto) ? texto : "";
  }

  return [valor("utm_source"), valor("utm_campaign"), valor("utm_content")];
}
