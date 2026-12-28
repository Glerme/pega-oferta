"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** Uma folha por cima da tela, para o que se abre de vez em quando: criar, ajustar, ver de perto. */
export function Folha({ titulo, larga, fechar, children }: { titulo: string; larga?: boolean; fechar: () => void; children: ReactNode }) {
  const caixa = useRef<HTMLElement>(null);
  const sair = useRef(fechar);
  sair.current = fechar;

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    caixa.current?.focus();
    document.body.style.overflow = "hidden";
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") return sair.current();
      if (e.key !== "Tab" || !caixa.current) return;
      const focos = [...caixa.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input:not(:disabled), select, textarea")];
      const [primeiro, ultimo] = [focos[0], focos[focos.length - 1]];
      if (e.shiftKey && (document.activeElement === primeiro || document.activeElement === caixa.current)) {
        e.preventDefault();
        ultimo?.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro?.focus();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", tecla);
      antes?.focus();
    };
  }, []);

  return (
    <div className="folha" onPointerDown={(e) => e.target === e.currentTarget && fechar()}>
      <section ref={caixa} tabIndex={-1} role="dialog" aria-modal="true" aria-label={titulo} className={larga ? "is-larga" : undefined}>
        <header>
          <h2>{titulo}</h2>
          <button type="button" onClick={fechar} aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="corpo">{children}</div>
      </section>
    </div>
  );
}
