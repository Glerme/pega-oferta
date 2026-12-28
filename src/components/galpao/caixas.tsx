/** As embalagens do galpao, desenhadas uma vez e usadas na cena, no fundo e no menu. */
export type TipoCaixa = "papelao" | "laranja" | "sacola" | "envelope" | "alta";

const TAMANHO: Record<TipoCaixa, [number, number]> = {
  papelao: [38, 30],
  laranja: [34, 26],
  sacola: [26, 32],
  envelope: [36, 20],
  alta: [24, 40],
};

/** Embalagem com a base no ponto (x, y) e centrada em x. */
export function Caixa({ tipo, x = 0, y = 0, className }: { tipo: TipoCaixa; x?: number; y?: number; className?: string }) {
  const [l, a] = TAMANHO[tipo];
  return (
    <g className={className} transform={`translate(${x - l / 2} ${y - a})`}>
      {tipo === "sacola" && <path className="gp-alca" d="M8 8V4a5 5 0 0 1 10 0v4" />}
      <rect className={`gp-cx is-${tipo}`} y={tipo === "sacola" ? 7 : 0} width={l} height={tipo === "sacola" ? a - 7 : a} rx="2.5" />
      {tipo === "papelao" && (
        <>
          <path className="gp-fita" d={`M${l / 2 - 4} 0h8v11h-8Z`} />
          <path className="gp-risco" d="M5 24h9M5 20h6" />
        </>
      )}
      {tipo === "laranja" && <path className="gp-fita is-clara" d={`M0 9h${l}v6H0Z`} />}
      {tipo === "sacola" && <circle className="gp-fita is-clara" cx="13" cy="20" r="4.5" />}
      {tipo === "envelope" && <path className="gp-risco" d={`m1 2 ${l / 2 - 1} 9L${l - 1} 2`} />}
      {tipo === "alta" && (
        <>
          <path className="gp-fita" d="M0 8h24v4H0Z" />
          <path className="gp-risco" d="M12 32V20m-4 4 4-4 4 4" />
        </>
      )}
    </g>
  );
}
