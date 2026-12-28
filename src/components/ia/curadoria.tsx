import { useState } from "react";
import { pedir, reais } from "@/components/funil/comum";
import { Foto } from "@/components/funil/cartao";
import { Selo } from "@/components/ofertas/nota";
import type { CuradoriaNaTela } from "@/lib/curadoria-tela";
import { ComCaminho } from "@/components/ui/com-caminho";

const MODOS = [
  { id: "desligada", nome: "Desligada" },
  { id: "opina", nome: "Dá a nota" },
  { id: "decide", nome: "Escolhe" },
] as const;
const FAZ = {
  desligada: "A nota continua, só com os fatos: preço no tempo, avaliação do produto, comissão e procura.",
  opina: "A IA lê cada oferta, acerta a nota e diz o porquê. Quem escolhe é você.",
  decide: "A IA também escolhe o grupo de cada oferta, e abaixo da nota mínima nada sai sozinho. Se ela cair, vale a nota do painel.",
};

/** A IA que filtra: quanto ela pode fazer, a nota minima e quanto cada loja paga. */
export function Curadoria({ c, ligada, carregar }: { c: CuradoriaNaTela; ligada: boolean; carregar: () => void }) {
  const [erro, setErro] = useState("");
  async function ajustar(corpo: Record<string, unknown>) {
    setErro("");
    const r = await pedir("/api/ia", "POST", { acao: "curadoria", ...corpo });
    if (r.erro) setErro(String(r.erro));
    carregar();
  }
  return (
    <section className="linhas">
      <div className="troca" role="radiogroup" aria-label="O que a IA faz com as ofertas">
        {MODOS.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={c.modo === m.id} disabled={!ligada && m.id !== "desligada"} onClick={() => ajustar({ modo: m.id })}>
            {m.nome}
          </button>
        ))}
      </div>
      <p className="cr-faz">{ligada ? FAZ[c.modo] : `${FAZ.desligada} Para ela escolher, ligue uma IA em Ligar a IA.`}</p>
      {erro && <p className="balcao-erro"><ComCaminho texto={erro} /></p>}

      {c.melhores.length > 0 && (
        <>
          <h3>As melhores de hoje</h3>
          <ul>
            {c.melhores.map((o) => (
              <li key={o.id} className="is-junto">
                <a href={`/ofertas?oferta=${o.id}`} className="cr-oferta">
                  <Foto src={o.imagem_url} className="w-12" />
                  <span>
                    <b>{o.titulo}</b>
                    <small className="num">{[reais(o.preco), o.ganho > 0 && `você ganha ${reais(o.ganho)}`, o.porque].filter(Boolean).join(", ")}</small>
                  </span>
                </a>
                <Selo nota={o.nota} />
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>Quanto cada loja te paga</h3>
      <ul>
        {c.lojas.map((l) => (
          <li key={l.id} className="is-junto">
            <label htmlFor={`cr-${l.id}`}>
              {l.nome}
              {l.real > 0 && <small>{`Pelas suas vendas: ${l.real.toLocaleString("pt-BR")}%`}</small>}
            </label>
            {l.real > 0 ? null : (
              <span className="cr-pct num">
                <input
                  id={`cr-${l.id}`}
                  key={l.informada}
                  className="campo"
                  inputMode="decimal"
                  placeholder="0"
                  defaultValue={l.informada ? l.informada.toLocaleString("pt-BR") : ""}
                  onBlur={(e) => {
                    const v = Number(e.target.value.replace(",", ".")) || 0;
                    if (v !== l.informada) ajustar({ comissoes: { [l.id]: v } });
                  }}
                />
                %
              </span>
            )}
          </li>
        ))}
        {c.modo === "decide" && (
          <li className="is-junto">
            <label htmlFor="cr-corte">Nota mínima para sair sozinha</label>
            <input id="cr-corte" key={c.corte} className="campo num" type="number" min={0} max={95} defaultValue={c.corte} onBlur={(e) => Number(e.target.value) !== c.corte && ajustar({ corte: Number(e.target.value) })} />
          </li>
        )}
        {ligada && (
          <li className="is-junto">
            <span>Escolhas suas com que ela aprende</span>
            <b className="num">{c.escolhas.toLocaleString("pt-BR")}</b>
          </li>
        )}
      </ul>
    </section>
  );
}
