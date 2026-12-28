"use client";

import { ArrowLeft, ArrowRight, Download, Forward, Reply, X, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Mensagem } from "@/lib/conversas";
import { hora, rotuloDia, urlDe } from "./pecas";

/** Foto ou video em tela cheia: setas passam, roda e clique aproximam, arrastar para baixo fecha. */
export function Visor({ fotos, id, nome, trocar, fechar, responder, encaminhar }: { fotos: Mensagem[]; id: string; nome: string; trocar: (id: string) => void; fechar: () => void; responder: (m: Mensagem) => void; encaminhar: (m: Mensagem) => void }) {
  const i = fotos.findIndex((f) => f.id === id);
  const m = fotos[i];
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const arrasto = useRef<{ x: number; y: number; px: number; py: number; andou: boolean } | null>(null);
  const palco = useRef<HTMLDivElement>(null);
  const ir = useCallback((d: number) => { const n = fotos[i + d]; if (n) trocar(n.id); }, [fotos, i, trocar]);
  const ajustar = useCallback((z: number) => { const n = Math.min(5, Math.max(1, z)); setZoom(n); if (n === 1) setPos({ x: 0, y: 0 }); }, []);
  useEffect(() => { setZoom(1); setPos({ x: 0, y: 0 }); }, [id]);
  useEffect(() => { if (!m) fechar(); }, [m, fechar]);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    palco.current?.focus();
    return () => { document.body.style.overflow = ""; antes?.focus?.(); };
  }, []);
  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
      else if (e.key === "ArrowLeft") ir(-1);
      else if (e.key === "ArrowRight") ir(1);
      else if (e.key === "+" || e.key === "=") ajustar(zoom + 0.5);
      else if (e.key === "-") ajustar(zoom - 0.5);
    };
    document.addEventListener("keydown", t);
    return () => document.removeEventListener("keydown", t);
  }, [fechar, ir, ajustar, zoom]);
  // O React liga "wheel" como passivo: sem isto a página de trás rolaria junto.
  useEffect(() => {
    const el = palco.current!;
    const roda = (e: WheelEvent) => { e.preventDefault(); setZoom((z) => { const n = Math.min(5, Math.max(1, z * (e.deltaY < 0 ? 1.12 : 0.89))); if (n === 1) setPos({ x: 0, y: 0 }); return n; }); };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, []);
  if (!m) return null;
  const foto = m.tipo === "imagem";
  const botao = "grid h-11 w-11 place-items-center rounded-full text-white hover:bg-white/15 disabled:opacity-30";
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={"Foto da conversa"} className="fundo-entra fixed inset-0 z-50 flex flex-col bg-[#0b0d1a]/95 text-white">
      <header className="flex items-center gap-1 px-3 py-2">
        <p className="min-w-0 flex-1 truncate px-2 text-[15px]"><b className="font-semibold">{m.minha ? "Você" : nome}</b> <span className="text-white/75">{rotuloDia(m.em)}, {hora(m.em)}</span></p>
        {foto && <button type="button" className={`${botao} hidden sm:grid`} onClick={() => ajustar(zoom - 0.5)} disabled={zoom === 1} aria-label={"Diminuir"}><ZoomOut className="h-5 w-5" /></button>}
        {foto && <button type="button" className={`${botao} hidden sm:grid`} onClick={() => ajustar(zoom + 0.5)} disabled={zoom === 5} aria-label={"Aumentar"}><ZoomIn className="h-5 w-5" /></button>}
          <button type="button" className={botao} onClick={() => { fechar(); responder(m); }} aria-label="Responder"><Reply className="h-5 w-5" /></button>
        <button type="button" className={botao} onClick={() => { fechar(); encaminhar(m); }} aria-label={"Encaminhar"}><Forward className="h-5 w-5" /></button>
        <a className={botao} href={urlDe(m.arquivo)} download aria-label={"Baixar"}><Download className="h-5 w-5" /></a>
        <button type="button" className={botao} onClick={fechar} aria-label={"Fechar"}><X className="h-6 w-6" /></button>
      </header>
      <div
        ref={palco}
        tabIndex={-1}
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden outline-none"
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button,video")) return; arrasto.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y, andou: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          const a = arrasto.current;
          if (!a) return;
          if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 6) a.andou = true;
          if (zoom > 1) setPos({ x: a.px + e.clientX - a.x, y: a.py + e.clientY - a.y });
        }}
        onPointerCancel={() => { arrasto.current = null; }}
        onPointerUp={(e) => {
          const a = arrasto.current;
          arrasto.current = null;
          if (!a) return;
          const dx = e.clientX - a.x;
          if (zoom === 1 && a.andou) return void (Math.abs(dx) > 60 ? ir(dx < 0 ? 1 : -1) : e.clientY - a.y > 90 && fechar());
          if (a.andou) return;
          const img = palco.current!.querySelector("img")?.getBoundingClientRect();
          const dentro = img && e.clientX >= img.left && e.clientX <= img.right && e.clientY >= img.top && e.clientY <= img.bottom;
          if (!dentro) fechar();
          else if (zoom > 1) ajustar(1);
          else {
            // Aproxima no ponto clicado.
            const r = palco.current!.getBoundingClientRect();
            setZoom(2.5);
            setPos({ x: (r.left + r.width / 2 - e.clientX) * 1.5, y: (r.top + r.height / 2 - e.clientY) * 1.5 });
          }
        }}
      >
        {foto ? (
          <img src={urlDe(m.arquivo)} alt={m.texto || "Foto"} draggable={false} style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${zoom})` }} className={`absolute inset-0 m-auto max-h-full max-w-full object-contain ${zoom > 1 ? "cursor-grab" : "cursor-zoom-in"}`} />
        ) : (
          <video src={urlDe(m.arquivo)} controls autoPlay playsInline className="absolute inset-0 m-auto max-h-full max-w-full" />
        )}
        {i > 0 && <button type="button" onClick={() => ir(-1)} className={`${botao} absolute left-3 top-1/2 -translate-y-1/2 bg-black/40`} aria-label={"Anterior"}><ArrowLeft className="h-5 w-5" /></button>}
        {i < fotos.length - 1 && <button type="button" onClick={() => ir(1)} className={`${botao} absolute right-3 top-1/2 -translate-y-1/2 bg-black/40`} aria-label={"Próxima"}><ArrowRight className="h-5 w-5" /></button>}
      </div>
      {(m.texto || fotos.length > 1) && (
        <footer className="px-6 py-3 text-center text-[15px]">
          {m.texto && <p className="mx-auto line-clamp-3 max-w-[720px]">{m.texto}</p>}
          {fotos.length > 1 && <p className="num text-[13px] text-white/75">{`${i + 1} de ${fotos.length}`}</p>}
        </footer>
      )}
    </div>,
    document.body,
  );
}
