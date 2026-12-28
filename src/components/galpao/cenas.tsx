import type { ReactNode } from "react";
import { Caixa } from "./caixas";
import { Grupo, Janela, Lona, Peca } from "./pecas";
import { Braco, Robo } from "./robo";

/** Etiqueta de preco pendurada, com o furo no ponto (x, y). */
function Etiqueta({ x, y, cor = "#ffd23f", texto = "%" }: { x: number; y: number; cor?: string; texto?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="gp-fio" d="M0-60V0" />
      <path d="M-15 8 0-7 15 8v34a4 4 0 0 1-4 4h-22a4 4 0 0 1-4-4Z" fill={cor} />
      <circle className="gp-furo-parede" cy="3" r="3.2" />
      <text y="34" textAnchor="middle" fontSize="17" fontWeight="800" fill="#1b1816">
        {texto}
      </text>
    </g>
  );
}

/** A mesma, balancando no trilho. */
function EtiquetaSolta({ className = "", ...e }: { x: number; y: number; cor?: string; texto?: string; className?: string }) {
  return (
    <Peca caixa={[e.x - 20, e.y - 60, 40, 110]} eixo={[e.x, e.y - 60]} className={`gp-balanca ${className}`}>
      <Etiqueta {...e} />
    </Peca>
  );
}

