"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface GavetaProps {
  aberta: boolean;
  aoFechar?: () => void;
  onFechar?: () => void;
  sobrelinha?: string;
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
  navegacao?: ReactNode;
  rodape?: ReactNode;
}

export function Gaveta({
  aberta,
  aoFechar,
  onFechar,
  sobrelinha,
  titulo,
  subtitulo,
  children,
  navegacao,
  rodape,
}: GavetaProps) {
  const fechar = aoFechar || onFechar;
  const acaoFechar = useRef(fechar);
  acaoFechar.current = fechar;
  const painel = useRef<HTMLElement>(null);
  const fecharBotao = useRef<HTMLButtonElement>(null);
  const tituloId = useId();

  useEffect(() => {
    if (!aberta) return;
    const origem = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    const onKey = (e: KeyboardEvent) => {
      const gavetas = document.querySelectorAll("[data-gaveta]");
      if (e.defaultPrevented || painel.current !== gavetas[gavetas.length - 1]) return;
      if (e.key === "Escape") {
        e.preventDefault();
        acaoFechar.current?.();
      }
      if (e.key !== "Tab") return;
      const controles = [...painel.current.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, a[href], summary, [tabindex="0"]',
      )].filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length);
      const primeiro = controles[0];
      const ultimo = controles.at(-1);
      if (!painel.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? ultimo : primeiro)?.focus();
      } else if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault();
        ultimo?.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro?.focus();
      }
    };
    document.body.style.overflow = "hidden";
    fecharBotao.current?.focus();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      origem?.focus();
    };
  }, [aberta]);

  if (!aberta) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Fechar painel lateral"
        tabIndex={-1}
        onClick={fechar}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
      />
      <aside ref={painel} data-gaveta role="dialog" aria-modal="true" aria-labelledby={tituloId}
        className={`gaveta-entra relative z-10 flex h-full w-full flex-col border-l border-linha bg-superficie shadow-2xl ${navegacao ? "md:max-w-[500px]" : "max-w-[480px]"}`}>
        <div className={`flex shrink-0 items-start justify-between gap-4 border-b border-linha ${navegacao ? "bg-fundo px-4 py-3 md:px-5 md:py-4" : "hachura px-6 py-5"}`}>
          <div>
            {sobrelinha && <p className={navegacao ? "mb-1 text-[11px] font-bold tracking-wide text-tinta-2 uppercase" : "sobrelinha mb-1"}>{sobrelinha}</p>}
            <h2 id={tituloId} className="font-display text-xl font-bold text-tinta">{titulo}</h2>
            {subtitulo && <p className="mt-1 text-xs text-tinta-3">{subtitulo}</p>}
          </div>
          <button
            type="button"
            onClick={fechar}
            ref={fecharBotao}
            aria-label="Fechar"
            className={`grid shrink-0 place-items-center rounded-[10px] border border-linha bg-superficie text-tinta-3 transition hover:border-tinta-3 hover:text-tinta ${navegacao ? "size-11 md:size-9" : "size-9"}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {navegacao}
        <div className={`min-h-0 flex-1 overflow-y-auto ${navegacao ? "px-4 py-3 md:px-5" : "px-6 py-5"}`}>{children}</div>
        {rodape}
      </aside>
    </div>
  );
}
