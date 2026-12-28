import { CANAIS, canalDoDestino } from "./canais";
import { comoEstaoAsFontes } from "./coleta";
import { NOMES_LOJAS, type LojaDetectada } from "./afiliado";
import { estadoDoPainel } from "./estado-painel";
import { getDbGrupos } from "./grupos";
import { getDbQuebra, quebraLigada } from "./quebra";
import { vendasDesde } from "./rastreio";
import { inicioDoDiaISO } from "./disparador";
import { iaParaTela } from "./ia/config";
import { listarPausas } from "./pausas";
import { relogiosParados } from "./relogios";
import type { Tom } from "./veredito";

// O que esta quebrado ou parado agora. So conta: funciona com ou sem IA.

export interface Problema {
  id: string;
  tom: Extract<Tom, "ruim" | "alerta">;
  texto: string;
  /** Onde resolve. */
  href: string;
  botao: string;
  /** Pausa que da para soltar aqui mesmo. */
  soltar?: string;
}

const NOME_DO_RELOGIO: Record<string, string> = {
  coleta: "A busca de ofertas",
  precos: "O preço vigiado",
  envios: "O envio automático",
  quebra: "A conferência de preço",
  ia: "A tarefa da IA",
  whatsapp: "A tarefa do WhatsApp",
  links: "O conserto de links",
  copia: "A cópia do banco",
};

const atras = (horas: number) => new Date(Date.now() - horas * 3600_000).toISOString();
const destinosDe = (jid: string | null) => CANAIS.find((c) => c.id === canalDoDestino(jid || ""))!.destinos;
const diaEHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit" });
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

export async function oQueArrumar(): Promise<Problema[]> {
  getDbGrupos();
  const db = getDbQuebra();
  const n = (sql: string, ...v: Array<string | number>) => (db.prepare(sql).get(...v) as { n: number }).n;
  const lista: Problema[] = [];
  const add = (id: string, tom: Problema["tom"], texto: string, href: string, botao: string) => lista.push({ id, tom, texto, href, botao });
  const painel = await estadoDoPainel();
  const grupos = n("SELECT COUNT(*) AS n FROM grupos_auto WHERE ativo = 1 AND (jid LIKE '%@g.us' OR jid LIKE '%@newsletter')");

  if (grupos && !painel.whatsapp.conectado) add("zap", "ruim", "O WhatsApp está desligado: nada sai para os grupos", "/conexoes", "Ligar");

  for (const r of relogiosParados()) add(`relogio-${r.nome}`, "ruim", `${NOME_DO_RELOGIO[r.nome] || r.nome} está falhando e tentando de novo: ${r.erro.slice(0, 90)}`, "/ia#arrumar", "Ver");

  const ia = iaParaTela();
  if (ia.usando_reserva && ia.reserva) add("reserva", "alerta", `A sua IA falhou. Quem está respondendo é a reserva, ${ia.reserva.modelo}`, "/ia#ajustes", "Ver");

  for (const p of listarPausas()) {
    lista.push({ id: `pausa-${p.alvo}`, tom: "alerta", texto: p.alvo === "tudo" ? "Você segurou tudo: nada sai sozinho" : `Você segurou: ${p.nome}`, href: "", botao: "Soltar", soltar: p.alvo });
  }

  const travado = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'convite_travado'").get() as { valor: string } | undefined;
  if (travado?.valor && travado.valor >= atras(24)) add("convite", "ruim", "Pediram o link e nenhum grupo serviu: estão cheios ou você não é admin", "/ia#responder", "Pôr outro grupo");

  const salaLigada = quebraLigada();
  if (salaLigada) {
    const mortas = n(
      "SELECT COUNT(*) AS n FROM quebra q JOIN ofertas o ON o.id = q.oferta_id WHERE o.status = 'enviada' AND q.veredito = 'lixo' AND q.lida_em >= ? AND o.enviada_em >= ?",
      atras(48),
      atras(48)
    );
    if (mortas) add("mortas", "ruim", `${plural(mortas, "oferta que você já postou acabou", "ofertas que você já postou acabaram")} na loja`, "/quebra?aba=acabaram", "Ver");

    const semTag = db
      .prepare(
        `SELECT o.loja, COUNT(*) AS n FROM quebra q JOIN ofertas o ON o.id = q.oferta_id
         WHERE q.problema_link = 1 AND q.motivos LIKE '%Sem a sua tag%' AND o.criado_em >= ? GROUP BY o.loja ORDER BY n DESC`
      )
      .all(atras(24 * 7)) as Array<{ loja: LojaDetectada; n: number }>;
    for (const s of semTag) add(`tag-${s.loja}`, "ruim", `${plural(s.n, "oferta parada", "ofertas paradas")} por falta da sua tag: ${NOMES_LOJAS[s.loja] || "outra loja"}`, "/marcas", "Pôr a tag");
  }

  const falhas = db
    .prepare("SELECT COUNT(*) AS n, detalhe, destino, MAX(criado_em) FROM envios WHERE status = 'erro' AND criado_em >= ?")
    .get(atras(24)) as { n: number; detalhe: string | null; destino: string | null };
  if (falhas.n) add("falhas", "ruim", `${plural(falhas.n, "envio falhou", "envios falharam")} nas últimas 24 horas${falhas.detalhe ? `: ${falhas.detalhe.slice(0, 90)}` : ""}`, destinosDe(falhas.destino), "Ver");

  const parados = db
    .prepare(
      `SELECT g.nome, g.jid FROM grupos_auto g WHERE g.ativo = 1 AND g.modo = 'auto' AND g.criado_em < ?
         AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.destino = g.jid AND e.criado_em >= ?) LIMIT 20`
    )
    .all(atras(24), atras(24)) as Array<{ nome: string; jid: string }>;
  if (parados.length) {
    const nomes = parados.slice(0, 2).map((g) => g.nome || "Grupo sem nome").join(" e ");
    add("parados", "alerta", `Sem oferta há mais de um dia: ${nomes}${parados.length > 2 ? ` e mais ${parados.length - 2}` : ""}`, destinosDe(parados[0].jid), "Ver");
  }

  for (const s of comoEstaoAsFontes().sites) {
    add(`site-${s.site}`, "alerta", `${s.site} parou de entregar oferta. Tento de novo ${diaEHora(s.volta_em)}`, "/fontes", "Ver fontes");
  }

  const caladas = db
    .prepare(
      `SELECT f.nome FROM fontes f WHERE f.ativa = 1 AND f.id != 'fnt_manual' AND f.criado_em < ?
         AND NOT EXISTS (SELECT 1 FROM ofertas o WHERE o.fonte_id = f.id AND o.criado_em >= ?)
         AND NOT EXISTS (SELECT 1 FROM quebra_repetidas r WHERE r.origem = f.nome AND r.em >= ?) LIMIT 40`
    )
    .all(atras(72), atras(72), atras(72)) as Array<{ nome: string }>;
  if (caladas.length) add("caladas", "alerta", `${plural(caladas.length, "fonte não trouxe", "fontes não trouxeram")} nada em 3 dias: ${caladas.slice(0, 3).map((f) => f.nome).join(", ")}`, "/fontes", "Ver fontes");

  if (salaLigada) {
    const ruins = db
      .prepare(
        `SELECT origem, SUM(lixo) AS lixo, SUM(boa + sem_conferir + duvidosa + lixo) AS total FROM quebra_fontes WHERE dia >= ?
         GROUP BY origem HAVING total >= 20 AND lixo * 10 >= total * 3 ORDER BY lixo * 1.0 / total DESC LIMIT 3`
      )
      .all(atras(24 * 30).slice(0, 10)) as Array<{ origem: string; lixo: number; total: number }>;
    for (const f of ruins) add(`fonte-${f.origem}`, "alerta", `${f.origem}: ${Math.round((f.lixo / f.total) * 100)}% do que manda é lixo`, "/fontes", "Ver fontes");
  }

  const cupons = n("SELECT COUNT(*) AS n FROM cupons WHERE status = 'ativo' AND (reportes_expirado >= 2 OR (validade GLOB '????-??-??*' AND validade < ?))", new Date().toISOString().slice(0, 10));
  if (cupons) add("cupons", "alerta", `${plural(cupons, "cupom ativo já venceu", "cupons ativos já venceram")}`, "/cupons", "Ver cupons");

  return lista.sort((a, b) => Number(a.tom !== "ruim") - Number(b.tom !== "ruim"));
}

