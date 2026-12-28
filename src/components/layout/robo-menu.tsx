"use client";

import { useLayoutEffect, useRef } from "react";

/** O robo do menu: desce e sobe pendurado no cabo ate a aba da tela aberta. */
export function RoboMenu({ chave }: { chave: string }) {
  const robo = useRef<HTMLDivElement>(null);
  const corpo = useRef<HTMLSpanElement>(null);
  const olhos = useRef<HTMLSpanElement>(null);
  const onde = useRef<number | null>(null);

  useLayoutEffect(() => {
    const eu = robo.current;
    const lista = eu?.parentElement;
    if (!eu || !lista) return;

    const posicao = () => {
      const aba = lista.querySelector<HTMLElement>('.mn-aba[aria-current="page"]');
      const ramo = aba?.closest(".mn-ramo");
      // Grupo fechado: ele espera ao lado do nome do grupo
      const alvo = ramo && !ramo.classList.contains("is-on") ? ramo.previousElementSibling : aba;
      return alvo ? Math.round(alvo.getBoundingClientRect().top - lista.getBoundingClientRect().top) : null;
    };
    const parar = (y: number) => {
      onde.current = y;
      eu.style.opacity = "1";
      eu.style.transform = `translateY(${y}px)`;
    };

    const y = posicao();
    const antes = onde.current;
    onde.current = y;
    if (y === null) {
      eu.style.opacity = "0";
      return;
    }
    // Sai de onde ele esta agora, mesmo no meio de outra viagem
    const saida = antes === null ? y : new DOMMatrix(getComputedStyle(eu).transform).m42;
    [eu, corpo.current, olhos.current].forEach((e) => e?.getAnimations().forEach((a) => a.cancel()));
    parar(y);

    const distancia = Math.abs(saida - y);
    if (antes !== null && distancia > 4 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const viagem = Math.min(560, 260 + distancia * 0.8);
      const total = viagem + 420;
      const chegou = viagem / total;
      eu.animate([{ transform: `translateY(${saida}px)` }, { transform: `translateY(${y}px)` }], { duration: viagem, easing: "cubic-bezier(0.65, 0, 0.2, 1)" });
      // Viaja olhando para onde vai e balanca ao parar
      const olha = `translateY(${y > saida ? 3 : -3}px)`;
      olhos.current?.animate([{ transform: "none" }, { transform: olha, offset: 0.1 }, { transform: olha, offset: chegou * 0.9 }, { transform: "none" }], { duration: total });
      corpo.current?.animate(
        [{ transform: "none" }, { transform: "none", offset: chegou * 0.85 }, { transform: "rotate(7deg)", offset: chegou + 0.08 }, { transform: "rotate(-4deg)", offset: chegou + 0.2 }, { transform: "rotate(1.5deg)", offset: chegou + 0.32 }, { transform: "none" }],
        { duration: total, easing: "ease-in-out" }
      );
    }
    lista.querySelector('.mn-aba[aria-current="page"]')?.scrollIntoView({ block: "nearest" });

    // Os grupos abrem em 280 ms: ele acompanha
    let primeiro = true;
    const obs = new ResizeObserver(() => {
      if (primeiro) return void (primeiro = false);
      const agora = posicao();
      if (agora === null || agora === onde.current) return;
      eu.getAnimations().forEach((a) => a.cancel());
      parar(agora);
    });
    lista.querySelectorAll(".mn-ramo").forEach((r) => obs.observe(r));
    return () => obs.disconnect();
  }, [chave]);

  return (
    <div ref={robo} className="mn-robo" aria-hidden>
      <span ref={corpo} className="mn-corpo">
        <svg viewBox="0 0 36 42">
          <path fill="currentColor" d="M13 0h10v7H13Z" />
          <rect x="1" y="5" width="34" height="32" rx="11" fill="#f06526" />
          <rect x="5" y="11" width="26" height="17" rx="7" fill="#111318" />
          <rect x="15.5" y="31" width="5" height="1.8" rx=".9" fill="#111318" opacity=".45" />
        </svg>
        <span ref={olhos} className="mn-olhos" />
      </span>
    </div>
  );
}
