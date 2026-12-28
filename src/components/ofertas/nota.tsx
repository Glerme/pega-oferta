import type { NotaCompleta } from "@/lib/curadoria";
import type { FichaLoja } from "@/lib/leitura-loja";

const faixa = (nota: number) => (nota >= 75 ? "is-alta" : nota >= 55 ? "is-media" : "is-baixa");

/** A nota no canto da foto. */
export function Selo({ nota }: { nota: number }) {
  return (
    <b className={`num nota-selo ${faixa(nota)}`}>
      <span className="sr-only">Nota </span>
      {nota}
    </b>
  );
}

/** De onde veio a nota. O que nao se sabe fica tracejado: nao e ponto ruim, e pergunta aberta. */
export function NotaAberta({ n, ficha }: { n: NotaCompleta; ficha: FichaLoja | null }) {
  return (
    <section className="nota" aria-label={`Nota ${n.nota} de 100`}>
      <p className="nota-total">
        <Selo nota={n.nota} />
        {n.porque && <span>{n.porque}</span>}
      </p>
      <ul>
        {n.partes.map((p) => (
          <li key={p.nome} className={p.sabe ? "" : "is-nao-sabe"}>
            <b>{p.nome}</b>
            <i aria-hidden>
              <i style={{ transform: `scaleX(${p.pontos / p.max})` }} />
            </i>
            <span className="num">{p.texto}</span>
          </li>
        ))}
      </ul>
      {(ficha?.cupom || (ficha?.vendedor && !/^amazon/i.test(ficha.vendedor))) && (
        <p className="num nota-extra">
          {[ficha.cupom && `Tem cupom de ${ficha.cupom} para marcar na página.`, ficha.vendedor && !/^amazon/i.test(ficha.vendedor) && `Quem vende é ${ficha.vendedor}.`].filter(Boolean).join(" ")}
        </p>
      )}
    </section>
  );
}
