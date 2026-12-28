"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Hand, Play, Search, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { MarcaCanal } from "@/components/marca-canal";
import { RascunhoCarrossel } from "@/components/rascunho-carrossel";
import { CANAIS, ehCanalDoZap, type Canal } from "@/lib/canais";
import { paraOnde } from "@/lib/para-onde";
import { Cartao, Linha, LinhaVenda } from "./cartao";
import { enviarPara, LOJAS, moverFila, pedir, reais, type CartaoFunil, type DadosFunil, type Etapa } from "./comum";
import { DetalheOferta } from "./detalhe";
import { TravasEnvio } from "./travas";
import { ComCaminho } from "@/components/ui/com-caminho";

const ETAPAS: Array<{ id: Etapa; nome: string; mostra: number }> = [
  { id: "chegou", nome: "Chegou", mostra: 3 },
  { id: "fila", nome: "Na fila", mostra: 9 },
  { id: "saiu", nome: "Saiu", mostra: 8 },
  { id: "vendeu", nome: "Vendeu", mostra: 8 },
];

const DE: Record<Canal, string> = { whatsapp: "do WhatsApp", telegram: "do Telegram", redes: "das redes" };

/** O ultimo funil visto de cada canal: voltar para ca mostra na hora e atualiza em seguida. */
const guardado: Partial<Record<Canal, DadosFunil>> = {};

