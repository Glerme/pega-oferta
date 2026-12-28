import type { FichaLoja } from "./leitura-loja";
import type { HistoricoPreco, Veredito } from "./veredito";

/**
 * A nota de 0 a 100 de uma oferta. E uma so no sistema inteiro: Ofertas, filas, redes e IA.
 * Modulo puro (sem banco). O que nao se sabe vale metade e aparece como nao sabido: nunca vira chute.
 */
export interface DadosNota {
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  imagem_url?: string;
}

/** O que o painel sabe alem do que veio na mensagem. */
export interface Fatos {
  veredito: Veredito | "";
  /** A pessoa conferiu e liberou na mao. */
  liberada: boolean;
  historico: HistoricoPreco;
  ficha: FichaLoja | null;
  /** Comissao em %. 0 = nao se sabe. */
  comissao: number;
  /** Vendas deste produto com os seus links. */
  vendas: number;
  cliques: number;
  /** Quanta gente pediu por ele em Pedidos. */
  pedidos: number;
  /** True quando a conferencia de preco (Sala de quebra) esta desligada. */
  conferenciaDesligada?: boolean;
}

export interface ParteDaNota {
  nome: "Preço" | "Produto" | "Seu ganho" | "Procura";
  pontos: number;
  max: number;
  texto: string;
  sabe: boolean;
}

export interface Nota {
  nota: number;
  partes: ParteDaNota[];
  /** Quanto cai para voce se vender uma. 0 = nao se sabe. */
  ganho: number;
}

export const SEM_FATOS: Fatos = {
  veredito: "",
  liberada: false,
  historico: { leituras: 0, dias: 0, menor: 0, maior: 0, comum: 0 },
  ficha: null,
  comissao: 0,
  vendas: 0,
  cliques: 0,
  pedidos: 0,
};

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const reais = (v: number) => moeda.format(v).replace(/\u00a0/g, " ");
const inteiro = (v: number) => v.toLocaleString("pt-BR");
const entre = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const conta = (n: number, um: string, varios: string) => `${inteiro(n)} ${n === 1 ? um : varios}`;

/** Desconto da oferta: o informado ou o calculado pelo preco antigo. */
export function descontoDaOferta(o: Pick<DadosNota, "preco" | "preco_antigo" | "desconto_pct">): number {
  const informado = Number(o.desconto_pct) || 0;
  if (informado > 0) return Math.min(99, Math.round(informado));
  if (o.preco_antigo && o.preco > 0 && o.preco_antigo > o.preco) return Math.round((1 - o.preco / o.preco_antigo) * 100);
  return 0;
}

const MAX = { preco: 40, produto: 30, ganho: 20, procura: 10 };

function notaDoPreco(o: DadosNota, f: Fatos): ParteDaNota {
  const parte = (pontos: number, texto: string, sabe = true): ParteDaNota => ({ nome: "Preço", pontos: Math.round(entre(pontos, 0, MAX.preco)), max: MAX.preco, texto, sabe });
  const h = f.historico;
  const desconto = descontoDaOferta(o);
  // O preco que a gente viu no tempo vale mais que qualquer "de" da mensagem
  if (o.preco > 0 && h.leituras >= 3 && h.dias >= 7 && h.comum > 0) {
    const queda = 1 - o.preco / h.comum;
    if (o.preco <= h.menor && queda > 0.02) return parte(28 + queda * 40, `Menor preço em ${h.dias} dias, ${Math.round(queda * 100)}% abaixo do comum`);
    if (queda >= 0.05) return parte(14 + queda * 60, `${Math.round(queda * 100)}% abaixo do comum, que é ${reais(h.comum)}`);
    return parte(6, desconto >= 15 ? `Diz -${desconto}%, mas sempre custa perto de ${reais(h.comum)}` : `Está no preço de sempre, ${reais(h.comum)}`);
  }
  const firme = f.veredito === "boa" || f.liberada || (f.veredito === "" && f.conferenciaDesligada !== false);
  const cupom = o.cupom.trim() ? 4 : 0;
  if (!desconto) return parte(cupom + 4, cupom ? "Só o cupom, sem preço de antes" : "Sem desconto", firme);
  if (firme) {
    const label =
      f.veredito === "boa"
        ? `-${desconto}% confirmado na loja`
        : f.liberada
        ? `-${desconto}%, liberado por você`
        : `-${desconto}% informado na oferta`;
    return parte((Math.min(desconto, 60) / 60) * 32 + cupom, label, f.veredito === "boa" || f.liberada);
  }
  return parte((Math.min(desconto, 60) / 60) * 20 + cupom, `Diz -${desconto}%, ninguém conferiu`, false);
}

