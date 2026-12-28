"use client";

import { useEffect, useState } from "react";

export type Tema = "claro" | "escuro";
const CHAVE = "pega-oferta:tema";
const EVENTO = "pega-oferta:tema";

/** Tema valendo agora: o escolhido ou, sem escolha, o do sistema. */
function temaAtual(): Tema {
  const t = document.documentElement.getAttribute("data-tema");
  if (t === "claro" || t === "escuro") return t;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro";
}

let vez = 0;
/** O tema ja pedido que o navegador ainda nao pos na tela. */
let pedido: Tema | null = null;

/** Troca o tema sem piscar: onde o navegador deixa, o novo se dissolve por cima do antigo. */
export function aplicarTema(t: Tema) {
  if (t === (pedido ?? temaAtual())) return;
  pedido = t;
  const raiz = document.documentElement;
  const minha = ++vez;
  const trocar = () => {
    if (minha === vez) pedido = null;
    raiz.dataset.tema = t;
    try {
      localStorage.setItem(CHAVE, t);
    } catch {
      /* sem storage */
    }
    window.dispatchEvent(new CustomEvent(EVENTO, { detail: t }));
  };
  // Clicou de novo no meio da troca: so a ultima limpa a tela
  const fim = () => requestAnimationFrame(() => requestAnimationFrame(() => minha === vez && raiz.classList.remove("trocando-tema", "tema-abrindo")));
  raiz.classList.add("trocando-tema");
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    trocar();
    return fim();
  }
  raiz.classList.add("tema-abrindo");
  document.startViewTransition(trocar).finished.finally(fim);
}

export function useTema(): Tema {
  const [tema, setTema] = useState<Tema>("claro");
  useEffect(() => {
    const ler = () => setTema(temaAtual());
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
