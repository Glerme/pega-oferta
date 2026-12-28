import { useRef } from "react";
import { Cenario } from "@/components/galpao/cenario";
import { Peca } from "@/components/galpao/pecas";
import { Braco, Robo } from "@/components/galpao/robo";
import type { NaLista } from "@/lib/conversas";
import { Avatar, nomeDe } from "./pecas";

/** O robo atendendo atras das conversas. No varal, as fotos de quem espera resposta; sem ninguem esperando, as ultimas. */
export function CenaConversas({ lista, ligado, chamando }: { lista: NaLista[] | null; ligado: boolean; chamando: boolean }) {
  // null = a lista esta filtrada por uma busca: o varal fica como estava
  const ultima = useRef<NaLista[]>([]);
  if (lista) ultima.current = lista;
  const espera = ultima.current.filter((l) => l.nao_lidas > 0);
  const fotos = (espera.length ? espera : ultima.current).slice(0, 3);
  return (
    <Cenario
      titulo="Conversas"
      luz={ligado}
      robo={
        <>
          {chamando &&
            ([[38, 40, 70, 28, "#fff"], [56, 78, 60, 24, "#7ddf8c"]] as const).map(([x, y, l, a, cor], i) => (
              <Peca key={y} caixa={[x, y, l, a + 10]} className={`gp-balao is-${i + 1}`}>
                <rect x={x} y={y} width={l} height={a} rx="10" fill={cor} />
                <path d={`M${x + l - 20} ${y + a - 2}h14l-2 11Z`} fill={cor} />
                {[0, 1, 2].map((n) => (
                  <circle key={n} cx={x + l / 2 - 11 + n * 11} cy={y + a / 2} r="3.4" fill="#1b1816" fillOpacity=".55" />
                ))}
              </Peca>
            ))}
          <Robo x={182}>
            <Braco d="M-18-46-38-54" mao={[-40, -55]} />
            <Braco d="M18-46 42-58 34-78" mao={[34, -82]} />
            <path d="M31-104c12 0 14 6 14 20s-2 20-14 20" fill="none" stroke="#c2410c" strokeWidth="8" strokeLinecap="round" />
          </Robo>
          <Peca caixa={[220, 84, 90, 40]}>
            <path d="M226 92c26 6 6 18 30 20" fill="none" stroke="var(--ce-trilho)" strokeWidth="3" />
          </Peca>
          <Peca caixa={[246, 90, 54, 26]} eixo={[273, 114]} className={chamando ? "gp-sino" : ""}>
            <path d="M248 114c0-15 8-22 25-22s25 7 25 22Z" fill="#c2410c" />
            <circle cx="273" cy="104" r="6" fill="#fff6ea" />
          </Peca>
        </>
      }
      varal={fotos.map((l) => (
        <span key={l.id} className="cena-foto">
          <Avatar nome={nomeDe(l)} foto={l.foto} tamanho={62} />
          {l.nao_lidas > 0 && <b className="num">{l.nao_lidas > 99 ? "99" : l.nao_lidas}</b>}
        </span>
      ))}
    />
  );
}
