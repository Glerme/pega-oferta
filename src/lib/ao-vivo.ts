"use client";

import { useEffect, useRef, useState } from "react";

/** Le `url` agora (ou so depois, se ja veio da pagina) e de tempos em tempos, com a janela na frente. Falhou: fica com o que tem. */
export function useLeitura<T>(url: string, cada: number, inicial: T | null = null): T | null {
  const [dado, setDado] = useState(inicial);
  const jaTem = useRef(inicial !== null);
  useEffect(() => {
    let fora = false;
    let ultima = jaTem.current ? Date.now() : 0;
    const ler = async () => {
      if (document.hidden || Date.now() - ultima < cada - 1000) return;
      ultima = Date.now();
      const r = await fetch(url, { cache: "no-store" }).catch(() => null);
      const novo = r?.ok ? ((await r.json().catch(() => null)) as T | null) : null;
      if (!fora && novo) setDado(novo);
    };
    ler();
    const relogio = setInterval(ler, cada);
    document.addEventListener("visibilitychange", ler);
    return () => {
      fora = true;
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", ler);
    };
  }, [url, cada]);
  return dado;
}
