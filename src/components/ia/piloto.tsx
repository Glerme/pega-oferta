import { useState } from "react";
import { pedir, quando } from "@/components/funil/comum";
import type { LinhaDoDiario } from "@/lib/diario";
import type { ModoPiloto } from "@/lib/ia/piloto";
import { ComCaminho } from "@/components/ui/com-caminho";

const MODOS = [
  { id: "desligado", nome: "Desligado" },
  { id: "sugere", nome: "Sugere" },
  { id: "faz", nome: "Faz" },
] as const;
const FAZ = {
  desligado: "Ninguém mexe nos ajustes além de você.",
  sugere: "A cada 3 horas a IA olha os resultados e sugere ajustes de nota mínima, intervalo, desconto, destinos e fontes. Só muda se você aceitar.",
  faz: "A cada 3 horas a IA muda no máximo 3 ajustes, um passo pequeno por vez, e anota aqui o motivo. Ela não envia nada nem solta o que você segurou.",
};
const ESTADO = { feito: "", desfeito: "Desfeito", sugestao: "", recusado: "Recusado" };

/** Quem cuida dos ajustes, e tudo que foi feito por voce, com volta. */
export function Piloto({ modo, diario, ligada, carregar }: { modo: ModoPiloto; diario: LinhaDoDiario[]; ligada: boolean; carregar: () => void }) {
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState("");
  async function pede(corpo: Record<string, unknown>, id = "") {
    setErro("");
    setIndo(id);
    const r = await pedir("/api/ia", "POST", corpo);
    setIndo("");
    if (r.erro) setErro(String(r.erro));
    carregar();
  }
  return (
    <section className="linhas">
      <div className="troca" role="radiogroup" aria-label="O que o piloto faz">
        {MODOS.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={modo === m.id} disabled={!ligada && m.id !== "desligado"} onClick={() => pede({ acao: "piloto", modo: m.id })}>
            {m.nome}
          </button>
        ))}
      </div>
      <p className="cr-faz">{ligada ? FAZ[modo] : "Para usar o piloto, ligue uma IA em Ligar a IA."}</p>
      {erro && <p className="balcao-erro"><ComCaminho texto={erro} /></p>}
      <h3>Diário</h3>
      {diario.length === 0 ? (
        <p className="cr-faz">O que a IA e os programas ligados pela API fizerem aparece aqui.</p>
      ) : (
        <ul>
          {diario.map((l) => (
            <li key={l.id} className={`dia ${l.estado === "desfeito" || l.estado === "recusado" ? "is-voltou" : ""}`}>
              <span>
                {l.oferta_id ? <a href={`/ofertas?oferta=${l.oferta_id}`}>{l.fez}</a> : <b>{l.fez}</b>}
                {l.porque && <small>{l.porque}</small>}
                <small className="num">{[l.quem, quando(l.em), ESTADO[l.estado]].filter(Boolean).join(", ")}</small>
              </span>
              <span className="linhas-fim">
                {l.estado === "feito" && l.volta && (
                  <button type="button" disabled={indo === l.id} onClick={() => pede({ acao: "desfazer", id: l.id }, l.id)}>
                    Desfazer
                  </button>
                )}
                {l.estado === "sugestao" && (
                  <>
                    <button type="button" disabled={indo === l.id} onClick={() => pede({ acao: "sugestao", id: l.id, sim: false }, l.id)}>
                      Recusar
                    </button>
                    <button type="button" disabled={indo === l.id} className="is-sim" onClick={() => pede({ acao: "sugestao", id: l.id, sim: true }, l.id)}>
                      Aceitar
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
