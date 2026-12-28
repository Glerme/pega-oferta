// De quanto em quanto tempo cada fonte pode ser lida, e quanto esperar quando o site barra ou falha. Sem banco: da para testar.

const MIN = 60_000;
/** Site de outra pessoa: menos que isso e abuso, e ele barra. */
export const PISO_SITE_MIN = 15;
/** Paginas do mesmo site nunca saem coladas. No Promobit cada oferta ainda abre um link: ele barra quem corre. */
export const folgaNoSiteMs = (site: string) => (site === "promobit.com.br" ? 5 * MIN : 20_000);

/** O site onde a fonte mora: o bloqueio vale para ele inteiro. */
export function siteDaFonte(url: string): string {
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Canal publico do Telegram muda a toda hora e e feito para ser lido; o resto segue o que a pessoa escolheu, com um piso. */
export const intervaloMs = (site: string, escolhidoMin: number) => (/^(t|telegram)\.me$/.test(site) ? 2 : Math.max(PISO_SITE_MIN, escolhidoMin)) * MIN;

/** Barrado: 1h, 2h, 4h, ate 12h. Outra falha: 15 min, 30 min, 1h, ate 4h. */
export const esperaMs = (bloqueou: boolean, falhas: number) => Math.min((bloqueou ? 60 : 15) * 2 ** Math.max(0, falhas - 1), bloqueou ? 720 : 240) * MIN;

export interface FonteNaFila {
  id: string;
  url: string;
  /** Quando pode de novo. "" = agora. */
  proxima_em: string;
}

/** Uma fonte por site, a que espera ha mais tempo, pulando os sites que ainda descansam. */
export function escolherDaVez<F extends FonteNaFila>(fontes: F[], sites: Map<string, number>, agora = Date.now()): F[] {
  const vez = new Map<string, F>();
  for (const f of fontes) {
    const site = siteDaFonte(f.url);
    if ((sites.get(site) || 0) > agora || (f.proxima_em && Date.parse(f.proxima_em) > agora)) continue;
    const ja = vez.get(site);
    if (!ja || f.proxima_em < ja.proxima_em) vez.set(site, f);
  }
  return [...vez.values()];
}
