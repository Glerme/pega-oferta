"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/** Moldura das cenas. Fora da tela ou com a aba escondida, tudo para. */
export function CenaViva({ className, style, children }: { className: string; style?: CSSProperties; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const eu = el.current;
    if (!eu) return;
    let visivel = true;
    const ajustar = () => eu.classList.toggle("is-fora", !visivel || document.hidden);
    const obs = new IntersectionObserver(([e]) => {
      visivel = e.isIntersecting;
      ajustar();
    });
    obs.observe(eu);
    document.addEventListener("visibilitychange", ajustar);
    return () => {
      obs.disconnect();
      document.removeEventListener("visibilitychange", ajustar);
    };
  }, []);
  return (
    <div ref={el} aria-hidden className={className} style={style}>
      {children}
    </div>
  );
}
