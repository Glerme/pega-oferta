"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, CircleAlert, CircleX, ExternalLink, Minus, RefreshCw, Undo2, X } from "lucide-react";
import { Foto } from "@/components/funil/cartao";
import { nomeLoja, quando, reais } from "@/components/funil/comum";
import type { RaioX as Dados } from "@/lib/quebra-tela";
import type { Tom, Veredito } from "@/lib/veredito";

export const NOME_VEREDITO: Record<Veredito, string> = { boa: "Boa", sem_conferir: "Não conferida", duvidosa: "Duvidosa", lixo: "Lixo" };

const ICONE: Record<Tom, typeof Check> = { bom: Check, neutro: Minus, alerta: CircleAlert, ruim: CircleX };

export function Porque({ tom, children }: { tom: Tom; children: React.ReactNode }) {
  const Icone = ICONE[tom];
  return (
    <span className={`qb-porque is-${tom}`}>
      <Icone className="h-[17px] w-[17px]" aria-hidden />
      <span>{typeof children === "string" ? children.replace(/R\$ /g, "R$\u00a0") : children}</span>
    </span>
  );
}

const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/** Preco do produto no tempo, em degraus: ele fica igual ate mudar. */
export function Precos({ precos, anunciado }: { precos: Dados["precos"]; anunciado: number }) {
  const [sobre, setSobre] = useState<number | null>(null);
  const L = 380;
  const A = 96;
  const inicio = Date.parse(precos[0].em);
  const fim = Math.max(Date.now(), inicio + 1);
  const valores = precos.map((p) => p.preco);
  const menor = Math.min(...valores);
  const maior = Math.max(...valores, anunciado);
  const x = (em: string) => ((Date.parse(em) - inicio) / (fim - inicio)) * L;
  const y = (v: number) => 8 + (1 - (v - menor) / (maior - menor || 1)) * (A - 16);
  const linha = precos.map((p, i) => (i ? `H${x(p.em)}V${y(p.preco)}` : `M0 ${y(p.preco)}`)).join("") + `H${L}`;
  const ponto = sobre == null ? null : precos[sobre];
  return (
    <figure className="qb-precos">
      <figcaption className="num">
        {ponto ? (
          <>
            <b>{reais(ponto.preco)}</b> em {dia(ponto.em)}
          </>
        ) : (
          <>
            De <b>{reais(menor)}</b> a <b>{reais(Math.max(...valores))}</b> desde {dia(precos[0].em)}
          </>
        )}
      </figcaption>
      <svg
        viewBox={`0 0 ${L} ${A}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Preço de ${reais(menor)} a ${reais(Math.max(...valores))} desde ${dia(precos[0].em)}`}
        onPointerLeave={() => setSobre(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const em = inicio + ((e.clientX - r.left) / r.width) * (fim - inicio);
          setSobre(Math.max(0, precos.findLastIndex((p) => Date.parse(p.em) <= em)));
        }}
      >
        <path d={`M0 ${y(menor)}H${L}`} className="qb-menor" />
        <path d={linha} className="qb-traco" />
        {ponto && <path d={`M${x(ponto.em)} 0V${A}`} className="qb-mira" />}
      </svg>
    </figure>
  );
}

export type AcaoQuebra = "liberar" | "fora" | "acertar" | "conferir" | "desfazer" | "guardar";