function notaDoProduto({ ficha }: Fatos): ParteDaNota {
  const parte = (pontos: number, texto: string, sabe = true): ParteDaNota => ({ nome: "Produto", pontos: Math.round(entre(pontos, 0, MAX.produto)), max: MAX.produto, texto, sabe });
  if (!ficha || (!ficha.avaliacoes && !ficha.compras_mes)) return parte(MAX.produto / 2, ficha ? "Ninguém avaliou ainda" : "A loja não mostrou avaliação", false);
  // Poucas avaliacoes provam pouco: 5 estrelas de 3 pessoas ficam perto do meio
  const estrelas = ficha.avaliacoes ? (ficha.avaliacoes * ficha.estrelas + 40 * 4) / (ficha.avaliacoes + 40) : 4;
  const vende = ficha.compras_mes ? entre(Math.log10(ficha.compras_mes) / 3.3, 0, 1) * 10 : 3;
  const texto = [
    ficha.avaliacoes && `${ficha.estrelas.toLocaleString("pt-BR")} de 5 em ${conta(ficha.avaliacoes, "avaliação", "avaliações")}`,
    ficha.compras_mes && `mais de ${conta(ficha.compras_mes, "compra", "compras")} no mês`,
  ].filter(Boolean).join(", ");
  return parte(entre((estrelas - 3.5) / 1.2, 0, 1) * 20 + vende, texto[0].toUpperCase() + texto.slice(1));
}

function notaDoGanho(o: DadosNota, f: Fatos, ganho: number): ParteDaNota {
  const parte = (pontos: number, texto: string, sabe = true): ParteDaNota => ({ nome: "Seu ganho", pontos: Math.round(entre(pontos, 0, MAX.ganho)), max: MAX.ganho, texto, sabe });
  if (!(f.comissao > 0) || !(o.preco > 0)) return parte(MAX.ganho / 2, f.comissao > 0 ? "Sem preço não dá para saber" : "Falta a sua comissão nessa loja", false);
  // R$ 1 ja conta; de R$ 30 para cima e o maximo
  return parte((Math.log10(1 + ganho) / Math.log10(31)) * MAX.ganho, `${reais(ganho)} por venda, com ${f.comissao.toLocaleString("pt-BR")}%`);
}

function notaDaProcura(f: Fatos): ParteDaNota {
  const texto = [
    f.pedidos && `${conta(f.pedidos, "pessoa pediu", "pessoas pediram")}`,
    f.vendas && `${conta(f.vendas, "venda sua", "vendas suas")}`,
    f.cliques && `${conta(f.cliques, "clique", "cliques")}`,
  ].filter(Boolean).join(", ");
  return { nome: "Procura", pontos: f.pedidos || f.vendas ? 10 : f.cliques ? Math.min(9, 6 + f.cliques) : 5, max: MAX.procura, texto: texto || "Ainda não saiu daqui", sabe: Boolean(texto) };
}

export function notaOferta(o: DadosNota, f: Fatos = SEM_FATOS): Nota {
  const ganho = f.comissao > 0 && o.preco > 0 ? Math.round(o.preco * f.comissao) / 100 : 0;
  const partes = [notaDoPreco(o, f), notaDoProduto(f), notaDoGanho(o, f, ganho), notaDaProcura(f)];
  const soma = partes.reduce((t, p) => t + p.pontos, 0);
  // Preco com problema na loja: nada compensa, a nao ser voce ter liberado
  const teto = f.liberada ? 100 : f.veredito === "lixo" ? 15 : f.veredito === "duvidosa" ? 45 : 100;
  return { nota: Math.min(teto, soma), partes, ganho };
}
