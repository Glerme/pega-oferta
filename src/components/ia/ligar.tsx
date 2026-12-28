"use client";

import { useState } from "react";
import { pedir } from "@/components/funil/comum";
import { custoDeMil, PROVEDORES, type ProvedorIa } from "@/lib/ia/modelo";
import { ComCaminho } from "@/components/ui/com-caminho";

/** Os que tem preco conhecido primeiro, do mais barato ao mais caro. */
const comPreco = (provedor: ProvedorIa, modelos: string[]) =>
  modelos
    .map((m) => ({ m, usd: provedor === "compativel" ? null : custoDeMil(provedor, m) }))
    .sort((a, b) => (a.usd ?? Infinity) - (b.usd ?? Infinity) || a.m.localeCompare(b.m));

/** Escolhe a IA, cola a chave, escolhe o modelo. So fica ligada depois de responder um teste. */
export function LigarIa({ aoLigar, reserva = false }: { aoLigar: () => void; reserva?: boolean }) {
  const [provedor, setProvedor] = useState<ProvedorIa | "">("");
  const [chave, setChave] = useState("");
  const [url, setUrl] = useState("http://127.0.0.1:11434/v1");
  const [modelos, setModelos] = useState<string[] | null>(null);
  const [modelo, setModelo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const local = provedor === "compativel";

  function escolher(p: ProvedorIa) {
    setProvedor(p);
    setChave("");
    setModelos(null);
    setModelo("");
    setErro("");
  }

  async function seguir(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setErro("");
    const r = await pedir("/api/ia", "POST", { acao: modelos ? "ligar" : "modelos", provedor, chave, url, modelo, reserva });
    setOcupado(false);
    if (r.erro) return setErro(String(r.erro));
    if (r.ia) return aoLigar();
    setModelos((r.modelos as string[]) ?? []);
    setModelo(String(r.modelo || ""));
  }

  return (
    <section className="ia-ligar">
      {!reserva && (
        <div className="estado-desligado mb-4">
          <span className="estado-desligado-selo">Desligado por padrão · Seguro</span>
          <p className="mt-2 text-sm text-tinta-2">
            Enquanto a IA estiver desligada, nenhuma chamada paga é feita. Curadoria, piloto, resumo e respostas automáticas continuam desligados.
          </p>
        </div>
      )}
      <h2>{reserva ? "Quem assume se ela falhar?" : "Qual IA você usa?"}</h2>
      <div className="ia-opcoes" role="radiogroup" aria-label="Qual IA você usa?">
        {(Object.keys(PROVEDORES) as ProvedorIa[]).map((p) => (
          <button key={p} type="button" role="radio" aria-checked={provedor === p} onClick={() => escolher(p)}>
            {PROVEDORES[p].nome}
          </button>
        ))}
      </div>
      {provedor && (
        <form onSubmit={seguir}>
          {local ? (
            <label>
              Endereço
              <input className="campo" value={url} onChange={(e) => { setUrl(e.target.value); setModelos(null); }} spellCheck={false} />
            </label>
          ) : (
            <label>
              <span>
                Chave
                <a href={PROVEDORES[provedor].onde} target="_blank" rel="noreferrer noopener">
                  Pegar a chave
                </a>
              </span>
              <input className="campo" type="password" value={chave} onChange={(e) => { setChave(e.target.value); setModelos(null); }} autoComplete="off" spellCheck={false} autoFocus />
            </label>
          )}
          {modelos && (
            <label>
              Modelo
              {modelos.length ? (
                <select className="campo" value={modelo} onChange={(e) => setModelo(e.target.value)} autoFocus>
                  <option value="" disabled>Escolha um</option>
                  {comPreco(provedor, modelos).map(({ m, usd }) => (
                    <option key={m} value={m}>
                      {m}
                      {usd != null && ` (mil respostas: uns US$ ${usd.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`}
                    </option>
                  ))}
                </select>
              ) : (
                <input className="campo" value={modelo} onChange={(e) => setModelo(e.target.value)} spellCheck={false} autoFocus />
              )}
            </label>
          )}
          {erro && <p className="balcao-erro"><ComCaminho texto={erro} /></p>}
          <button type="submit" className="fn-bot is-forte" disabled={ocupado || (!local && !chave.trim()) || (modelos !== null && !modelo.trim())}>
            {ocupado ? "Conferindo" : modelos ? "Ligar" : "Continuar"}
          </button>
        </form>
      )}
    </section>
  );
}
