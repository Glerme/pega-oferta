"use client";

import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { pedir } from "@/components/funil/comum";
import type { ResponderNaTela } from "@/lib/responder-sozinho";
import { ComCaminho } from "@/components/ui/com-caminho";

const PRESO: Record<string, string> = {
  tudo: "Você segurou tudo: ninguém recebe resposta.",
  teste: "O modo teste está ligado: nada sai.",
  conversas: "As Conversas estão desligadas.",
  ia: "A IA está desligada: só o link do grupo e as ofertas são respondidos.",
  teto: "A IA chegou no teto de hoje: só o link do grupo e as ofertas são respondidos.",
};

type Mudanca = { ligado?: boolean; modo?: "pedidos" | "ia"; grupos?: string[]; sobre?: string };

/** Resposta automatica para quem chama no WhatsApp. */
export function ResponderQuemChama({ responder: r, carregar }: { responder: ResponderNaTela; carregar: () => Promise<void> }) {
  const [erro, setErro] = useState("");
  async function mudar(corpo: Mudanca) {
    const x = await pedir("/api/ia", "POST", { acao: "responder", ...corpo });
    setErro(x.erro ? String(x.erro) : "");
    await carregar();
  }
  const usados = r.grupos.filter((g) => g.usa).map((g) => g.id);
  const escolhas = <T,>(nome: string, atual: T, opcoes: Array<[T, string]>, fazer: (v: T) => void) => (
    <div className="troca" role="radiogroup" aria-label={nome}>
      {opcoes.map(([v, texto]) => (
        <button key={texto} type="button" role="radio" aria-checked={atual === v} onClick={() => fazer(v)}>
          {texto}
        </button>
      ))}
    </div>
  );
  return (
    <section className="linhas">
      <ul>
        <li>
          <span>Resposta automática</span>
          {escolhas("Resposta automática", r.ligado, [[true, "Ligada"], [false, "Desligada"]], (ligado) => mudar({ ligado }))}
        </li>
        <li>
          <span>Responde o quê</span>
          {escolhas<"pedidos" | "ia">("Responde o quê", r.modo, [["pedidos", "Link e ofertas"], ["ia", "Tudo, com IA"]], (modo) => mudar({ modo }))}
        </li>
        {r.modo === "ia" && (
          <li className="is-alto">
            <label htmlFor="responder-sobre">O que a IA pode contar</label>
            <textarea id="responder-sobre" key={r.sobre} className="campo" rows={4} maxLength={1500} defaultValue={r.sobre} placeholder="Ex.: o grupo é grátis, só promoção conferida, umas 20 por dia." onBlur={(e) => e.target.value.trim() !== r.sobre && mudar({ sobre: e.target.value })} />
          </li>
        )}
      </ul>

      <h3>Grupos do convite</h3>
      {r.grupos.length ? (
        <ol className="ia-grupos">
          {r.grupos.map((g, i) => (
            <li key={g.id} className={g.usa ? "" : "is-fora"}>
              <b className="num">{g.usa ? i + 1 : ""}</b>
              <span>{g.nome}</span>
              <em className={`num ${g.cheio ? "is-cheio" : ""}`}>{g.cheio ? "Cheio" : g.pessoas ? `${g.pessoas.toLocaleString("pt-BR")} de ${g.cabem.toLocaleString("pt-BR")}` : ""}</em>
              <button
                type="button"
                className="ia-sobe"
                aria-label={`Subir ${g.nome}`}
                title="Subir"
                disabled={!g.usa || i === 0}
                onClick={() => {
                  const nova = [...usados];
                  [nova[i - 1], nova[i]] = [nova[i], nova[i - 1]];
                  mudar({ grupos: nova });
                }}
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" role="switch" className="chave" aria-checked={g.usa} aria-label={`Mandar o convite de ${g.nome}`} onClick={() => mudar({ grupos: g.usa ? usados.filter((x) => x !== g.id) : [...usados, g.id] })} />
            </li>
          ))}
        </ol>
      ) : (
        <Link href="/cascata" className="fn-bot">Escolher grupos</Link>
      )}
      {(erro || r.preso) && (
        <p role="status" className="balcao-erro">
          <ComCaminho texto={erro || PRESO[r.preso]} />
        </p>
      )}
    </section>
  );
}
