import type { Nivel } from "./api-tokens";
import { CANAIS, canalDoDestino, canalValido, type Canal } from "./canais";
import { criarOferta } from "./criar-oferta";
import { abrirNotas, fichaDa } from "./curadoria";
import type { Oferta } from "./db";
import { anotar, desfazer, getDbDiario, lerDiario, retratoDaEsteira } from "./diario";
import { emModoTeste } from "./disparador";
import { destinosDaOferta, destinosDoFunil } from "./funil";
import { enviarDoGrupo, moverNaEsteira } from "./grupos";
import { lerOfertas, saidasDaOferta, type FiltroEstado, type OrdemOfertas } from "./ofertas-tela";
import { oQueEstaSeguro, segurar } from "./pausas";
import { lerLista } from "./quebra";
import { vendasDesde } from "./rastreio";
import { numerosDesde, numerosDeHoje, oQueArrumar } from "./saude";
import type { Motivo } from "./veredito";

// O que um agente de fora (Claude, ChatGPT, Grok, n8n) pode fazer no painel. Ele nunca passa por cima de voce: nao libera oferta com
// problema de preco, nao solta o que voce segurou e nao escreve texto livre para ninguem.

interface Ferramenta {
  nome: string;
  nivel: Nivel;
  descricao: string;
  campos?: Record<string, { type: "string" | "integer"; description: string; enum?: string[] }>;
  obrigatorios?: string[];
  fazer: (a: Record<string, unknown>, quem: string) => unknown;
}
/** Pedido que nao da para atender. O agente recebe o motivo e pode tentar outra coisa. */
export class ErroAgente extends Error {}

const texto = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const numero = (v: unknown, padrao: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v)) || padrao));
const IDS_CANAIS = CANAIS.map((c) => c.id);
const CANAL = { type: "string" as const, description: "Só este canal. Vazio: todos.", enum: IDS_CANAIS as string[] };
const ID = { type: "string" as const, description: "O id da oferta, que vem em procurar_ofertas." };
const PORQUE = { type: "string" as const, description: "Por que você está fazendo isso, em uma frase. Aparece no diário da pessoa." };

function pegar(id: unknown): Oferta {
  const o = getDbDiario().prepare("SELECT * FROM ofertas WHERE id = ? AND exemplo = 0 AND status != 'descartada'").get(texto(id)) as unknown as Oferta | undefined;
  if (!o) throw new ErroAgente("Não achei essa oferta, ou ela já venceu.");
  return o;
}
/** O que falta para a oferta poder andar. "" = pode. So a pessoa libera o que a Sala de quebra segurou. */
function presa(o: Oferta): string {
  const q = getDbDiario().prepare("SELECT passa, motivos FROM quebra WHERE oferta_id = ?").get(o.id) as { passa: number | null; motivos: string } | undefined;
  if (!q || q.passa === 1) return "";
  if (q.passa === null) return "O preço ainda está sendo conferido. Tente de novo em um minuto.";
  return `A Sala de quebra segurou: ${lerLista<Motivo>(q.motivos)[0]?.texto || "preço sem confirmar"}. Só a pessoa libera, no painel.`;
}
const alvosDa = (o: Oferta, canal?: Canal) => destinosDaOferta(o.id).filter((d) => (!canal || canalDoDestino(d.jid) === canal) && d.status !== "enviada");

