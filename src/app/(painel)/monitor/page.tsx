"use client";

import { useCallback, useEffect, useState } from "react";
import { nomeLoja, reais } from "@/components/funil/comum";
import { useAssunto } from "@/components/galpao/balcao";
import { Folha } from "@/components/galpao/folha";
import { Precos } from "@/components/quebra/raio-x";
import { Aviso } from "@/components/ui/aviso";
import { ExternalLink, Plus, RefreshCw, X } from "lucide-react";

interface MonitorPreco {
  id: string;
  titulo: string;
  url: string;
  loja: string;
  imagem_url: string;
  preco_atual: number;
  preco_alvo: number;
  menor_preco: number;
  ativo: number;
  status: "monitorando" | "alvo_atingido" | "erro";
  ultimo_check: string;
  precos: Array<{ em: string; preco: number }>;
}

export default function MonitorPage() {
  const [monitores, setMonitores] = useState<MonitorPreco[]>([]);
  const [carregou, setCarregou] = useState(false);
  const [escolhido, abrir] = useAssunto();
  const [checagemGlobal, setChecagemGlobal] = useState(false);
  const [checandoId, setChecandoId] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [url, setUrl] = useState("");
  const [titulo, setTitulo] = useState("");
  const [precoAlvo, setPrecoAlvo] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const res = await fetch("/api/monitor");
    const data = (await res.json()) as { monitores: MonitorPreco[] };
    setMonitores(data.monitores || []);
    setCarregou(true);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim() || !precoAlvo) return;
    setSalvando(true);
    setAviso(null);
    try {
      const res = await fetch("/api/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          titulo: titulo.trim(),
          preco_alvo: Number(precoAlvo.replace(",", ".")),
        }),
      });
      if (res.ok) {
        setUrl("");
        setTitulo("");
        setPrecoAlvo("");
        abrir("");
        setAviso("Pronto, estou de olho.");
        await carregar();
      } else {
        const d = (await res.json().catch(() => ({}))) as { erro?: string };
        setAviso(d.erro || "Erro ao adicionar monitor.");
      }
    } finally {
      setSalvando(false);
    }
  }

  async function checar(id?: string) {
    if (id) setChecandoId(id);
    else setChecagemGlobal(true);
    setAviso(null);
    try {
      const res = await fetch("/api/monitor/checar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : {}),
      });
      const data = (await res.json()) as { checados?: number; resultado?: { alvo_atingido?: boolean } };
      if (id) {
        setAviso(
          data.resultado?.alvo_atingido
            ? "Bateu o preço! A oferta já está no funil."
            : "Preço conferido."
        );
      } else {
        setAviso(`${data.checados ?? 0} preços conferidos.`);
      }
      await carregar();
    } finally {
      setChecandoId(null);
      setChecagemGlobal(false);
    }
  }

  async function remover(id: string) {
    await fetch(`/api/monitor?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    abrir("");
    await carregar();
  }

  // Quem bateu o preco vem primeiro
  const ordenados = [...monitores].sort((a, b) => Number(b.status === "alvo_atingido") - Number(a.status === "alvo_atingido"));

  return (
    <>
      <Aviso texto={aviso} aoFechar={() => setAviso(null)} />
      <div className="tela">
        <div className="tela-topo">
          <button type="button" onClick={() => abrir("novo")} className="fn-bot is-forte">
            <Plus className="h-4 w-4" /> Vigiar produto
          </button>
          {monitores.length > 1 && (
            <button type="button" onClick={() => checar()} disabled={checagemGlobal} className="fn-bot">
              <RefreshCw className={`h-4 w-4 ${checagemGlobal ? "animate-spin" : ""}`} /> {checagemGlobal ? "Olhando" : "Olhar todos"}
            </button>
          )}
        </div>
        {carregou && ordenados.length === 0 && <p className="vazio">Cole o link de um produto e diga quanto quer pagar. Quando chegar no preço, ele cai no funil.</p>}
        <ul className="pr">
          {ordenados.map((m) => {
            const bateu = m.status === "alvo_atingido";
            const tem = m.preco_atual > 0;
            // Da esquerda (o que voce quer pagar) para a direita (o preco de agora)
            const teto = Math.max(m.preco_atual, m.preco_alvo) * 1.08;
            const base = Math.min(...[m.preco_alvo, m.preco_atual, m.menor_preco].filter((v) => v > 0)) * 0.85;
            const em = (v: number) => `${((v - base) / (teto - base)) * 100}%`;
            return (
              <li key={m.id} className={`chapa ${bateu ? "is-bateu" : ""}`}>
                <a href={m.url} target="_blank" rel="noreferrer" aria-label={`Abrir ${m.titulo} na loja`} className="foto">
                  {m.imagem_url && <img src={m.imagem_url} alt="" />}
                </a>
                <div className="pr-diz">
                  <small>{nomeLoja(m.loja)}</small>
                  <h2>{m.titulo}</h2>
                  <p className="num">
                    <strong>{tem ? reais(m.preco_atual) : "Esperando a loja"}</strong>
                    <span>{bateu ? "Bateu o seu preço" : tem ? `Faltam ${reais(Math.max(0, m.preco_atual - m.preco_alvo))}` : ""}</span>
                  </p>
                  {m.precos.length > 1 ? (
                    <Precos precos={m.precos} anunciado={m.preco_atual} />
                  ) : (
                    tem && (
                      <div className="pr-regua num" role="img" aria-label={`Você quer pagar ${reais(m.preco_alvo)}. Agora está ${reais(m.preco_atual)}.`}>
                        <i className="is-faixa" style={{ width: em(m.preco_alvo) }} />
                        <i className="is-agora" style={{ left: em(m.preco_atual) }} />
                        <span style={{ left: em(m.preco_alvo) }}>{`Você quer ${reais(m.preco_alvo)}`}</span>
                      </div>
                    )
                  )}
                  <div className="pr-acoes">
                    <button type="button" onClick={() => checar(m.id)} disabled={checandoId === m.id} className="fn-bot">
                      <RefreshCw className={`h-4 w-4 ${checandoId === m.id ? "animate-spin" : ""}`} /> {checandoId === m.id ? "Olhando" : "Olhar agora"}
                    </button>
                    <a href={m.url} target="_blank" rel="noreferrer" className="fn-bot">
                      <ExternalLink className="h-4 w-4" /> Loja
                    </a>
                    <button type="button" onClick={() => remover(m.id)} aria-label={`Parar de vigiar ${m.titulo}`} title="Parar de vigiar" className="fn-bot is-icone is-perigo">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {escolhido === "novo" && (
        <Folha titulo="Vigiar produto" fechar={() => abrir("")}>
          <form onSubmit={adicionar} className="formu">
            <label>
              Link do produto
              <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.amazon.com.br/dp/..." className="campo" />
            </label>
            <label>
              Quanto você quer pagar
              <input inputMode="decimal" required value={precoAlvo} onChange={(e) => setPrecoAlvo(e.target.value)} placeholder="249,90" className="num campo" />
            </label>
            <label>
              Nome, se quiser trocar o da loja
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} className="campo" />
            </label>
            <button type="submit" disabled={salvando} className="fn-bot is-forte">
              {salvando ? "Lendo a loja" : "Começar a vigiar"}
            </button>
          </form>
        </Folha>
      )}
    </>
  );
}
