"use client";

import { ChevronDown, type Reply } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type ItemMenu = { nome: string; Icone: typeof Reply; fazer?: () => void; href?: string; perigo?: boolean };

/** Menu solto na tela, onde a pessoa clicou. Setas andam, Esc e clique fora fecham. */
export function MenuSolto({ rotulo, x, y, itens, topo, fechar }: { rotulo: string; x: number; y: number; itens: (ItemMenu | false | null | undefined)[]; topo?: ReactNode; fechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    // offset*: o tamanho final, sem a escala da animação de entrada.
    const { offsetWidth: l, offsetHeight: a } = ref.current!;
    setPos({ left: Math.max(8, Math.min(x, innerWidth - l - 8)), top: Math.max(8, Math.min(y, innerHeight - a - 8)) });
    ref.current!.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [x, y]);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") { fechar(); antes?.focus?.(); }
      const passo = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!passo) return;
      e.preventDefault();
      const bs = [...ref.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
      bs[(bs.indexOf(document.activeElement as HTMLElement) + passo + bs.length) % bs.length]?.focus();
    };
    document.addEventListener("keydown", tecla);
    addEventListener("resize", fechar);
    return () => {
      document.removeEventListener("keydown", tecla);
      removeEventListener("resize", fechar);
    };
  }, [fechar]);
  return createPortal(
    <div className="fixed inset-0 z-50" onPointerDown={(e) => e.target === e.currentTarget && fechar()} onContextMenu={(e) => { e.preventDefault(); fechar(); }}>
      <div ref={ref} role="menu" aria-label={rotulo} style={pos ?? { left: 0, top: 0, visibility: "hidden" }} className="wa-menu absolute max-h-[calc(100svh-16px)] w-[272px] overflow-y-auto rounded-2xl border border-linha bg-superficie p-1.5 shadow-xl">
        {topo}
        {itens.filter((i): i is ItemMenu => !!i).map(({ nome, Icone, fazer, href, perigo }) => {
          const dentro = <><Icone className="h-[18px] w-[18px]" />{nome}</>;
          const classe = `flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[15px] hover:bg-rebaixo focus-visible:bg-rebaixo ${perigo ? "text-erro" : ""}`;
          return href ? (
            <a key={nome} role="menuitem" href={href} download onClick={fechar} className={classe}>{dentro}</a>
          ) : (
            <button key={nome} type="button" role="menuitem" onClick={() => { fechar(); fazer?.(); }} className={classe}>{dentro}</button>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}

/** A setinha que abre o menu, ou o botão direito em cima do pai. */
export function useMenu() {
  const [em, setEm] = useState<{ x: number; y: number } | null>(null);
  const fechar = useCallback(() => setEm(null), []);
  const botao = (rotulo: string, classe: string) => (
    <button type="button" aria-label={rotulo} aria-haspopup="menu" onClick={(e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setEm({ x: r.left, y: r.bottom + 4 }); }} className={`grid h-7 w-7 place-items-center rounded-full ${classe}`}>
      <ChevronDown className="h-4 w-4" />
    </button>
  );
  return { em, fechar, botao, abrir: (x: number, y: number) => setEm({ x, y }) };
}