/** A oferta aberta: o que chegou, por onde o link passou e o que a loja mostrou. */
export function RaioX({ o, ocupado, aoAgir }: { o: Dados; ocupado: string; aoAgir: (a: AcaoQuebra) => void }) {
  const naLoja = o.preco_loja > 0;
  const difere = naLoja && o.preco_loja > o.preco * 1.02 + 0.5;
  const travado = Boolean(ocupado);
  const v = o.veredito || null;
  return (
    <article className="qb-raio" aria-label={o.titulo}>
      <header>
        <Foto src={o.imagem_url} />
        <div>
          <b className={`qb-selo is-${v}`}>{o.decisao === "liberada" ? "Liberada" : o.decisao === "fora" ? "Jogada fora" : v ? NOME_VEREDITO[v] : "Quebrando"}</b>
          <h2>{o.titulo}</h2>
        </div>
      </header>

      <dl className="num qb-lados">
        <div>
          <dt>Na mensagem</dt>
          <dd>{o.preco_anunciado > 0 ? reais(o.preco_anunciado) : "Sem preço"}</dd>
        </div>
        <div className={difere ? "is-pior" : naLoja ? "is-certo" : ""}>
          <dt>{o.lida_em ? `Na loja, ${quando(o.lida_em)}` : "Na loja"}</dt>
          <dd>{naLoja ? reais(o.preco_loja) : o.lida_em ? "Acabou" : "Não deu para ver"}</dd>
        </div>
      </dl>

      <div className="qb-acoes">
        {o.solta ? (
          <button type="button" disabled={travado} className="fn-bot is-forte" onClick={() => aoAgir("guardar")}>
            <Check className="h-4 w-4" /> Guardar e liberar
          </button>
        ) : (
          <>
            {difere && o.decisao === "" && (
              <button type="button" disabled={travado} className="fn-bot is-forte" onClick={() => aoAgir("acertar")}>
                <Check className="h-4 w-4" /> Liberar por {reais(o.preco_loja)}
              </button>
            )}
            {!o.passa && (
              <button type="button" disabled={travado} className={`fn-bot ${difere && o.decisao === "" ? "" : "is-forte"}`} onClick={() => aoAgir("liberar")}>
                {!(difere && o.decisao === "") && <Check className="h-4 w-4" />} {difere ? "Liberar assim mesmo" : "Liberar"}
              </button>
            )}
            {o.decisao !== "fora" && (
              <button type="button" disabled={travado} className="fn-bot" onClick={() => aoAgir("fora")}>
                <X className="h-4 w-4" /> Jogar fora
              </button>
            )}
            {o.decisao !== "" && (
              <button type="button" disabled={travado} className="fn-bot" onClick={() => aoAgir("desfazer")}>
                <Undo2 className="h-4 w-4" /> Desfazer
              </button>
            )}
          </>
        )}
      </div>

      <div className="qb-motivos">
        {o.motivos.map((m) => (
          <Porque key={m.texto} tom={m.tom}>
            {m.texto}
          </Porque>
        ))}
        {o.ia && (
          <p className="qb-ia">
            <b>{o.ia.decisao === "liberar" ? "A IA liberaria" : o.ia.decisao === "fora" ? "A IA jogaria fora" : "A IA deixou para você"}</b>
            {o.ia.porque && `: ${o.ia.porque}`}
          </p>
        )}
      </div>

      <div className="qb-dados">
      <section>
        <h3>Caminho do link</h3>
        <ol className="qb-caminho">
          {o.caminho.map((p, i) => (
            <li key={i} className={`is-${p.tipo}`} style={{ "--i": i } as React.CSSProperties}>
              <span>{p.nome}</span>
              {p.tag && (p.tipo === "seu" ? <b>{p.tag}</b> : <s title="Tag de outro afiliado, tirada">{p.tag}</s>)}
            </li>
          ))}
        </ol>
      </section>

      {o.precos.length > 1 && (
        <section>
          <h3>Preço no tempo</h3>
          <Precos precos={o.precos} anunciado={o.preco} />
        </section>
      )}

      {o.vieram.length > 0 && (
        <section>
          <h3>Também mandaram</h3>
          <ul className="num qb-vieram">
            {o.vieram.map((r) => (
              <li key={r.origem}>
                <span>{r.origem}</span>
                {r.cupom && <em>{r.cupom}</em>}
                <b>{r.preco > 0 ? reais(r.preco) : "sem preço"}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      </div>

      <footer>
        {o.url_loja && (
          <a href={o.url_loja} target="_blank" rel="noreferrer noopener">
            <ExternalLink className="h-4 w-4" /> Abrir na {nomeLoja(o.loja)}
          </a>
        )}
        {!o.solta && (
          <button type="button" disabled={travado} onClick={() => aoAgir("conferir")}>
            <RefreshCw className={`h-4 w-4 ${ocupado === "conferir" ? "animate-spin" : ""}`} /> {ocupado === "conferir" ? "Conferindo" : "Conferir agora"}
          </button>
        )}
        {o.motivos.some((m) => /tag de afiliado/.test(m.texto)) && <Link href="/marcas">Pôr a sua tag</Link>}
      </footer>
    </article>
  );
}
