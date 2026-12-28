"use client";

import { useState } from "react";
import { Package, Pencil, Plus, Send, X } from "lucide-react";
import { motivoPedeNovoLink } from "@/lib/motivos-link";
import { nomeLoja, quando, reais, type CartaoFunil, type VendaFunil } from "./comum";

export function Foto({ src, className = "" }: { src: string; className?: string }) {
  const [falhou, setFalhou] = useState("");
  return (
    <span className={`foto ${className}`}>
      {src && falhou !== src ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFalhou(src)} /> : <Package aria-hidden />}
    </span>
  );
}

/** O que falta para ela sair, em poucas palavras. */
function situacao(c: CartaoFunil, etapa: "chegou" | "fila"): string {
  if (etapa === "chegou") return c.motivo || (c.faltam ? "Não combinou" : "Sem destino");
  return c.ja_saiu ? `Saiu em ${c.ja_saiu} de ${c.ja_saiu + c.faltam}` : c.destino;
}

/** Oferta esperando voce: a foto manda, e o botao aparece em cima dela. */
export function Cartao({
  c,
  etapa,
  ocupado,
  aoAbrir,
  aoEnviar,
  aoMover,
}: {
  c: CartaoFunil;
  etapa: "chegou" | "fila";
  ocupado: boolean;
  aoAbrir: () => void;
  aoEnviar: () => void;
  aoMover: (para: "voltar" | "descartar") => void;
}) {
  return (
    <article className={`of ${ocupado ? "is-ocupado" : ""}`}>
      <button type="button" onClick={aoAbrir} className="of-abre">
        <Foto src={c.imagem_url} />
        <span className="num of-preco">
          <strong>{c.preco > 0 ? reais(c.preco) : "Sem preço"}</strong>
          {c.desconto_pct ? <em>-{c.desconto_pct}%</em> : null}
        </span>
        <span className="of-titulo">{c.titulo}</span>
        <span className="num of-meta">
          {nomeLoja(c.loja)}, {quando(c.em)}
        </span>
        <span className={`of-meta ${etapa === "chegou" ? "is-motivo" : ""}`}>{situacao(c, etapa)}</span>
      </button>
      <div className="of-acoes">
        {etapa === "fila" ? (
          <>
            <button type="button" disabled={ocupado} onClick={c.jid ? aoEnviar : aoAbrir} className="of-enviar" aria-label={`Enviar: ${c.titulo}`}>
              <Send className="h-4 w-4" /> {ocupado ? "Enviando" : "Enviar"}
            </button>
            {c.jid && (
              <button type="button" disabled={ocupado} onClick={() => aoMover("descartar")} aria-label={`Tirar da fila: ${c.titulo}`} title="Tirar da fila" className="of-tirar">
                <X className="h-4 w-4" />
              </button>
            )}
          </>
        ) : motivoPedeNovoLink(c.motivo) ? (
          <button type="button" disabled={ocupado} onClick={aoAbrir} className="of-enviar" aria-label={`Trocar link: ${c.titulo}`}>
            <Pencil className="h-4 w-4" /> Trocar link
          </button>
        ) : (
          <button type="button" disabled={ocupado} onClick={c.jid ? () => aoMover("voltar") : aoAbrir} className="of-enviar" aria-label={`Pôr na fila: ${c.titulo}`}>
            <Plus className="h-4 w-4" /> Pôr na fila
          </button>
        )}
      </div>
    </article>
  );
}

/** O que ja passou: uma linha pequena. */
export function Linha({ c, aoAbrir }: { c: CartaoFunil; aoAbrir: () => void }) {
  return (
    <article>
      <button type="button" onClick={aoAbrir} className="li">
        <Foto src={c.imagem_url} />
        <span className="li-texto">
          <strong>{c.titulo}</strong>
          <span className="num">
            {c.simulado ? "Simulada, " : ""}
            {c.destino}, {quando(c.em)}
            {c.cliques > 0 && `, ${c.cliques} ${c.cliques === 1 ? "clique" : "cliques"}`}
          </span>
        </span>
      </button>
    </article>
  );
}

export function LinhaVenda({ v }: { v: VendaFunil }) {
  return (
    <article className="li">
      <Foto src={v.imagem_url} />
      <span className="li-texto">
        <strong>{v.produto}</strong>
        <b className="num">+{reais(v.comissao)}</b>
        <span className="num">{v.destino || nomeLoja(v.loja)}</span>
      </span>
    </article>
  );
}
