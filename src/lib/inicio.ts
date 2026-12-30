import { CANAIS, canalDoDestino, ENVIOS_DO_CANAL } from "./canais";
import { conversasLigadas, getDbConversas } from "./conversas";
import { inicioDoDiaISO } from "./disparador";
import { estadoDoPainel } from "./estado-painel";
import { condicaoNaFila, destinosDoFunil, lerFunil } from "./funil";
import { limiteDaFilaISO } from "./grupos";
import { oQueEstaSeguro } from "./pausas";
import { getDbQuebra } from "./quebra";
import { rastreioDoDestino, vendasDesde } from "./rastreio";
import { oQueArrumar } from "./saude";

// A tela inicial: a semana inteira num olhar so. Nada aqui e mandado para ninguem.

/** Quantas ofertas de uma loja, separadas pelo que a sala de quebra achou delas. */
export interface PorLoja {
  loja: string;
  boas: number;
  sem_conferir: number;
  problema: number;
}

const LOJAS_FIXAS = ["mercadolivre", "amazon", "shopee", "aliexpress", "awin"];
const atras = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();

function porLoja(linhas: PorLoja[]): PorLoja[] {
  const vazia = (loja: string): PorLoja => ({ loja, boas: 0, sem_conferir: 0, problema: 0 });
  const mapa = new Map(LOJAS_FIXAS.map((l) => [l, vazia(l)]));
  for (const l of linhas) {
    const id = mapa.has(l.loja) ? l.loja : "outra";
    const soma = mapa.get(id) || vazia(id);
    mapa.set(id, { loja: id, boas: soma.boas + l.boas, sem_conferir: soma.sem_conferir + l.sem_conferir, problema: soma.problema + l.problema });
  }
  return [...mapa.values()];
}

export async function lerInicio() {
  const painel = await estadoDoPainel();
  // Le o funil primeiro: e ele que poe as ofertas novas na fila de cada grupo
  lerFunil({ dias: 1 });
  const db = getDbQuebra();
  const semana = atras(7);
  const hoje = inicioDoDiaISO();

  const contar = (de: string, ...v: string[]) =>
    porLoja(
      db
        .prepare(
          `SELECT o.loja AS loja, SUM(COALESCE(q.veredito, '') = 'boa') AS boas, SUM(COALESCE(q.veredito, '') IN ('duvidosa', 'lixo')) AS problema,
             SUM(COALESCE(q.veredito, '') NOT IN ('boa', 'duvidosa', 'lixo')) AS sem_conferir
           FROM ofertas o LEFT JOIN quebra q ON q.oferta_id = o.id WHERE o.exemplo = 0 AND ${de} GROUP BY o.loja`
        )
        .all(...v) as unknown as PorLoja[]
    );
  const n = (sql: string, ...v: string[]) => (db.prepare(sql).get(...v) as { n: number }).n;

  const destinos = destinosDoFunil();
  const grupos = destinos.map((d) => d.jid);
  const corteFila = limiteDaFilaISO();
  const saiu = "o.id IN (SELECT e.oferta_id FROM envios e WHERE e.status = 'enviado' AND e.criado_em >= ?)";

  const vendas = vendasDesde(atras(30)).filter((v) => !/cancel/i.test(v.status));
  const daSemana = vendas.filter((v) => v.comprado_em >= semana);
  const vendeu = porLoja(
    daSemana.map((v) => ({ loja: v.loja, boas: 1, sem_conferir: 0, problema: 0 }))
  );

  const seguro = oQueEstaSeguro();
  const dono = new Map(destinos.map((x) => [rastreioDoDestino(x.jid, x.nome).subid, canalDoDestino(x.jid)]));
  const canais = CANAIS.map(({ id }) => {
    const meus = destinos.filter((x) => canalDoDestino(x.jid) === id);
    const jids = meus.map((x) => x.jid);
    return {
      id,
      ligado: painel.canais[id],
      caiu: id === "whatsapp" && painel.canais.whatsapp && !painel.whatsapp.conectado,
      seguro: seguro.tudo || seguro.canais.has(id),
      destinos: meus.length,
      sozinhos: meus.filter((x) => x.auto).length,
      na_fila: jids.length ? n(`SELECT COUNT(*) AS n FROM ofertas o WHERE o.exemplo = 0 AND o.status != 'descartada' AND ${condicaoNaFila(jids.length)}`, corteFila, ...jids) : 0,
      hoje: n(`SELECT COUNT(DISTINCT e.oferta_id) AS n FROM envios e WHERE e.status = 'enviado' AND e.criado_em >= ? AND ${ENVIOS_DO_CANAL[id]}`, hoje),
      comissao: vendas.filter((v) => v.subid && dono.get(v.subid) === id).reduce((s, v) => s + v.comissao, 0),
    };
  });

  const vereditos = db
    .prepare(
      `SELECT COALESCE(SUM(q.veredito = 'boa'), 0) AS boas, COALESCE(SUM(q.veredito = 'duvidosa'), 0) AS duvidosas, COALESCE(SUM(q.veredito = 'lixo'), 0) AS lixo
       FROM quebra q JOIN ofertas o ON o.id = q.oferta_id WHERE o.exemplo = 0 AND o.criado_em >= ?`
    )
    .get(semana) as { boas: number; duvidosas: number; lixo: number };

  const conversas = conversasLigadas()
    ? (getDbConversas()
        .prepare("SELECT id, nome, comercial, telefone, foto, nao_lidas FROM conversas WHERE arquivada = 0 AND bloqueada = 0 ORDER BY nao_lidas > 0 DESC, ultima_em DESC LIMIT 8")
        .all()
        .map((c) => ({ ...c })) as Array<{ id: string; nome: string; comercial: string; telefone: string; foto: string; nao_lidas: number }>)
    : null;

  return {
    hora: Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" })),
    operacao: painel.config.nome_vitrine,
    numero: painel.whatsapp.conectado ? painel.whatsapp.numero.slice(-4) : "",
    etapas: {
      chegaram: { lojas: contar("o.criado_em >= ?", semana), hoje: n("SELECT COUNT(*) AS n FROM ofertas WHERE exemplo = 0 AND criado_em >= ?", hoje) },
      fila: { lojas: contar(`o.status != 'descartada' AND ${condicaoNaFila(grupos.length)}`, corteFila, ...grupos), hoje: null },
      sairam: { lojas: contar(saiu, semana), hoje: n("SELECT COUNT(DISTINCT oferta_id) AS n FROM envios WHERE status = 'enviado' AND criado_em >= ?", hoje) },
      venderam: { lojas: vendeu, hoje: vendas.filter((v) => v.comprado_em >= hoje).length },
    },
    vereditos: { ...vereditos },
    comissao: Math.round(vendas.reduce((s, v) => s + v.comissao, 0) * 100) / 100,
    vendas: vendas.length,
    canais,
    conversas,
    arrumar: (await oQueArrumar()).map(({ id, tom, texto, href, botao, soltar }) => ({ id, tom, texto, href: soltar ? "/ia#arrumar" : href, botao: soltar ? "Ver" : botao })),
  };
}

export type DadosInicio = Awaited<ReturnType<typeof lerInicio>>;
export type EtapaInicio = keyof DadosInicio["etapas"];