function Bilhete({ x, y, cor, gira = 0 }: { x: number; y: number; cor: string; gira?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${gira})`}>
      <path d="M0 0h34v36H0Z" fill={cor} />
      <path d="M6 12h22M6 19h16M6 26h20" stroke="#1b1816" strokeOpacity=".45" strokeWidth="2.400" />
      <circle cx="17" cy="1" r="4" fill="#c2410c" />
    </g>
  );
}

function Lampada({ x, y, acesa = true }: { x: number; y: number; acesa?: boolean }) {
  return <circle cx={x} cy={y} r="5" fill={acesa ? "#3ecf6e" : "#8a7666"} />;
}

/** Cada tela e um lugar do galpao. `esq` tem o robo trabalhando (no celular, so ele); `dir`, o fundo do lugar. Chao em y=160. */
export const CENAS: Record<string, { esq: ReactNode; dir: ReactNode }> = {
  // Ofertas: uma caixa so na esteira, e as tres portas por onde ela sai
  "/ofertas": {
    esq: (
      <>
        <Lona x={34} y={116} largura={206} />
        <Peca>
          <path className="gp-ferro" d="M58 134h8v26h-8ZM206 134h8v26h-8Z" />
        </Peca>
        {(["papelao", "laranja", "sacola"] as const).map((tipo, i) => (
          <Peca key={tipo} caixa={[62 + i * 56, 80, 50, 38]} className={`gp-empilha is-${i + 1}`}>
            <Caixa tipo={tipo} x={86 + i * 56} y={116} />
          </Peca>
        ))}
        <Robo x={286}>
          <Braco d="M-18-46-42-50" mao={[-44, -51]} />
          <Braco d="M18-44 26-28" mao={[26, -26]} />
        </Robo>
      </>
    ),
    dir: (
      <Peca>
        {[
          ["#1f9d55", "M-11 9a14 14 0 1 1 5 5l-8 2Z"],
          ["#2088c4", "M-14 0 14-12 9 12-1 5l-4 7-1-9 12-10L-6 3Z"],
          ["#d4531a", "M-9 0 9-9M-9 0 9 9M-9-4a4 4 0 1 0 .1 0ZM9-13a4 4 0 1 0 .1 0ZM9 5a4 4 0 1 0 .1 0Z"],
        ].map(([cor, d], i) => (
          <g key={cor} transform={`translate(${146 + i * 84} 0)`}>
            <path className="gp-ferro" d="M0 74a34 34 0 0 1 68 0v86H0Z" />
            <path d="M8 78a26 26 0 0 1 52 0v82H8Z" fill={cor} />
            <g transform="translate(34 84)">
              <path d={d} fill="#fff" stroke="#fff" strokeWidth={i === 2 ? 3 : 1} strokeLinejoin="round" />
            </g>
            <path d="M8 138h52" stroke="#1b1816" strokeOpacity=".22" strokeWidth="5" />
          </g>
        ))}
      </Peca>
    ),
  },
  // Canais do Telegram: jogando aviao de papel, e a antena que pega
  "/telegram/canais": {
    esq: (
      <>
        <Peca>
          <path className="gp-balcao" d="M150 124h92v36h-92Z" />
          <path className="gp-balcao-topo" d="M143 118h106v9H143Z" />
          <path d="m168 116 34-12-11 12ZM202 116l32-11-10 11Z" fill="#fff6ea" stroke="#1b1816" strokeOpacity=".3" strokeWidth="1.6" strokeLinejoin="round" />
        </Peca>
        <Robo x={104}>
          <Braco d="M-18-44-27-28" mao={[-27, -26]} />
          <Braco d="M18-46 38-64" mao={[39, -66]} />
        </Robo>
        <Peca caixa={[150, 40, 60, 46]} className="gp-aviao">
          <path d="m152 66 52-22-15 36-13-9-8 11-1-15 24-19-30 15Z" fill="#2088c4" stroke="#fff6ea" strokeWidth="2" strokeLinejoin="round" />
        </Peca>
      </>
    ),
    dir: (
      <>
        <Peca>
          <path d="M310 160V92M286 160l24-40 24 40" className="gp-traco" />
          <path d="M276 46a42 42 0 0 0 60 54Z" fill="#2088c4" />
          <path d="m306 74 22-22" className="gp-traco" />
          <circle cx="330" cy="50" r="6" fill="#ffd23f" />
          <Caixa tipo="papelao" x={196} y={160} />
          <Caixa tipo="envelope" x={196} y={130} />
        </Peca>
        {["M342 34a26 26 0 0 1 4 22", "M354 24a42 42 0 0 1 6 38"].map((d, i) => (
          <Peca key={d} caixa={[336, 18, 40, 50]} className={`gp-onda is-${i + 1}`}>
            <path d={d} fill="none" stroke="#2088c4" strokeWidth="5" strokeLinecap="round" />
          </Peca>
        ))}
      </>
    ),
  },
  // Grupos: entrega no celular gigante, e as caixas de correio
  "/cascata": {
    esq: (
      <>
        <Peca>
          <rect x="52" y="34" width="78" height="126" rx="12" fill="#1b1816" />
          <rect x="58" y="42" width="66" height="106" rx="6" fill="#e9dfd0" />
        </Peca>
        {([[63, 50, 42, 18, "#fff"], [76, 74, 43, 26, "#7ddf8c"], [63, 106, 50, 18, "#fff"]] as const).map(([x, y, l, a, cor], i) => (
          <Peca key={y} caixa={[x, y, l, a]} className={`gp-balao is-${i + 1}`}>
            <rect x={x} y={y} width={l} height={a} rx="5" fill={cor} />
            <path d={`M${x + 6} ${y + 8}h${l - 16}${a > 20 ? `m${16 - l} 8h${l - 24}` : ""}`} stroke="#1b1816" strokeOpacity=".5" strokeWidth="2.6" strokeLinecap="round" />
          </Peca>
        ))}
        <Grupo className="gp-entrega">
          <Robo x={218}>
            <Caixa tipo="laranja" x={-46} y={-26} />
            <Braco d="M-18-44-32-34" mao={[-32, -34]} />
            <Braco d="M18-44 26-30" mao={[26, -28]} />
          </Robo>
        </Grupo>
      </>
    ),
    dir: (
      <>
        <Peca>
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(${168 + i * 74} 0)`}>
              <path className="gp-ferro" d="M24 112h6v48h-6Z" />
              <path d="M0 84a27 27 0 0 1 54 0v32H0Z" fill={["#2f8f6b", "#ee6a2c", "#f2c14b"][i]} />
              <path d="M12 92h30v5H12Z" fill="#1b1816" />
              <path d="M54 78h5v-14h12v9H59" fill="#c2410c" />
            </g>
          ))}
        </Peca>
        {[0, 1, 2].map((i) => (
          <Peca key={i} caixa={[177 + i * 74, 36, 36, 20]} className={`gp-carta is-${i + 1}`}>
            <Caixa tipo="envelope" x={195 + i * 74} y={56} />
          </Peca>
        ))}
      </>
    ),
  },
  // Redes: colando o cartaz, e a torre
  "/redes/contas": {
    esq: (
      <>
        <Peca>
          <path className="gp-ferro" d="M66 120h7v40h-7ZM182 120h7v40h-7Z" />
          <rect x="42" y="30" width="172" height="92" rx="5" fill="#1b1816" />
          <rect x="49" y="37" width="158" height="78" fill="#ffd23f" />
          <circle cx="92" cy="76" r="25" fill="#ee6a2c" />
          <Caixa tipo="sacola" x={92} y={92} />
          <path d="M130 58h62M130 74h46M130 90h56" stroke="#1b1816" strokeWidth="8" strokeLinecap="round" />
        </Peca>
        <Robo x={258}>
          <Braco d="M18-44 27-28" mao={[27, -26]} />
        </Robo>
        <Peca caixa={[176, 44, 70, 76]} eixo={[240, 114]} className="gp-cola">
          <g transform="translate(258 160)">
            <Braco d="M-18-46-40-66" mao={[-41, -68]} />
            <path d="M-41-68-56-92" stroke="#57493d" strokeWidth="5" />
            <rect x="-76" y="-106" width="34" height="14" rx="5" fill="#fff6ea" transform="rotate(-20 -59 -99)" />
          </g>
        </Peca>
      </>
    ),
    dir: (
      <>
        <Peca>
          <path d="M284 160 306 56h8l22 104M291 128h38M297 98h26" fill="none" className="gp-traco" />
          <circle cx="310" cy="50" r="8" fill="#ee6a2c" />
          <Caixa tipo="papelao" x={190} y={160} />
          <Caixa tipo="laranja" x={230} y={160} />
          <Caixa tipo="sacola" x={192} y={130} />
        </Peca>
        {["M292 34a24 24 0 0 0 0 32M328 34a24 24 0 0 1 0 32", "M280 22a42 42 0 0 0 0 56M340 22a42 42 0 0 1 0 56"].map((d, i) => (
          <Peca key={d} caixa={[264, 14, 92, 72]} className={`gp-onda is-${i + 1}`}>
            <path d={d} fill="none" stroke="#c2410c" strokeWidth="5" strokeLinecap="round" />
          </Peca>
        ))}
      </>
    ),
  },
  // Vendas: o caixa, e a pilha que cresce
  "/rastreamento": {
    esq: (
      <>
        <Robo x={104}>
          <Braco d="M18-46 40-52" mao={[42, -53]} />
        </Robo>
        <Peca caixa={[178, 36, 34, 50]} className="gp-nota">
          <path fill="#fff" d="M178 40h34v44h-34Z" />
          <path d="M184 49h22M184 56h15M184 63h22" stroke="#8b8378" strokeWidth="2.4" />
        </Peca>
        <Peca>
          <path d="M76 118h196v42H76Z" className="gp-balcao" />
          <path d="M70 112h208v9H70Z" className="gp-balcao-topo" />
          <path className="gp-registro" d="M162 68h66a5 5 0 0 1 5 5l5 39h-86l5-39a5 5 0 0 1 5-5Z" />
          <rect x="167" y="75" width="56" height="15" rx="3" fill="#12160f" />
          <text x="195" y="87" textAnchor="middle" fontSize="12" fontWeight="700" fill="#6ee787">
            R$
          </text>
          <path d="M170 98h9m7 0h9m7 0h9m-34 7h9m7 0h9m7 0h9" stroke="#ffd9c4" strokeWidth="4" strokeLinecap="round" />
        </Peca>
      </>
    ),
    dir: (
      <>
        {[1, 2, 3, 4].map((n, i) => (
          <Peca key={n} caixa={[150 + i * 56, 0, 52, 162]} className={`gp-empilha is-${n}`}>
            {Array.from({ length: n }, (_, k) => (
              <Caixa key={k} tipo={k === n - 1 ? "laranja" : "papelao"} x={176 + i * 56} y={160 - k * 30} />
            ))}
          </Peca>
        ))}
      </>
    ),
  },
  // Fontes: a doca recebendo, com as portas
  "/fontes": {
    esq: (
      <>
        <Peca>
          <path className="gp-ferro" d="M30 30h146v130H30Z" />
          <path d="M40 40h126v120H40Z" fill="#1b1816" />
          <path d="M46 52h114v108H46Z" fill="#ee6a2c" />
          <path d="M54 60h98v100H54Z" fill="#3a2c22" />
          <Caixa tipo="papelao" x={78} y={160} />
          <Caixa tipo="papelao" x={120} y={160} />
          <Caixa tipo="sacola" x={80} y={130} />
          <Caixa tipo="envelope" x={120} y={130} />
        </Peca>
        <Grupo className="gp-carrinho">
          <Robo x={262}>
            <path className="gp-traco" d="M-34-70v64h-34" />
            <Caixa tipo="papelao" x={-56} y={-9} />
            <Caixa tipo="laranja" x={-56} y={-39} />
            <circle cx="-38" cy="-4" r="5" fill="#1b1816" />
            <Braco d="M-18-46-32-58" mao={[-33, -60]} />
          </Robo>
        </Grupo>
      </>
    ),
    dir: (
      <Peca>
        {[0, 1].map((i) => (
          <g key={i} transform={`translate(${160 + i * 122} 0)`}>
            <path className="gp-ferro" d="M0 40h108v120H0Z" />
            <path d="M8 50h92v110H8Z" className="gp-porta" />
            <path d="M8 72h92M8 94h92M8 116h92M8 138h92" className="gp-porta-risco" />
            <Lampada x={54} y={30} acesa={i === 0} />
            <text x="54" y="112" textAnchor="middle" fontSize="34" fontWeight="800" className="gp-porta-n">
              {i + 2}
            </text>
          </g>
        ))}
      </Peca>
    ),
  },
  // Cupons: a maquina que imprime, e o rolo
  "/cupons": {
    esq: (
      <>
        <Janela caixa={[158, 90, 120, 48]}>
          <Peca caixa={[150, 94, 112, 40]} className="gp-rolo">
            <path d="M150 96h110v36H150Z" fill="#ffd23f" />
            <path d="M186 96v36M222 96v36" stroke="#1b1816" strokeWidth="2.4" strokeDasharray="4 5" />
            <path d="m162 120 12-12M198 120l12-12M234 120l12-12" stroke="#1b1816" strokeWidth="3" strokeLinecap="round" />
          </Peca>
        </Janela>
        <Peca>
          <path d="M40 60a10 10 0 0 1 10-10h106a10 10 0 0 1 10 10v100H40Z" fill="#c2410c" />
          <rect x="56" y="64" width="76" height="30" rx="5" fill="#12160f" />
          <text x="94" y="86" textAnchor="middle" fontSize="18" fontWeight="800" fill="#6ee787">
            -10%
          </text>
          <Lampada x={148} y={72} />
          <path d="M150 92h16v44h-16Z" fill="#1b1816" />
          <path d="M56 112h64M56 124h64M56 136h40" stroke="#ffd9c4" strokeWidth="5" strokeLinecap="round" />
        </Peca>
        <Robo x={308}>
          <Braco d="M-18-46-40-44" mao={[-42, -44]} />
          <Braco d="M18-44 26-28" mao={[26, -26]} />
        </Robo>
      </>
    ),
    dir: (
      <>
        <Peca>
          <path className="gp-ferro" d="M160 104h230v7H160ZM176 111h7v49h-7ZM366 111h7v49h-7Z" />
        </Peca>
        {["#ffd23f", "#ee6a2c", "#2f8f6b"].map((cor, i) => (
          <Peca key={cor} caixa={[186 + i * 62, 52, 52, 52]} className={i === 1 ? "gp-gira" : ""}>
            <g transform={`translate(${212 + i * 62} 78)`}>
              <circle r="26" fill={cor} />
              <circle r="16" fill="none" stroke="#1b1816" strokeOpacity=".3" strokeWidth="2.4" strokeDasharray="4 4" />
              <circle r="7" fill="#1b1816" />
              <path d="M0-14v-8" stroke="#1b1816" strokeOpacity=".3" strokeWidth="3" />
            </g>
          </Peca>
        ))}
      </>
    ),
  },
  // Sala de quebra: o martelo abrindo a caixa, e a prateleira do que passou
  "/quebra": {
    esq: (
      <>
        <Peca>
          <path className="gp-ferro" d="M50 128h150v8H50ZM62 136h8v24h-8ZM180 136h8v24h-8Z" />
          <Caixa tipo="papelao" x={92} y={128} />
          <Caixa tipo="laranja" x={150} y={128} />
        </Peca>
        <Robo x={258}>
          <Braco d="M18-44 27-28" mao={[27, -26]} />
        </Robo>
        <Peca caixa={[166, 30, 84, 90]} eixo={[240, 114]} className="gp-cola">
          <g transform="translate(258 160)">
            <Braco d="M-18-46-38-64" mao={[-39, -66]} />
            <path d="M-39-66-62-92" stroke="#8a5a34" strokeWidth="6" strokeLinecap="round" />
            <rect x="-84" y="-106" width="40" height="19" rx="4" fill="#57493d" transform="rotate(-42 -64 -96)" />
          </g>
        </Peca>
      </>
    ),
    dir: (
      <Peca>
        <path className="gp-ferro" d="M160 104h230v7H160ZM176 111h7v49h-7ZM366 111h7v49h-7Z" />
        {([["sacola", 200, true], ["laranja", 262, true], ["papelao", 330, false]] as const).map(([tipo, x, boa]) => (
          <g key={tipo}>
            <Caixa tipo={tipo} x={x} y={104} />
            <circle cx={x} cy="56" r="13" fill={boa ? "#2f8f6b" : "#c2410c"} />
            <path d={boa ? `m${x - 5} 56 4 4 7-8` : `m${x - 4} 52 8 8m0-8-8 8`} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ))}
      </Peca>
    ),
  },
  // Pedidos: o balcao com a campainha, e o mural
  "/crm": {
    esq: (
      <>
        <Robo x={186}>
          <Braco d="M-18-46-38-54" mao={[-40, -55]} />
          <Braco d="M18-46 40-54" mao={[42, -55]} />
        </Robo>
        <Peca caixa={[90, 82, 52, 32]} eixo={[116, 112]} className="gp-sino">
          <path d="M94 112a22 22 0 0 1 44 0Z" fill="#ffd23f" />
          <circle cx="116" cy="88" r="4" fill="#1b1816" />
        </Peca>
        <Peca>
          <path d="M90 108h52v5H90Z" fill="#1b1816" />
          <path className="gp-balcao" d="M44 118h286v42H44Z" />
          <path className="gp-balcao-topo" d="M36 112h302v9H36Z" />
          <Caixa tipo="sacola" x={270} y={112} />
          <Caixa tipo="laranja" x={304} y={112} />
        </Peca>
      </>
    ),
    dir: (
      <>
        <Peca>
          <rect x="172" y="34" width="220" height="106" rx="4" className="gp-balcao-topo" />
          <rect x="180" y="42" width="204" height="90" className="gp-balcao" />
        </Peca>
        {([[194, 56, "#fff6ea", -4], [242, 62, "#ffd23f", 3], [290, 54, "#ffb38f", -2], [338, 62, "#b8e6c9", 4]] as const).map(([x, y, cor, gira], i) => (
          <Peca key={x} caixa={[x - 6, y - 8, 48, 52]} className={`gp-prega is-${i + 1}`}>
            <Bilhete x={x} y={y} cor={cor} gira={gira} />
          </Peca>
        ))}
      </>
    ),
  },
  // Precos: vigiando as etiquetas
  "/monitor": {
    esq: (
      <>
        <EtiquetaSolta x={54} y={78} cor="#ee6a2c" texto="99" />
        <EtiquetaSolta x={112} y={92} texto="79" className="is-2" />
        <EtiquetaSolta x={170} y={106} cor="#3ecf6e" texto="49" className="is-3" />
        <Peca>
          <path className="gp-ferro" d="M24 18h190v6H24Z" />
        </Peca>
        <Robo x={264}>
          <Braco d="M18-44 26-28" mao={[26, -26]} />
        </Robo>
        <Peca caixa={[196, 56, 60, 64]} eixo={[246, 114]} className="gp-espia">
          <g transform="translate(264 160)">
            <Braco d="M-18-46-30-66" mao={[-26, -76]} />
            <path d="M-26-94h-22v18h22ZM-48-97h-9v24h9Z" fill="#2b2622" />
            <path d="M-57-93h-4v16h4Z" fill="#9fd3e6" />
          </g>
        </Peca>
      </>
    ),
    dir: (
      <Peca>
        <path className="gp-ferro" d="M176 40h206v98H176ZM214 138h7v22h-7ZM338 138h7v22h-7Z" />
        <path d="M183 47h192v84H183Z" fill="#12160f" />
        <path d="M198 64 236 78 262 70 300 98 326 92 354 114" fill="none" stroke="#3ecf6e" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M340 116h16v-16" fill="none" stroke="#3ecf6e" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </Peca>
    ),
  },
  // Conexoes: o quadro de energia
  "/conexoes": {
    esq: (
      <>
        <Peca>
          <rect x="42" y="52" width="82" height="82" rx="12" className="gp-porta" />
          <circle cx="83" cy="93" r="28" fill="#1b1816" />
          <circle cx="73" cy="93" r="4.5" fill="#e9dfd0" />
          <circle cx="93" cy="93" r="4.5" fill="#e9dfd0" />
        </Peca>
        <Grupo className="gp-pluga">
        <Robo x={236}>
          <path d="M-52-54c10 40 60 58 150 50" fill="none" stroke="#1b1816" strokeWidth="5" />
          <Braco d="M18-44 26-28" mao={[26, -26]} />
        </Robo>
        <Peca caixa={[126, 76, 100, 44]}>
          <g transform="translate(236 160)">
            <Braco d="M-18-48-48-62" mao={[-50, -64]} />
            <path d="M-84-80h34v28h-34a8 8 0 0 1-8-8v-12a8 8 0 0 1 8-8Z" fill="#ffd23f" />
            <path d="M-92-73h-14M-92-59h-14" stroke="#cbbcab" strokeWidth="5" strokeLinecap="round" />
          </g>
        </Peca>
        </Grupo>
      </>
    ),
    dir: (
      <>
        <Peca>
          <rect x="196" y="30" width="186" height="112" rx="8" className="gp-ferro" />
          <rect x="204" y="38" width="170" height="96" rx="4" className="gp-porta" />
          {[0, 1, 2, 3].map((i) => (
            <g key={i} transform={`translate(${216 + i * 39} 48)`}>
              <Lampada x={14} y={8} acesa={false} />
              <rect y="22" width="28" height="48" rx="5" fill="#1b1816" />
              <rect x="6" y={i === 2 ? 46 : 27} width="16" height="19" rx="3" fill={i === 2 ? "#cbbcab" : "#ee6a2c"} />
            </g>
          ))}
          <path d="M290 142v18" stroke="#1b1816" strokeWidth="6" />
        </Peca>
        <Peca caixa={[220, 48, 150, 16]} className="gp-acende">
          {[0, 1, 3].map((i) => (
            <Lampada key={i} x={230 + i * 39} y={56} />
          ))}
        </Peca>
      </>
    ),
  },
  // Afiliado: carimbando a tag em cada caixa
  "/marcas": {
    esq: (
      <>
        <Peca>
          <path className="gp-pe" d="M50 140h10v20H50ZM184 140h10v20h-10Z" />
        </Peca>
        <Janela caixa={[28, 90, 188, 34]}>
          <Grupo className="gp-passo">
            <Peca caixa={[-24, 90, 276, 34]}>
              {[2, 58, 114, 170, 226].map((x) => (
                <Caixa key={x} tipo="papelao" x={x} y={124} />
              ))}
            </Peca>
            <Peca caixa={[160, 99, 20, 13]} className="gp-marcou">
              <path d="M160 99h20v13h-20Z" fill="#ffd23f" />
            </Peca>
          </Grupo>
        </Janela>
        <Lona x={24} y={124} largura={196} />
        <Robo x={262}>
          <Braco d="M18-44 26-28" mao={[26, -26]} />
        </Robo>
        <Peca caixa={[148, 40, 104, 80]} className="gp-carimba">
          <g transform="translate(262 160)">
            <Braco d="M-18-46-48-62-84-98" mao={[-86, -100]} />
          </g>
          <path d="M162 56h16v18h-16Z" fill="#2b2622" />
          <path d="M150 72h40v12h-40Z" fill="#c2410c" />
        </Peca>
      </>
    ),
    dir: (
      <Peca>
        <path className="gp-ferro" d="M176 18h206v6H176Z" />
        <Etiqueta x={204} y={82} texto="%" />
        <Etiqueta x={254} y={70} cor="#ee6a2c" texto="R$" />
        <Etiqueta x={304} y={88} cor="#3ecf6e" texto="%" />
        <Etiqueta x={354} y={74} texto="R$" />
      </Peca>
    ),
  },
  // Landing Page: quadro da página de captura com o robô, e as duas portas (WhatsApp e Telegram)
  "/landing": {
    esq: (
      <>
        <Peca>
          <path d="M40 160 56 62M128 160 112 62" className="gp-traco" />
          <rect x="28" y="44" width="110" height="80" rx="10" fill="#fff6ea" stroke="var(--gp-aco)" strokeWidth="4.5" />
          <rect x="40" y="56" width="86" height="15" rx="5" fill="#ee6a2c" />
          <rect x="40" y="78" width="54" height="8" rx="4" fill="var(--gp-papelao)" />
          <rect x="40" y="94" width="39" height="17" rx="5" fill="#1f9d55" />
          <rect x="86" y="94" width="39" height="17" rx="5" fill="#2088c4" />
        </Peca>
        <Robo x={208}>
          <Braco d="M-18-46-48-60" mao={[-50, -61]} />
          <Braco d="M18-44 27-28" mao={[27, -26]} />
        </Robo>
      </>
    ),
    dir: (
      <Peca>
        {[
          ["#1f9d55", "M-11 9a14 14 0 1 1 5 5l-8 2Z"],
          ["#2088c4", "M-14 0 14-12 9 12-1 5l-4 7-1-9 12-10L-6 3Z"],
        ].map(([cor, d], i) => (
          <g key={cor} transform={`translate(${218 + i * 92} 0)`}>
            <path className="gp-ferro" d="M0 74a34 34 0 0 1 68 0v86H0Z" />
            <path d="M8 78a26 26 0 0 1 52 0v82H8Z" fill={cor} />
            <g transform="translate(34 84)">
              <path d={d} fill="#fff" stroke="#fff" strokeWidth={1} strokeLinejoin="round" />
            </g>
            <path d="M8 138h52" stroke="#1b1816" strokeOpacity=".22" strokeWidth="5" />
          </g>
        ))}
      </Peca>
    ),
  },
  // Conta: o armario e o cracha
  "/conta": {
    esq: (
      <>
        <Peca>
          {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${36 + i * 48} 36)`}>
            <rect width="44" height="124" rx="4" fill={["#ee6a2c", "#c2410c", "#2f8f6b"][i]} />
            <path d="M12 16h20M12 24h20M12 32h20" stroke="#1b1816" strokeOpacity=".4" strokeWidth="3.500" strokeLinecap="round" />
            <circle cx="35" cy="68" r="3.500" fill="#1b1816" />
          </g>
        ))}
        </Peca>
        <Robo x={246}>
          <path d="m-9-56 9 20 9-20" fill="none" stroke="#1b1816" strokeWidth="2.600" />
          <rect x="-13" y="-38" width="26" height="20" rx="3" fill="#fff" />
          <circle cx="-5" cy="-30" r="4" fill="#ee6a2c" />
          <path d="M2-32h7M2-26h5" stroke="#1b1816" strokeWidth="2" />
          <Braco d="M-18-44-27-28" mao={[-27, -26]} />
        </Robo>
        <Peca caixa={[258, 82, 40, 40]} eixo={[264, 114]} className="gp-acena">
          <g transform="translate(246 160)">
            <Braco d="M18-46 40-66" mao={[41, -68]} />
          </g>
        </Peca>
      </>
    ),
    dir: (
      <Peca>
        <rect x="198" y="48" width="184" height="74" rx="6" className="gp-balcao" />
        {[0, 1, 2, 3].map((i) => (
          <g key={i} transform={`translate(${222 + i * 46} 62)`}>
            <circle r="4" fill="#1b1816" />
            <circle cy="16" r="9" fill="none" stroke={["#ffd23f", "#fff6ea", "#ffd23f", "#fff6ea"][i]} strokeWidth="5" />
            <path d="M0 25v22m0-6h7m-7-7h7" stroke={["#ffd23f", "#fff6ea", "#ffd23f", "#fff6ea"][i]} strokeWidth="5" />
          </g>
        ))}
      </Peca>
    ),
  },
};
