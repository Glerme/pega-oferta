"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Pencil, Send, Trash2, X } from "lucide-react";
import { Folha } from "@/components/galpao/folha";
import { EditarOfertaModal } from "@/components/editar-oferta-modal";
import { MarcaCanal } from "@/components/marca-canal";
import { NotaAberta } from "@/components/ofertas/nota";
import type { NotaCompleta } from "@/lib/curadoria";
import type { FichaLoja } from "@/lib/leitura-loja";
import { CANAIS, canalDoDestino, ehCanalDoZap, type Canal } from "@/lib/canais";
import { motivoPedeNovoLink } from "@/lib/motivos-link";
import type { Oferta } from "@/lib/db";
import { Foto } from "./cartao";
import { decidir, enviarPara, moverFila, nomeLoja, pedir, quando, reais, type Avisar, type DestinoFunil } from "./comum";

interface Dados {
  oferta: Oferta;
  destinos: DestinoFunil[];
  saidas: Record<string, { em: string; vezes: number }>;
  nota: NotaCompleta;
  ficha: FichaLoja | null;
}

/** Uma oferta e os tres canais lado a lado: onde ela saiu, onde espera e onde nao combinou. */
export function DetalheOferta({ id, canais, aoFechar, aoMudar, avisar }: { id: string; canais: Record<Canal, boolean>; aoFechar: () => void; aoMudar: () => void; avisar: Avisar }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [confirmar, setConfirmar] = useState<"" | "apagar" | "mandar">("");
  const [editando, setEditando] = useState(false);

  const carregar = useCallback(async () => {
    const r = await pedir(`/api/funil?oferta=${encodeURIComponent(id)}`, "GET");
    if (!r.oferta) {
      avisar(String(r.erro || "Essa oferta não existe mais."), false);
      aoFechar();
      return;
    }
    setDados(r as unknown as Dados);
  }, [id, avisar, aoFechar]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function fazer(chave: string, acao: () => Promise<{ ok: boolean; texto: string } | unknown>) {
    setOcupado(chave);
    const r = (await acao()) as { ok?: boolean; texto?: string } | undefined;
    if (r?.texto) avisar(r.texto, r.ok);
    await carregar();
    setOcupado("");
    setConfirmar("");
    aoMudar();
  }

  const o = dados?.oferta;
  const faltam = dados?.destinos.filter((d) => d.status !== "enviada") ?? [];
  const naFila = faltam.filter((d) => d.status === "fila").length;

  function situacao(d: DestinoFunil): string {
    const saiu = dados?.saidas[d.jid];
    if (d.status === "enviada") return saiu ? `Saiu ${quando(saiu.em)}${saiu.vezes > 1 ? `, ${saiu.vezes} vezes` : ""}` : "Já saiu";
    if (d.status === "fila") return "Na fila";
    return d.motivo || (d.status === "descartada" ? "Não combinou" : "Fora da fila");
  }

  return (
    <>
      <Folha titulo="Oferta" larga fechar={aoFechar}>
        {!o ? (
          <div aria-busy className="dt-espera" />
        ) : (
          <div className="dt">
            <header>
              <Foto src={o.imagem_url} />
              <div>
                <h3>{o.titulo}</h3>
                <p className="num dt-preco">
                  <strong>{o.preco > 0 ? reais(o.preco) : "Sem preço"}</strong>
                  {o.preco_antigo ? <s>{reais(o.preco_antigo)}</s> : null}
                  {o.desconto_pct ? <em>-{o.desconto_pct}%</em> : null}
                </p>
                <p className="num dt-meta">{[nomeLoja(o.loja), o.origem_label, o.cliques ? `${o.cliques} cliques` : ""].filter(Boolean).join(", ")}</p>
                <div className="dt-ferramentas">
                  {o.cupom && (
                    <button type="button" className="fn-bot" onClick={() => navigator.clipboard.writeText(o.cupom).then(() => setCopiado(true), () => avisar(`Cupom: ${o.cupom}`))}>
                      {copiado ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />} {o.cupom}
                    </button>
                  )}
                  <button type="button" className="fn-bot" onClick={() => setEditando(true)}>
                    <Pencil className="h-4 w-4" /> Editar oferta
                  </button>
                  <a href={`/ir/${o.id}`} target="_blank" rel="noreferrer" className="fn-bot">
                    <ExternalLink className="h-4 w-4" /> Abrir na loja
                  </a>
                </div>
              </div>
            </header>

            <NotaAberta n={dados!.nota} ficha={dados!.ficha} />

            <div className="dt-canais">
              {CANAIS.map((c) => {
                const meus = dados!.destinos.filter((d) => canalDoDestino(d.jid) === c.id);
                const esperando = meus.filter((d) => d.status !== "enviada");
                const fila = esperando.some((d) => d.status === "fila");
                return (
                  <section key={c.id} aria-label={c.nome}>
                    <h4>
                      <MarcaCanal canal={c.id} tamanho={34} apagada={!canais[c.id]} /> {c.nome}
                    </h4>
                    {meus.length === 0 ? (
                      <p className="dt-sem">
                        <Link href={canais[c.id] ? c.destinos : c.ligar}>{canais[c.id] ? `Escolher ${c.destino}` : `Ligar ${c.nome}`}</Link>
                      </p>
                    ) : (
                      <>
                        <ul>
                          {meus.map((d) => {
                            const precisaTrocar = motivoPedeNovoLink(d.motivo);
                            return (
                              <li key={d.jid}>
                                <span>
                                  <b>{d.nome}{ehCanalDoZap(d.jid) && " (canal)"}</b>
                                  <small className={`num is-${d.status}`}>{situacao(d)}</small>
                                </span>
                                {d.status === "fila" && (
                                  <button type="button" disabled={Boolean(ocupado)} title="Tirar da fila" aria-label={`Tirar da fila de ${d.nome}`} onClick={() => fazer(d.jid, () => moverFila(o.id, d.jid, "descartar"))}>
                                    <X className="h-4 w-4" />
                                  </button>
                                )}
                                {precisaTrocar ? (
                                  <button type="button" className="fn-bot" onClick={() => setEditando(true)}>
                                    <Pencil className="h-3.5 w-3.5" /> Trocar link
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={Boolean(ocupado)}
                                    title={d.status === "enviada" ? "Mandar de novo" : "Mandar agora"}
                                    aria-label={`${d.status === "enviada" ? "Mandar de novo" : "Mandar agora"} para ${d.nome}`}
                                    onClick={() => fazer(d.jid, () => enviarPara(o.id, d.jid))}
                                  >
                                    <Send className="h-4 w-4" />
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                        {esperando.length > 0 && !esperando.every((d) => motivoPedeNovoLink(d.motivo)) && (
                          <button type="button" className="fn-bot" disabled={Boolean(ocupado)} onClick={() => fazer(c.id, () => decidir(o.id, fila ? "tirar" : "fila", c.id))}>
                            {fila ? "Tirar da fila" : "Pôr na fila"}
                          </button>
                        )}
                      </>
                    )}
                  </section>
                );
              })}
            </div>

            <footer>
              {faltam.length > 0 && (
                <button
                  type="button"
                  className="fn-bot is-forte"
                  disabled={Boolean(ocupado)}
                  onClick={() => (confirmar === "mandar" || faltam.length === 1 ? fazer("mandar", () => decidir(o.id, "mandar")) : setConfirmar("mandar"))}
                >
                  <Send className="h-4 w-4" />
                  {ocupado === "mandar" ? "Mandando" : confirmar === "mandar" ? `Mandar em ${faltam.length} lugares?` : "Mandar em todos"}
                </button>
              )}
              {naFila > 0 && (
                <button type="button" className="fn-bot" disabled={Boolean(ocupado)} onClick={() => fazer("tirar", () => decidir(o.id, "tirar"))}>
                  Tirar de todos
                </button>
              )}
              <button
                type="button"
                className={`fn-bot ${confirmar === "apagar" ? "is-perigo" : ""}`}
                disabled={Boolean(ocupado)}
                onClick={async () => {
                  if (confirmar !== "apagar") return setConfirmar("apagar");
                  await pedir(`/api/ofertas/${o.id}`, "DELETE");
                  aoMudar();
                  aoFechar();
                }}
              >
                <Trash2 className="h-4 w-4" /> {confirmar === "apagar" ? "Apagar mesmo?" : "Apagar"}
              </button>
            </footer>
          </div>
        )}
      </Folha>
      {o && editando && (
        <EditarOfertaModal
          oferta={o}
          onClose={() => setEditando(false)}
          onSalvo={async (_id, disparar) => {
            setEditando(false);
            if (disparar) await decidir(o.id, "mandar");
            await carregar();
            aoMudar();
          }}
        />
      )}
    </>
  );
}
