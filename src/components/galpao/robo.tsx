import type { ReactNode } from "react";
import { Peca } from "./pecas";

const Olhos = () => (
  <g fill="#fff">
    <rect x="-12" y="-91" width="7.5" height="12" rx="3.7" />
    <rect x="4.5" y="-91" width="7.5" height="12" rx="3.7" />
  </g>
);

/** O corpo parado, com a base das rodas em (0, 0). */
export function CorpoRobo({ olhos = true }: { olhos?: boolean }) {
  return (
    <>
      <path d="M-2-118h4v12h-4Z" fill="#c2410c" />
      <circle cy="-119" r="5" fill="#ffd23f" />
      <rect x="-19" y="-56" width="38" height="44" rx="9" fill="#d4531a" />
      <rect x="-10" y="-46" width="20" height="13" rx="3" fill="#ffd23f" />
      <path d="M-5-39.5h10" stroke="#1b1816" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="-24" y="-14" width="48" height="12" rx="6" fill="#2b2622" />
      <circle cx="-13" cy="-7" r="7" fill="#1b1816" />
      <circle cx="13" cy="-7" r="7" fill="#1b1816" />
      <circle cx="-13" cy="-7" r="2.6" fill="#cbbcab" />
      <circle cx="13" cy="-7" r="2.6" fill="#cbbcab" />
      <rect x="-28" y="-107" width="56" height="50" rx="17" fill="#f06526" />
      <rect x="-21" y="-98" width="42" height="28" rx="11" fill="#111318" />
      {olhos && <Olhos />}
    </>
  );
}

/** O pega-oferta numa cena, piscando. A base fica em (x, 160); `children` sao os bracos parados e o que ele segura. */
export function Robo({ x, children }: { x: number; children?: ReactNode }) {
  return (
    <>
      <Peca caixa={[x - 80, 30, 160, 140]}>
        <g transform={`translate(${x} 160)`}>
          <CorpoRobo olhos={false} />
          {children}
        </g>
      </Peca>
      <Peca caixa={[x - 14, 67, 28, 16]} className="gp-olhos">
        <g transform={`translate(${x} 160)`}>
          <Olhos />
        </g>
      </Peca>
    </>
  );
}

/** Braco: um traco grosso com a mao na ponta. */
export function Braco({ d, mao }: { d: string; mao: [number, number] }) {
  return (
    <>
      <path d={d} fill="none" stroke="#f06526" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={mao[0]} cy={mao[1]} r="6" fill="#2b2622" />
    </>
  );
}
