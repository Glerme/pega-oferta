"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export type Tema = "claro" | "escuro";
const CHAVE = "pega-oferta:tema";
const EVENTO = "pega-oferta:tema";

/** Tema valendo agora: o escolhido ou, sem escolha, o do sistema. */
function temaAtual(): Tema {
  const t = document.documentElement.getAttribute("data-tema");
  if (t === "claro" || t === "escuro") return t;
  try {
    const salvo = localStorage.getItem(CHAVE);
    if (salvo === "claro" || salvo === "escuro") return salvo;
  } catch {
    /* sem storage */
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro";
}

/** Troca o tema sem cada elemento mudar num ritmo, e avisa os outros botoes de tema. */
export function aplicarTema(t: Tema) {
  const raiz = document.documentElement;
  raiz.classList.add("trocando-tema");
  raiz.setAttribute("data-tema", t);
  void raiz.offsetHeight;
  try {
    localStorage.setItem(CHAVE, t);
  } catch {
    /* sem storage */
  }
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: t }));
  requestAnimationFrame(() => requestAnimationFrame(() => raiz.classList.remove("trocando-tema")));
}

export function useTema(): Tema {
  const [tema, setTema] = useState<Tema>("claro");
  useEffect(() => {
    const ler = () => setTema(temaAtual());
    try {
      const salvo = localStorage.getItem(CHAVE);
      if (salvo === "claro" || salvo === "escuro") document.documentElement.setAttribute("data-tema", salvo);
    } catch {
      /* sem storage */
    }
    ler();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    window.addEventListener(EVENTO, ler);
    window.addEventListener("storage", ler);
    mq.addEventListener("change", ler);
    return () => {
      window.removeEventListener(EVENTO, ler);
      window.removeEventListener("storage", ler);
      mq.removeEventListener("change", ler);
    };
  }, []);
  return tema;
}

/** Pilula de tema: lua e sol, o ativo preenchido. */
export function PilulaTema({ className = "inline-flex" }: { className?: string }) {
  const tema = useTema();
  return (
    <div role="radiogroup" aria-label="Tema" className={`items-center gap-1 rounded-full border border-linha bg-superficie p-1 ${className}`}>
      {(
        [
          ["escuro", "Tema escuro", Moon],
          ["claro", "Tema claro", Sun],
        ] as const
      ).map(([id, nome, Icone]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={tema === id}
          aria-label={nome}
          title={nome}
          onClick={() => tema !== id && aplicarTema(id)}
          className={`grid h-8 w-8 place-items-center rounded-full transition-colors ${
            tema === id ? "bg-acao text-acao-texto" : "text-tinta-3 hover:text-tinta"
          }`}
        >
          <Icone className="h-4 w-4" />
        </button>
      ))}
    </div>
  );
}