export interface NumerosDoDia {
  chegaram: number;
  boas: number;
  duvidosas: number;
  lixo: number;
  sairam: number;
  cliques: number;
  vendas: number;
  comissao: number;
}

export function numerosDesde(desde: string): NumerosDoDia {
  const db = getDbQuebra();
  const v = db
    .prepare(
      `SELECT COUNT(*) AS chegaram, COALESCE(SUM(q.veredito = 'boa'), 0) AS boas, COALESCE(SUM(q.veredito = 'duvidosa'), 0) AS duvidosas, COALESCE(SUM(q.veredito = 'lixo'), 0) AS lixo
       FROM ofertas o LEFT JOIN quebra q ON q.oferta_id = o.id WHERE o.exemplo = 0 AND o.criado_em >= ?`
    )
    .get(desde) as Pick<NumerosDoDia, "chegaram" | "boas" | "duvidosas" | "lixo">;
  const vendas = vendasDesde(desde).filter((x) => !/cancel/i.test(x.status));
  return {
    ...v,
    sairam: (db.prepare("SELECT COUNT(DISTINCT oferta_id) AS n FROM envios WHERE status = 'enviado' AND criado_em >= ?").get(desde) as { n: number }).n,
    cliques: (db.prepare("SELECT COUNT(*) AS n FROM cliques WHERE criado_em >= ?").get(desde) as { n: number }).n,
    vendas: vendas.length,
    comissao: Math.round(vendas.reduce((s, x) => s + x.comissao, 0) * 100) / 100,
  };
}

export const numerosDeHoje = () => numerosDesde(inicioDoDiaISO());