export function TelaFunil({ canal, canais, nichos, pendencias }: { canal: Canal; canais: Record<Canal, boolean>; pendencias: React.ReactNode; nichos: Array<{ id: string; nome: string }> }) {
  const c = CANAIS.find((x) => x.id === canal)!;
  const [dados, setDados] = useState<DadosFunil | null>(guardado[canal] ?? null);
  const [dias, setDias] = useState(1);
  const [destino, setDestino] = useState("");
  const [loja, setLoja] = useState("");
  const [nicho, setNicho] = useState("");
  const [busca, setBusca] = useState("");
  const [verFiltros, setVerFiltros] = useState(false);
  /** Quantas ofertas cada etapa mostra, quando voce pede mais. */
  const [mostrar, setMostrar] = useState<Partial<Record<Etapa, number>>>({});
  const [etapa, setEtapa] = useState<Etapa>("fila");
  const [aberta, setAberta] = useState("");
  const [verTravas, setVerTravas] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; ok: boolean } | null>(null);
  /** Conta os envios que deram certo: cada um corre pela linha da fila ate o Saiu. */
  const [partiu, setPartiu] = useState(0);
  const pedido = useRef(0);
  const versao = useRef("");

  const avisar = useCallback((texto: string, ok = true) => setAviso({ texto, ok }), []);

  // Os avisos de horario e limite apontam para #horario em qualquer canal
  useEffect(() => {
    const ler = () => {
      if (location.hash !== "#horario") return;
      setVerTravas(true);
      window.history.replaceState(null, "", location.pathname + location.search);
    };
    ler();
    window.addEventListener("hashchange", ler);
    return () => window.removeEventListener("hashchange", ler);
  }, [canal]);
  const fecharDetalhe = useCallback(() => setAberta(""), []);
  const fecharTravas = useCallback(() => setVerTravas(false), []);

  const carregar = useCallback(async () => {
    const vez = ++pedido.current;
    const q = new URLSearchParams({ canal, dias: String(dias), destino, loja, nicho, q: busca });
    const r = await pedir(`/api/funil?${q}`, "GET");
    // So vale a resposta do ultimo filtro escolhido
    if (vez !== pedido.current) return;
    if (r.total) {
      // Nada mudou desde a ultima vez: nao redesenha a tela
      const esta = `${r.versao}|${q}`;
      if (r.versao && versao.current === esta) return;
      versao.current = esta;
      setDados(r as unknown as DadosFunil);
      if (dias === 1 && !destino && !loja && !nicho && !busca) guardado[canal] = r as unknown as DadosFunil;
    } else avisar(String(r.erro || "Não consegui abrir o funil."), false);
  }, [canal, dias, destino, loja, nicho, busca, avisar]);

  useEffect(() => {
    const espera = window.setTimeout(carregar, busca ? 250 : 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && carregar(), 10_000);
    return () => {
      window.clearTimeout(espera);
      window.clearInterval(id);
    };
  }, [carregar, busca]);

  useEffect(() => {
    if (!aviso) return;
    const id = window.setTimeout(() => setAviso(null), paraOnde(aviso.texto) ? 15_000 : aviso.ok ? 5_000 : 9_000);
    return () => window.clearTimeout(id);
  }, [aviso]);

  async function segurar(sim: boolean) {
    const r = await pedir("/api/pausas", "POST", { canal, segurar: sim });
    if (!r.ok) avisar(String(r.erro || "Não deu certo."), false);
    else avisar(sim ? `${c.nome} segurado: nada sai sozinho.` : `${c.nome} solto.`);
    await carregar();
  }

  async function enviar(o: CartaoFunil) {
    setOcupado(o.oferta_id);
    const r = await enviarPara(o.oferta_id, o.jid);
    avisar(r.texto, r.ok);
    if (r.ok) setPartiu((n) => n + 1);
    await carregar();
    setOcupado("");
  }

  async function mover(o: CartaoFunil, para: "voltar" | "descartar") {
    setOcupado(o.oferta_id);
    await moverFila(o.oferta_id, o.jid, para);
    await carregar();
    setOcupado("");
  }

  const filtros = [destino, loja, nicho].filter(Boolean).length;
  const filtrando = Boolean(filtros || busca);
  const total = dados?.total;
  const vazio: Record<Etapa, React.ReactNode> = {
    chegou: "Nada esperando você.",
    fila: dados?.destinos.length ? "Fila vazia." : <Link href={c.destinos}>Escolher {c.destino}</Link>,
    saiu: "Nada saiu ainda.",
    vendeu: <Link href="/rastreamento">Ligar as vendas</Link>,
  };
  const titulo = !total
    ? c.nome
    : total.fila
      ? `${total.fila} na fila ${DE[canal]}`
      : `Fila ${DE[canal]} vazia`;

  return (
    <div className={`fn is-${canal}`}>
      <h1 className="fn-titulo">
        <MarcaCanal canal={canal} tamanho={52} />
        {titulo}
      </h1>
      {pendencias}

      <div className="fn-barra">
        <label className="fn-busca">
          <span className="sr-only">Buscar produto ou cupom</span>
          <Search className="h-[18px] w-[18px]" />
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Produto ou cupom" />
        </label>
        <button type="button" onClick={() => setDias(dias === 1 ? 7 : 1)} className="fn-bot" title={dias === 1 ? "Ver 7 dias" : "Ver só hoje"}>
          {dias === 1 ? "Hoje" : "7 dias"}
        </button>
        <button type="button" aria-expanded={verFiltros} onClick={() => setVerFiltros(!verFiltros)} className="fn-bot">
          <SlidersHorizontal className="h-4 w-4" /> Filtrar{filtros ? ` (${filtros})` : ""}
        </button>
        <button type="button" onClick={() => setVerTravas(true)} className="fn-bot">
          <ShieldCheck className="h-4 w-4" /> Horário e limites
        </button>
        {dados?.seguro === "tudo" ? (
          <Link href="/ia#arrumar" className="fn-bot is-seguro">
            <Hand className="h-4 w-4" /> Tudo segurado
          </Link>
        ) : (
          <button type="button" onClick={() => segurar(!dados?.seguro)} disabled={!dados} className={`fn-bot ${dados?.seguro ? "is-seguro" : ""}`}>
            {dados?.seguro ? <Play className="h-4 w-4" /> : <Hand className="h-4 w-4" />} {dados?.seguro ? "Soltar" : "Segurar"}
          </button>
        )}
      </div>

      {verFiltros && (
        <div className="fn-filtros">
          <select value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Destino" className="campo">
            <option value="">Todos os destinos</option>
            {dados?.destinos.map((d) => (
              <option key={d.jid} value={d.jid}>
                {d.nome}
                {ehCanalDoZap(d.jid) ? " (canal)" : ""}
              </option>
            ))}
          </select>
          <select value={loja} onChange={(e) => setLoja(e.target.value)} aria-label="Loja" className="campo">
            <option value="">Todas as lojas</option>
            {Object.entries(LOJAS).map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
          <select value={nicho} onChange={(e) => setNicho(e.target.value)} aria-label="Nicho" className="campo">
            <option value="">Todos os nichos</option>
            {nichos.map((n) => (
              <option key={n.id} value={n.id}>
                {n.nome}
              </option>
            ))}
          </select>
        </div>
      )}

      {canal === "redes" && (
        <div className="mb-5">
          <RascunhoCarrossel />
        </div>
      )}

      <div className="fn-painel">
        {ETAPAS.map((e) => {
          const lista = dados?.[e.id] ?? [];
          const quantos = mostrar[e.id] ?? e.mostra;
          const n = total?.[e.id] ?? 0;
          return (
            <section key={e.id} aria-label={e.nome} className={`fn-etapa is-${e.id} ${etapa === e.id ? "is-aberta" : ""}`}>
              <header>
                <button type="button" aria-pressed={etapa === e.id} onClick={() => setEtapa(e.id)} className="fn-cab">
                  <span>{e.nome}</span>
                  <strong key={total ? n : "espera"} className="num">
                    {total ? n.toLocaleString("pt-BR") : "–"}
                  </strong>
                </button>
                {e.id === "vendeu" && total && total.comissao > 0 && <b className="num fn-grana">{reais(total.comissao)}</b>}
                <span className="fn-linha" aria-hidden>
                  {e.id === "fila" && partiu > 0 && <i key={partiu} />}
                </span>
              </header>
              <div className="fn-lista">
                {!dados ? (
                  <div aria-busy className="foto w-full" />
                ) : lista.length === 0 ? (
                  <p className="fn-vazio">{filtrando ? "Nada com esse filtro." : vazio[e.id]}</p>
                ) : e.id === "vendeu" ? (
                  dados.vendeu.slice(0, quantos).map((v) => <LinhaVenda key={v.id} v={v} />)
                ) : e.id === "saiu" ? (
                  dados.saiu.slice(0, quantos).map((c) => <Linha key={c.oferta_id} c={c} aoAbrir={() => setAberta(c.oferta_id)} />)
                ) : (
                  dados[e.id]
                    .slice(0, quantos)
                    .map((c) => (
                      <Cartao
                        key={c.oferta_id}
                        c={c}
                        etapa={e.id as "chegou" | "fila"}
                        ocupado={ocupado === c.oferta_id}
                        aoAbrir={() => setAberta(c.oferta_id)}
                        aoEnviar={() => enviar(c)}
                        aoMover={(para) => mover(c, para)}
                      />
                    ))
                )}
              </div>
              {lista.length > quantos && (
                <button type="button" onClick={() => setMostrar((m) => ({ ...m, [e.id]: quantos + e.mostra * 2 }))} className="fn-mais">
                  Mais {lista.length - quantos}
                </button>
              )}
            </section>
          );
        })}
      </div>

      {aberta && <DetalheOferta id={aberta} canais={canais} aoFechar={fecharDetalhe} aoMudar={carregar} avisar={avisar} />}
      {verTravas && <TravasEnvio aoFechar={fecharTravas} aoSalvar={fecharTravas} avisar={avisar} />}
      {aviso && (
        <p role="status" className={`aviso-solto ${aviso.ok ? "" : "aviso-erro"}`}>
          <ComCaminho texto={aviso.texto} aoIr={() => setAviso(null)} />
        </p>
      )}
    </div>
  );
}
