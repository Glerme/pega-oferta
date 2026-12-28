import { rodadaDaColeta } from "./lib/coleta";
import { getDbGrupos, rodadaDeEnvios } from "./lib/grupos";
import { rodadaDaIa } from "./lib/ia/tarefas";
import { rodadaDoAcabou } from "./lib/acabou";
import { rodadaDasFotos } from "./lib/conversas";
import { rodadaDoResumo } from "./lib/zap-dono";
import { rodadaDosPrecos } from "./lib/precos-vigiados";
import { rodadaDaQuebra } from "./lib/quebra";
import { rodadaDosPedidos } from "./lib/pedidos";
import { copiaDoDia } from "./lib/copia";
import { ligarRelogio } from "./lib/relogios";
import { religarLinksSemLoja } from "./lib/religar-links";
import { tickBuscaPorTermos } from "./lib/busca-termos";
import { tickPilotoAutomatico } from "./lib/automacao";
import { getConfigAutomacao } from "./lib/db-v4";

// Prepara grupos/nichos e liga as fontes por nicho na primeira vez
try {
  getDbGrupos();
} catch {
  /* banco ainda nao pronto: tenta no proximo uso */
}

const S = 1_000;
const MIN = 60 * S;

// Busca de ofertas (respeita Busca automatica = auto_ativo e intervalo configurado, D6)
ligarRelogio("coleta", 10 * S, 10 * MIN, async () => {
  const rs = await rodadaDaColeta();
  const novas = rs.reduce((t, r) => t + r.novas, 0);
  if (novas) console.log(`[coleta] ${novas} novas: ${rs.filter((r) => r.novas).map((r) => r.fonte_nome).join(", ")}`);
  for (const r of rs) if (r.erro) console.log(`[coleta] ${r.fonte_nome}: ${r.erro}`);
});

// Vigia de precos (respeita Busca automatica = auto_ativo, D6)
ligarRelogio("precos", 10 * S, 10 * MIN, rodadaDosPrecos);

// Busca por termos nas APIs (respeita Busca automatica = auto_ativo, D6)
ligarRelogio("busca_termos", MIN, 10 * MIN, async () => {
  await tickBuscaPorTermos();
});

// Conexoes antigas com envio automatico de aprovadas (so atua se auto_ativo e auto_disparar_aprovadas estiverem ligados, D5)
ligarRelogio("automacao_legado", 30 * S, 5 * MIN, async () => {
  const auto = getConfigAutomacao();
  if (!auto.ativo || !auto.disparar_aprovadas) return;
  await tickPilotoAutomatico();
});

// Envio: ritmo unico para todos os canais (limite diario, horario e intervalo sorteado, D4)
ligarRelogio("envios", 20 * S, MIN, async () => {
  const volta = rodadaDeEnvios().then((r) => {
    if (r.postadas) console.log(`[envios] ${r.notas.join(" | ")}`);
  });
  await Promise.race([volta, new Promise((ok) => setTimeout(ok, 15 * S))]);
  volta.catch((e) => console.error("[envios]", e instanceof Error ? e.message : e));
});

// Sala de quebra: abre os links e confere na loja (D1: desligada por padrao, nao faz nada enquanto desligada)
ligarRelogio("quebra", 5 * S, 5 * MIN, rodadaDaQuebra);

// IA que a pessoa ligou: opina, arruma titulo e da nota (desligada por padrao)
ligarRelogio("ia", 30 * S, 8 * MIN, rodadaDaIa);

// WhatsApp: resumo do dia, aviso de oferta que acabou, pedidos e fotos de perfil (todas desligadas por padrao)
ligarRelogio("whatsapp", 20 * S, 5 * MIN, async () => {
  const erros: unknown[] = [];
  for (const tarefa of [rodadaDoResumo, rodadaDoAcabou, rodadaDosPedidos, rodadaDasFotos]) await tarefa().catch((e) => erros.push(e));
  if (erros.length) throw erros[0];
});

// Ofertas que cairam por link (encurtador novo, vitrine do Mercado Livre): tenta de novo e devolve pra esteira
ligarRelogio("links", MIN, 10 * MIN, religarLinksSemLoja);

// Copia do banco, uma por dia
ligarRelogio("copia", 5 * MIN, 30 * MIN, copiaDoDia);