export const FERRAMENTAS: Ferramenta[] = [
  {
    nome: "resumo",
    nivel: "ler",
    descricao: "Como está a operação: números de hoje e da semana, o que está segurado e o que precisa ser arrumado.",
    fazer: async () => {
      const seguro = oQueEstaSeguro();
      return {
        hoje: numerosDeHoje(),
        semana: numerosDesde(new Date(Date.now() - 7 * 86_400_000).toISOString()),
        segurado: { tudo: seguro.tudo, canais: [...seguro.canais], lojas: seguro.lojas },
        modo_teste: emModoTeste(),
        destinos: destinosDoFunil().map((d) => ({ nome: d.nome, canal: canalDoDestino(d.jid), sai_sozinho: d.auto })),
        para_arrumar: (await oQueArrumar()).map((p) => p.texto),
      };
    },
  },
  {
    nome: "procurar_ofertas",
    nivel: "ler",
    descricao: "Lista ofertas com nota de 0 a 100, quanto a pessoa ganha por venda e onde cada uma está.",
    campos: {
      busca: { type: "string", description: "Parte do nome ou do cupom." },
      estado: { type: "string", description: "espera: segurada até a pessoa liberar. fila: vai sair. saiu: já postada. fora: não combinou com nenhum destino.", enum: ["todas", "espera", "fila", "saiu", "fora"] },
      ordem: { type: "string", description: "novas, nota ou ganho.", enum: ["novas", "nota", "ganho"] },
      dias: { type: "integer", description: "De quantos dias para cá, de 1 a 30." },
      quantas: { type: "integer", description: "De 1 a 50." },
    },
    fazer: (a) => {
      const r = lerOfertas({
        estado: (["todas", "espera", "fila", "saiu", "fora"] as FiltroEstado[]).find((e) => e === a.estado) || "todas",
        ordem: (["novas", "nota", "ganho"] as OrdemOfertas[]).find((o) => o === a.ordem) || "nota",
        dias: numero(a.dias, 1, 1, 30),
        busca: texto(a.busca, 80),
        quantas: numero(a.quantas, 20, 1, 50),
      });
      return {
        total: r.total,
        ofertas: r.itens.map((o) => ({ id: o.id, titulo: o.titulo, loja: o.loja, preco: o.preco, desconto_pct: o.desconto_pct, cupom: o.cupom, nota: o.nota, ganho: o.ganho || null, segurada: o.sala === "espera" ? o.motivo : "", canais: o.canais })),
      };
    },
  },
  {
    nome: "ver_oferta",
    nivel: "ler",
    descricao: "Tudo de uma oferta: de onde veio a nota, a avaliação na loja, o link com a tag e a situação em cada destino.",
    campos: { id: ID },
    obrigatorios: ["id"],
    fazer: (a) => {
      const o = pegar(a.id);
      const { partes, nota, ganho, porque } = abrirNotas()(o);
      const saidas = saidasDaOferta(o.id);
      return {
        id: o.id, titulo: o.titulo, loja: o.loja, preco: o.preco, preco_antigo: o.preco_antigo, cupom: o.cupom, link: o.url_afiliado, chegou: o.criado_em, nota, ganho: ganho || null, porque_da_ia: porque,
        partes_da_nota: partes, na_loja: fichaDa(o.id), presa: presa(o),
        destinos: destinosDaOferta(o.id).map((d) => ({ nome: d.nome, canal: canalDoDestino(d.jid), status: d.status, motivo: d.motivo, saiu_em: saidas[d.jid]?.em || null })),
      };
    },
  },
  {
    nome: "vendas",
    nivel: "ler",
    descricao: "Vendas e comissão no período, e os produtos que mais renderam.",
    campos: { dias: { type: "integer", description: "De 1 a 90." } },
    fazer: (a) => {
      const vendas = vendasDesde(new Date(Date.now() - numero(a.dias, 30, 1, 90) * 86_400_000).toISOString()).filter((v) => !/cancel/i.test(v.status));
      const por = new Map<string, { produto: string; vendas: number; comissao: number }>();
      for (const v of vendas) {
        const p = por.get(v.produto) || { produto: v.produto, vendas: 0, comissao: 0 };
        por.set(v.produto, { ...p, vendas: p.vendas + 1, comissao: Math.round((p.comissao + v.comissao) * 100) / 100 });
      }
      return { vendas: vendas.length, comissao: Math.round(vendas.reduce((s, v) => s + v.comissao, 0) * 100) / 100, produtos: [...por.values()].sort((x, y) => y.comissao - x.comissao).slice(0, 20) };
    },
  },
  { nome: "diario", nivel: "ler", descricao: "O que a IA e os agentes fizeram por último, com o motivo.", fazer: () => lerDiario(40) },
  {
    nome: "colar_oferta",
    nivel: "fila",
    descricao: "Cria uma oferta a partir de um link de produto ou de um texto com link. Ela ganha a tag da pessoa e passa pela conferência de preço antes de andar.",
    campos: { texto: { type: "string", description: "O link, ou o texto da promoção com o link." }, porque: PORQUE },
    obrigatorios: ["texto"],
    fazer: async (a, quem) => {
      const t = texto(a.texto, 4_000);
      if (!/https?:\/\//i.test(t)) throw new ErroAgente("Falta o link do produto.");
      const r = await criarOferta({ texto: t, origem: quem });
      if ("erro" in r) throw new ErroAgente(r.erro === "repetida" ? "Essa oferta já está no painel." : "O painel ainda não terminou de ser configurado.");
      anotar({ quem, fez: `Colou a oferta ${r.oferta.titulo}`, porque: texto(a.porque, 300), ofertaId: r.oferta.id });
      return { id: r.oferta.id, titulo: r.oferta.titulo, preco: r.oferta.preco, loja: r.oferta.loja };
    },
  },
  {
    nome: "por_na_fila",
    nivel: "fila",
    descricao: "Põe a oferta na fila dos destinos. Ela sai quando chegar a vez, nos destinos que saem sozinhos.",
    campos: { id: ID, canal: CANAL, porque: PORQUE },
    obrigatorios: ["id", "porque"],
    fazer: (a, quem) => mexer(a, quem, "fila"),
  },
  {
    nome: "tirar_da_fila",
    nivel: "fila",
    descricao: "Tira a oferta da fila dos destinos. A pessoa pode desfazer no diário.",
    campos: { id: ID, canal: CANAL, porque: PORQUE },
    obrigatorios: ["id", "porque"],
    fazer: (a, quem) => mexer(a, quem, "descartada"),
  },
  {
    nome: "segurar",
    nivel: "fila",
    descricao: "Para os envios sozinhos, de tudo ou de um canal. Soltar, só a pessoa no painel.",
    campos: { canal: CANAL, porque: PORQUE },
    obrigatorios: ["porque"],
    fazer: (a, quem) => {
      const c = CANAIS.find((x) => x.id === canalValido(a.canal));
      if (a.canal && !c) throw new ErroAgente("Esse canal não existe.");
      const alvo = c ? `canal:${c.id}` : "tudo";
      const seguro = oQueEstaSeguro();
      if (seguro.tudo || (c && seguro.canais.has(c.id))) return { ok: true, detalhe: "Já estava segurado." };
      segurar(alvo, c ? c.nome : "Tudo", "");
      anotar({ quem, fez: c ? `Segurou ${c.nome}` : "Segurou tudo", porque: texto(a.porque, 300), volta: { pausa: alvo } });
      return { ok: true, detalhe: "Segurado." };
    },
  },
  {
    nome: "desfazer",
    nivel: "fila",
    descricao: "Desfaz uma coisa que você mesmo fez, pelo id do diário.",
    campos: { id: { type: "string", description: "O id da linha do diário." } },
    obrigatorios: ["id"],
    fazer: (a, quem) => {
      const id = texto(a.id);
      const l = getDbDiario().prepare("SELECT quem, volta FROM diario WHERE id = ?").get(id) as { quem: string; volta: string } | undefined;
      if (l?.quem !== quem) throw new ErroAgente("Você só desfaz o que você mesmo fez.");
      if (l.volta.includes('"pausa"')) throw new ErroAgente("Só a pessoa solta o que está segurado.");
      return desfazer(id);
    },
  },
  {
    nome: "enviar_agora",
    nivel: "enviar",
    descricao: "Posta a oferta agora nos destinos. Respeita horário, limite do dia e intervalo da pessoa. Mensagem enviada não volta.",
    campos: { id: ID, canal: CANAL, porque: PORQUE },
    obrigatorios: ["id", "porque"],
    fazer: async (a, quem) => {
      const o = pegar(a.id);
      const motivo = presa(o);
      if (motivo) throw new ErroAgente(motivo);
      if (a.canal && !canalValido(a.canal)) throw new ErroAgente("Esse canal não existe.");
      const seguro = oQueEstaSeguro();
      if (seguro.tudo) throw new ErroAgente("A pessoa segurou tudo: nada sai até ela soltar no painel.");
      if (seguro.lojas.includes(o.loja)) throw new ErroAgente("A pessoa segurou essa loja.");
      const alvos = alvosDa(o, canalValido(a.canal)).filter((d) => !seguro.canais.has(canalDoDestino(d.jid)) && !seguro.grupos.has(d.jid));
      if (!alvos.length) throw new ErroAgente("Nenhum destino livre: já saiu ou está segurado.");
      const saiu: string[] = [];
      const ficou: Array<{ nome: string; motivo: string }> = [];
      const prazo = Date.now() + 45_000;
      for (const d of alvos) {
        // O programa do outro lado desiste de esperar: melhor contar o que deu tempo
        if (Date.now() > prazo) {
          ficou.push({ nome: d.nome, motivo: "Não deu tempo nesta chamada. Chame de novo para continuar." });
          continue;
        }
        const r = await enviarDoGrupo(d.jid, { ofertaId: o.id, sozinho: true });
        if (r.enviadas) saiu.push(d.nome);
        else ficou.push({ nome: d.nome, motivo: r.detalhe });
      }
      if (saiu.length) anotar({ quem, fez: `Postou ${o.titulo} em ${saiu.join(", ")}`, porque: texto(a.porque, 300), ofertaId: o.id });
      return { saiu, ficou };
    },
  },
];

function mexer(a: Record<string, unknown>, quem: string, para: "fila" | "descartada") {
  const o = pegar(a.id);
  const motivo = para === "fila" ? presa(o) : "";
  if (motivo) throw new ErroAgente(motivo);
  if (a.canal && !canalValido(a.canal)) throw new ErroAgente("Esse canal não existe.");
  const alvos = alvosDa(o, canalValido(a.canal)).filter((d) => (para === "fila" ? d.status !== "fila" : d.status === "fila"));
  if (!alvos.length) return { ok: true, detalhe: para === "fila" ? "Já estava na fila ou já saiu." : "Não estava em nenhuma fila." };
  const antes = retratoDaEsteira([o.id], alvos.map((d) => d.jid));
  for (const d of alvos) moverNaEsteira(d.jid, o.id, para, quem);
  const onde = alvos.map((d) => d.nome).join(", ");
  anotar({ quem, fez: para === "fila" ? `Pôs ${o.titulo} na fila de ${onde}` : `Tirou ${o.titulo} da fila de ${onde}`, porque: texto(a.porque, 300), ofertaId: o.id, volta: { esteira: antes } });
  return { ok: true, destinos: alvos.map((d) => d.nome) };
}
