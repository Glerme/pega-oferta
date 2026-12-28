import type { LeituraLoja } from "./leitura-loja";

/** boa: conferida na loja. sem_conferir: nada errado, mas a loja nao deixou ver. */
export type Veredito = "boa" | "sem_conferir" | "duvidosa" | "lixo";
export type Tom = "bom" | "neutro" | "alerta" | "ruim";
export interface Motivo {
  tom: Tom;
  texto: string;
}

export interface HistoricoPreco {
  leituras: number;
  dias: number;
  menor: number;
  maior: number;
  /** O preco do meio: quanto o produto costuma custar. */
  comum: number;
}

export interface ParaJulgar {
  preco: number;
  preco_antigo: number;
  cupom: string;
  /** Mensagem original: o preco pode depender de Pix, app ou assinatura. */
  texto: string;
  /** "" = o link leva a tag da pessoa. Texto = por que nao leva. */
  problema_link: string;
  loja: LeituraLoja;
  historico: HistoricoPreco;
}

export interface Julgamento {
  veredito: Veredito;
  motivos: Motivo[];
  /** Preco que vale daqui pra frente (acertado quando a loja ja esta mais barata). */
  preco: number;
  preco_antigo: number;
  desconto: number;
}

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const emReais = (v: number) => moeda.format(v).replace(/\u00a0/g, " ");
const pct = (preco: number, antigo: number) => (antigo > preco && preco > 0 ? Math.round((1 - preco / antigo) * 100) : 0);
const CONDICAO = /\bpix\b|no app|pelo app|assinatura|recorr[eê]ncia|programe e poupe|primeira compra|\bmoedas\b/i;

/** Historico que ja da para confiar: mais de uma semana olhando, com pelo menos 3 precos. */
export const historicoFirme = (h: HistoricoPreco) => h.leituras >= 3 && h.dias >= 7;

export function resumirHistorico(linhas: Array<{ preco: number; criado_em: string }>, agora = Date.now()): HistoricoPreco {
  const precos = linhas.map((l) => l.preco).filter((p) => p > 0).sort((a, b) => a - b);
  if (!precos.length) return { leituras: 0, dias: 0, menor: 0, maior: 0, comum: 0 };
  const meio = Math.floor(precos.length / 2);
  const comum = precos.length % 2 ? precos[meio] : (precos[meio - 1] + precos[meio]) / 2;
  const primeira = Math.min(...linhas.map((l) => Date.parse(l.criado_em)).filter(Number.isFinite));
  return {
    leituras: precos.length,
    dias: Math.max(0, Math.floor((agora - primeira) / 86_400_000)),
    menor: precos[0],
    maior: precos[precos.length - 1],
    comum: Math.round(comum * 100) / 100,
  };
}

/** Junta link, loja e historico numa decisao so, sempre com o porque. */
export function julgar(p: ParaJulgar): Julgamento {
  const motivos: Motivo[] = [];
  const diz = (tom: Tom, texto: string) => motivos.push({ tom, texto });
  let { preco, preco_antigo } = p;
  let conferida = false;

  if (p.problema_link) diz("ruim", p.problema_link);

  if (p.loja.estado === "acabou") diz("ruim", p.loja.motivo || "Acabou na loja");
  else if (p.loja.estado === "sem_acesso") diz("neutro", p.loja.motivo || "A loja não deixou conferir");
  else {
    const naLoja = p.loja.preco;
    if (!(preco > 0)) {
      preco = naLoja;
      conferida = true;
      diz("bom", `Veio sem preço: na loja está ${emReais(naLoja)}`);
    } else if (naLoja <= preco * 1.02 + 0.5) {
      conferida = true;
      if (naLoja < preco * 0.5) {
        conferida = false;
        diz("alerta", `Anunciaram ${emReais(preco)}, mas a loja mostra só ${emReais(naLoja)}`);
      } else if (naLoja < preco * 0.98) {
        diz("bom", `Ficou mais barata: de ${emReais(preco)} para ${emReais(naLoja)}`);
        preco = naLoja;
      } else diz("bom", `Preço confere na loja: ${emReais(naLoja)}`);
    } else if (p.cupom && naLoja <= preco * 1.6) {
      diz("neutro", `Só fecha com o cupom ${p.cupom}: sem ele está ${emReais(naLoja)}`);
    } else if (CONDICAO.test(p.texto) && naLoja <= preco * 1.25) {
      diz("neutro", `O preço tem condição (Pix, app ou assinatura): sem ela está ${emReais(naLoja)}`);
    } else if (naLoja <= preco * 1.25) {
      diz("alerta", `Subiu de ${emReais(preco)} para ${emReais(naLoja)}`);
    } else diz("ruim", `A promoção acabou: era ${emReais(preco)}, agora está ${emReais(naLoja)}`);

    // O "de" da propria loja vale mais que o da mensagem
    if (conferida && p.loja.preco_antigo > 0 && preco_antigo > p.loja.preco_antigo * 1.05) {
      diz("neutro", `O "de" era exagero: ${emReais(preco_antigo)} na mensagem, ${emReais(p.loja.preco_antigo)} na loja`);
      preco_antigo = p.loja.preco_antigo;
    } else if (conferida && !(preco_antigo > preco)) preco_antigo = p.loja.preco_antigo;
  }

  const desconto = pct(preco, preco_antigo);
  const h = p.historico;
  let menorPreco = false;
  if (preco > 0 && historicoFirme(h)) {
    menorPreco = preco <= h.menor;
    if (menorPreco) diz("bom", `Menor preço em ${h.dias} dias`);
    else if (desconto >= 15 && preco > h.comum * 0.97) {
      diz("alerta", `Desconto de enfeite: diz -${desconto}%, mas costuma custar ${emReais(h.comum)}`);
    } else if (preco < h.comum * 0.9) diz("bom", `Abaixo do normal: costuma custar ${emReais(h.comum)}`);
  }
  if (!conferida && desconto >= 90) diz("alerta", `-${desconto}% é bom demais: pode ser preço lido errado`);
  if (conferida && desconto < 5 && !p.cupom && !menorPreco) diz("alerta", "Sem desconto de verdade");
  if (!(preco > 0) && !p.cupom) diz("alerta", "Veio sem preço");

  const tem = (tom: Tom) => motivos.some((m) => m.tom === tom);
  const veredito: Veredito = tem("ruim") ? "lixo" : tem("alerta") ? "duvidosa" : conferida ? "boa" : "sem_conferir";
  const ordem: Tom[] = ["ruim", "alerta", "bom", "neutro"];
  motivos.sort((a, b) => ordem.indexOf(a.tom) - ordem.indexOf(b.tom));
  return { veredito, motivos, preco, preco_antigo, desconto };
}

/** O que passa da sala sem voce olhar. "desligado" = conferencia desligada (tudo passa). */
export type Rigor = "desligado" | "boas" | "normal" | "tudo";
export const passaSozinha = (v: Veredito, rigor: Rigor) =>
  rigor === "desligado" ? true : rigor === "tudo" ? v !== "lixo" : v === "boa" || (rigor === "normal" && v === "sem_conferir");
