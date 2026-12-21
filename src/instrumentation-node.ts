import { tickPilotoAutomatico } from "./lib/automacao";
import { getDbGrupos, rodadaDeEnvios } from "./lib/grupos";
import { religarLinksSemLoja } from "./lib/religar-links";
import { tickBuscaPorTermos } from "./lib/busca-termos";

// Prepara grupos/nichos e liga as fontes por nicho na primeira vez
try {
  getDbGrupos();
} catch {
  /* banco ainda nao pronto: tenta no proximo uso */
}

const g = globalThis as typeof globalThis & {
  __pilotoTimer?: ReturnType<typeof setInterval>;
  __enviosTimer?: ReturnType<typeof setInterval>;
  __linksTimer?: ReturnType<typeof setInterval>;
  __buscaTimer?: ReturnType<typeof setInterval>;
};

// Busca de ofertas: no ritmo que a pessoa configurou
if (!g.__pilotoTimer) {
  g.__pilotoTimer = setInterval(() => {
    tickPilotoAutomatico().catch(() => {});
  }, 30_000);
}

// Envio: relogio proprio, cada grupo no ritmo dele (nao espera a busca terminar)
if (!g.__enviosTimer) {
  g.__enviosTimer = setInterval(() => {
    rodadaDeEnvios()
      .then((r) => {
        if (r.postadas) console.log(`[envios] ${r.notas.join(" | ")}`);
      })
      .catch(() => {});
  }, 20_000);
}

// Ofertas que cairam por link (encurtador novo, vitrine do ML): tenta de novo e devolve pra esteira
if (!g.__linksTimer) {
  g.__linksTimer = setInterval(() => {
    religarLinksSemLoja().catch(() => {});
  }, 60_000);
}

// Busca por termos nas APIs do AliExpress e da Shopee: um termo vencido por minuto (cada termo de 2 a 3 h)
if (!g.__buscaTimer) {
  g.__buscaTimer = setInterval(() => {
    tickBuscaPorTermos().catch((e) => console.error("[busca] Falha:", e instanceof Error ? e.message : e));
  }, 60_000);
}
