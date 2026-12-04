"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { textoParaRede } from "@/lib/texto-redes";
import { REDES, SeloRede, Vazio, botao, reais, type Estado } from "./comum";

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
          <span key={i} className="break-all text-[#1d9bf0]">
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
  const exemplo = estado.exemplos[indice];
  const ligadas = useMemo(() => new Set(estado.destinos.map((d) => d.rede)), [estado.destinos]);
  const redes = ORDEM.slice().sort((a, b) => Number(ligadas.has(b)) - Number(ligadas.has(a)));

  if (!exemplo) {
    return (
      <div className="caixa">
        <Vazio titulo="Sem oferta para mostrar" texto="Assim que a primeira oferta com foto e preço chegar na fila, ela aparece aqui em cada rede." />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="caixa flex items-center gap-3 p-3 pl-4">
        <img src={exemplo.imagem_url} alt="" className="h-12 w-12 shrink-0 rounded-[10px] bg-white object-contain p-1 ring-1 ring-linha" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-tinta">{exemplo.titulo}</span>
          <span className="num text-xs text-tinta-3">{`${reais(exemplo.preco)} · oferta ${indice + 1} de ${estado.exemplos.length} da fila`}</span>
        </span>
        <button type="button" className={`${botao} w-9 px-0`} disabled={indice <= 0} onClick={() => setIndice((i) => i - 1)} aria-label="Oferta anterior">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={`${botao} w-9 px-0`}
          disabled={indice >= estado.exemplos.length - 1}
          onClick={() => setIndice((i) => i + 1)}
          aria-label="Próxima oferta"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="columns-1 gap-4 md:columns-2 xl:columns-3 [&>*]:mb-4">
        {redes.map((rede) => {
          const texto = textoParaRede(rede, exemplo, exemplo.mensagem);
          const canal = estado.canais.find((c) => c.rede === rede && ligadas.has(rede)) || estado.canais.find((c) => c.rede === rede);
          // O X conta qualquer link como 23 caracteres
          const tamanho = rede === "twitter" ? [...texto.replace(exemplo.url_afiliado, "")].length + (texto.includes(exemplo.url_afiliado) ? 23 : 0) : [...texto].length;
          const limite = LIMITES[rede];
          return (
            <article key={rede} className="caixa break-inside-avoid p-4">
              <header className="flex items-center gap-3">
                <SeloRede rede={rede} avatar={canal?.avatar} tamanho={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-tinta">{canal?.nome || "seu perfil"}</span>
                  <span className="text-xs text-tinta-3">{`${REDES[rede].nome} · ${ligadas.has(rede) ? "na Esteira" : "não ligado"}`}</span>
                </span>
                {limite && (
                  <span className={`num shrink-0 text-xs ${tamanho > limite ? "font-semibold text-erro" : "text-tinta-3"}`}>{`${tamanho}/${limite}`}</span>
                )}
              </header>
              <p className="mt-3 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-tinta">
                <TextoComLinks texto={texto} />
              </p>
              <div className="mt-3 flex h-40 items-center justify-center overflow-hidden rounded-[12px] bg-white ring-1 ring-linha">
                <img src={exemplo.imagem_url} alt="" className="h-full object-contain p-3" loading="lazy" />
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
