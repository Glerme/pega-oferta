import { Cenario } from "@/components/galpao/cenario";
import { Peca } from "@/components/galpao/pecas";
import { Braco, Robo } from "@/components/galpao/robo";

/** O robo pensando atras do balcao: a ideia acende com a IA ligada e pulsa enquanto ela responde. No varal, o dia. */
export function CenaIa({ ligada, pensando, notas }: { ligada: boolean; pensando: boolean; notas: Array<[string, string]> }) {
  return (
    <Cenario
      titulo="Sua IA"
      robo={
        <>
          <Peca caixa={[118, 78, 36, 30]}>
            <circle cx="148" cy="84" r="3.6" fill={ligada ? "#ffd23f" : "var(--ce-trilho)"} />
            <circle cx="137" cy="91" r="5" fill={ligada ? "#ffd23f" : "var(--ce-trilho)"} />
          </Peca>
          <Peca caixa={[70, 28, 66, 80]} className={pensando ? "ia-ideia" : ""}>
            <path d="M103 34c-14 0-24 10-24 23 0 9 5 14 9 19 3 3 4 6 4 9h22c0-3 1-6 4-9 4-5 9-10 9-19 0-13-10-23-24-23Z" fill={ligada ? "#ffd23f" : "var(--ce-trilho)"} />
            <path d="M96 84V64l7 6 7-6v20" fill="none" stroke="#1b1816" strokeOpacity=".5" strokeWidth="3" strokeLinejoin="round" />
            <path d="M92 89h22M94 96h18" stroke="#c2410c" strokeWidth="6" strokeLinecap="round" />
          </Peca>
          <Robo x={182}>
            <Braco d="M-18-46-38-52" mao={[-40, -52]} />
            <Braco d="M18-46 40-44 24-62" mao={[21, -64]} />
          </Robo>
          {/* As ofertas do dia, empilhadas no balcao */}
          <Peca caixa={[222, 78, 84, 40]}>
            <rect x="228" y="104" width="66" height="10" rx="3" fill="#c2410c" />
            <rect x="234" y="94" width="58" height="10" rx="3" fill="#fff6ea" />
            <rect x="230" y="84" width="60" height="10" rx="3" fill="#f06526" />
            <path d="M242 99h26" stroke="#1b1816" strokeOpacity=".35" strokeWidth="2.6" strokeLinecap="round" />
          </Peca>
        </>
      }
      varal={notas.map(([valor, nome]) => (
        <span key={nome} className="cena-foto cena-nota">
          <strong className="num">{valor}</strong>
          <span>{nome}</span>
        </span>
      ))}
    />
  );
}
