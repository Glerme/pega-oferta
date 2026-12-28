import type { CSSProperties, ReactNode } from "react";

/*
 * As pecas de uma cena. O navegador move uma camada inteira sem redesenhar nada, mas redesenha o SVG todo quando
 * algo se mexe dentro dele. Entao cada coisa que se mexe e uma Peca so dela, e a classe da animacao fica na Peca.
 * Medidas na unidade da cena (--u), a partir do canto (--vx, --vy).
 */
type Retangulo = [x: number, y: number, largura: number, altura: number];

const u = (n: number) => `calc(${n} * var(--u))`;
const lugar = ([x, y, l, a]: Retangulo): CSSProperties => ({
  left: `calc((${x} - var(--vx, 0)) * var(--u))`,
  top: `calc((${y} - var(--vy, 0)) * var(--u))`,
  width: u(l),
  height: u(a),
});

/** Um desenho na sua camada. `eixo` e o ponto da cena em volta do qual ele gira. */
export function Peca({ caixa = [0, 0, 420, 180], eixo, className = "", children }: { caixa?: Retangulo; eixo?: [number, number]; className?: string; children: ReactNode }) {
  return (
    <svg
      className={`cn ${className}`}
      viewBox={caixa.join(" ")}
      style={{ ...lugar(caixa), transformOrigin: eixo && `${u(eixo[0] - caixa[0])} ${u(eixo[1] - caixa[1])}` }}
    >
      {children}
    </svg>
  );
}

/** Varias pecas que andam juntas. */
export function Grupo({ className, children }: { className: string; children: ReactNode }) {
  return <div className={`cn cn-grupo ${className}`}>{children}</div>;
}

/** Recorte: o que passa dele some. */
export function Janela({ caixa, children }: { caixa: Retangulo; children: ReactNode }) {
  return (
    <div className="cn cn-janela" style={lugar(caixa)}>
      {/* O canto novo vale so para dentro: a propria janela ainda mede pelo canto da cena */}
      <div className="cn cn-grupo" style={{ "--vx": caixa[0], "--vy": caixa[1] } as CSSProperties}>
        {children}
      </div>
    </div>
  );
}

/** Esteira rolando, com o topo em `y`. */
export function Lona({ x, y, largura }: { x: number; y: number; largura: number }) {
  return (
    <>
      <Peca caixa={[x, y, largura, 18]}>
        <rect className="gp-lona" x={x} y={y} width={largura} height="18" rx="9" />
      </Peca>
      <Janela caixa={[x + 9, y + 6, largura - 18, 6]}>
        <Peca caixa={[x - 9, y + 6, largura + 18, 6]} className="gp-lona-anda">
          <path d={`M${x - 6} ${y + 9}h${largura + 12}`} stroke="#7b6c60" strokeWidth="3" strokeDasharray="3 15" strokeLinecap="round" />
        </Peca>
      </Janela>
    </>
  );
}
