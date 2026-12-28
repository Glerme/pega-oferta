import type { ReactNode } from "react";
import { CenaViva } from "./cena-viva";

/**
 * A cena solta na tela, sem cartao: a parede, a hachura e o trilho sao o fundo da pagina inteira (ver cenario.css), e o que
 * vem logo depois do Cenario serve de balcao. As pecas usam a unidade --u, com o topo do balcao em y = 114.
 */
export function Cenario({ titulo, robo, varal, luz = true }: { titulo: string; robo: ReactNode; varal?: ReactNode; luz?: boolean }) {
  return (
    <header className="cena">
      <CenaViva className="cena-vida">
        <i className={`cena-lampada ${luz ? "is-acesa" : ""}`} />
        <i className={`cena-lampada is-2 ${luz ? "is-acesa" : ""}`} />
        <div className="cena-robo">{robo}</div>
        {varal && <div className="cena-varal">{varal}</div>}
      </CenaViva>
      <h1 className="cena-titulo">{titulo}</h1>
    </header>
  );
}

/** Uma das cenas prontas (cenas.tsx): o robo trabalhando de um lado, o fundo do lugar do outro. */
export function CenaDoLugar({ titulo, esq, dir }: { titulo: string; esq: ReactNode; dir: ReactNode }) {
  return (
    <header className="cena">
      <CenaViva className="cena-vida">
        <i className="cena-lampada is-acesa" />
        <i className="cena-lampada is-2 is-acesa" />
        <div className="cena-lugar">{esq}</div>
        <div className="cena-lugar is-dir">{dir}</div>
      </CenaViva>
      <h1 className="cena-titulo">{titulo}</h1>
    </header>
  );
}
