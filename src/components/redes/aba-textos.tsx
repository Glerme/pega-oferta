"use client";

import { useMemo, useState } from "react";
import { textoParaRede } from "@/lib/texto-redes";
import { REDES, SeloRede, TrocarExemplo, type Estado } from "./comum";

const LIMITES: Record<string, number> = { twitter: 280, bluesky: 300, threads: 500, mastodon: 500 };
const ORDEM = ["twitter", "threads", "bluesky", "facebook", "linkedin", "mastodon"];

/** Texto do post com os links destacados e encurtados, como a rede mostra. */
function TextoComLinks({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(/(https?:\/\/\S+)/).map((parte, i) => {
        if (i % 2 === 0) return <span key={i}>{parte}</span>;
        const curto = parte.replace(/^https?:\/\/(www\.)?/, "");
        return (
          <span key={i} className="break-all text-[var(--wa-link)]">
            {curto.length > 30 ? `${curto.slice(0, 30)}…` : curto}
          </span>
        );
      })}
    </>
  );
}

/** Como a mesma oferta sai em cada rede de texto: tamanho certo para cada uma, link inteiro com a tag. */
export function AbaTextos({ estado }: { estado: Estado }) {
  const [indice, setIndice] = useState(0);
  const [escolhida, setEscolhida] = useState("");
  const exemplo = estado.exemplos[indice];
  const ligadas = useMemo(() => new Set(estado.destinos.map((d) => d.rede)), [estado.destinos]);
  const redes = ORDEM.slice().sort((a, b) => Number(ligadas.has(b)) - Number(ligadas.has(a)));

  if (!exemplo) return <p className="balcao-vazio">Quando chegar oferta com foto e preço, ela aparece aqui do jeito que sai em cada rede.</p>;

  const rede = escolhida || redes[0];
  const texto = textoParaRede(rede, exemplo, exemplo.mensagem);
  const canal = estado.canais.find((c) => c.rede === rede && ligadas.has(rede)) || estado.canais.find((c) => c.rede === rede);
  // O X conta qualquer link como 23 caracteres
  const tamanho = rede === "twitter" ? [...texto.replace(exemplo.url_afiliado, "")].length + (texto.includes(exemplo.url_afiliado) ? 23 : 0) : [...texto].length;
  const limite = LIMITES[rede];
  return (
    <div className="post-redes">
      <div role="radiogroup" aria-label="Rede" className="troca">
        {redes.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={r === rede} onClick={() => setEscolhida(r)}>
            {REDES[r].nome}
          </button>
        ))}
      </div>
      <TrocarExemplo exemplos={estado.exemplos} indice={indice} trocar={setIndice} />
      <article>
        <header>
          <SeloRede rede={rede} avatar={canal?.avatar} tamanho={46} />
          <b>{canal?.nome || "seu perfil"}</b>
          {limite && <span className={`num ${tamanho > limite ? "is-teto" : ""}`}>{`${tamanho} de ${limite} letras`}</span>}
        </header>
        <p>
          <TextoComLinks texto={texto} />
        </p>
        <img src={exemplo.imagem_url} alt="" />
      </article>
    </div>
  );
}
