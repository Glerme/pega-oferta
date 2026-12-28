"use client";

import { useEffect, useRef } from "react";

/** Os olhos seguem o mouse mexendo direto no desenho, um quadro por vez: o React nao redesenha nada. */
const seguindo = new Set<SVGSVGElement>();
let quadro = 0;
let mouse = { x: 0, y: 0 };

function olhar() {
  quadro = 0;
  for (const el of seguindo) {
    const r = el.getBoundingClientRect();
    const dx = mouse.x - r.left - r.width / 2;
    const dy = mouse.y - r.top - r.height / 2;
    const longe = Math.hypot(dx, dy) || 1;
    const forca = (4.2 * Math.min(1, longe / 240)) / longe;
    el.querySelector<SVGGElement>(".logo-olhar")?.setAttribute("transform", `translate(${(dx * forca).toFixed(1)} ${(dy * forca).toFixed(1)})`);
  }
}
function moveu(e: PointerEvent) {
  mouse = { x: e.clientX, y: e.clientY };
  quadro ||= requestAnimationFrame(olhar);
}

/** O mascote: so o bichinho, com olhos que seguem o mouse e piscam. */
export function AvatarLogo({ size = 36, className = "" }: { size?: number; className?: string }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    if (!seguindo.size) window.addEventListener("pointermove", moveu, { passive: true });
    seguindo.add(el);
    const pisca = window.setInterval(() => {
      if (document.hidden) return;
      el.classList.add("is-piscando");
      window.setTimeout(() => el.classList.remove("is-piscando"), 140);
    }, 4400);
    return () => {
      seguindo.delete(el);
      if (!seguindo.size) window.removeEventListener("pointermove", moveu);
      window.clearInterval(pisca);
    };
  }, []);

  return (
    <svg ref={svg} width={size} height={size} viewBox="12 4 76 82" fill="none" className={`logo ${className}`} role="img" aria-label="Mascote Pega-Oferta">
      <rect x="46" y="10" width="8" height="14" rx="4" fill="#D94E0F" />
      <circle cx="50" cy="11" r="6.5" fill="#F06526" />
      <rect x="16" y="23" width="68" height="60" rx="22" fill="#F06526" />
      <rect x="24" y="34" width="52" height="36" rx="14" fill="#111318" />
      <g className="logo-olhar" fill="#fff">
        <g className="logo-olhos">
          <rect x="34" y="45" width="9" height="14" rx="4.5" />
          <rect x="57" y="45" width="9" height="14" rx="4.5" />
        </g>
      </g>
      <rect x="45" y="75" width="10" height="3.5" rx="1.75" fill="#111318" opacity="0.35" />
    </svg>
  );
}
