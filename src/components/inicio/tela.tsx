"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import { Avatar, nomeDe } from "@/components/conversas/pecas";
import { nomeLoja, reais } from "@/components/funil/comum";
import { Braco, CorpoRobo } from "@/components/galpao/robo";
import { MarcaCanal } from "@/components/marca-canal";
import { CANAIS } from "@/lib/canais";
import type { DadosInicio, EtapaInicio, PorLoja } from "@/lib/inicio";

const LOGOS: Record<string, string> = {
  mercadolivre: "/logos/mercadolivre-oficial.png",
  amazon: "/logos/amazon.svg",
  shopee: "/logos/shopee.svg",
  aliexpress: "/logos/aliexpress.svg",
  awin: "/logos/magalu.png",
};
const ETAPAS: Array<{ id: EtapaInicio; nome: string; titulo: string }> = [
  { id: "chegaram", nome: "Chegaram", titulo: "Chegaram em 7 dias" },
  { id: "fila", nome: "Na fila", titulo: "Na fila agora" },
  { id: "sairam", nome: "Saíram", titulo: "Saíram em 7 dias" },
  { id: "venderam", nome: "Vendas", titulo: "Vendas em 7 dias" },
];
/** De cima para baixo na coluna. */
const PARTES = [
  { id: "problema", nome: "Com problema" },
  { id: "sem_conferir", nome: "Sem conferir" },
  { id: "boas", nome: "Boas" },
] as const;

const numero = (n: number) => n.toLocaleString("pt-BR");
const soma = (l: PorLoja) => l.boas + l.sem_conferir + l.problema;
const total = (lojas: PorLoja[]) => lojas.reduce((t, l) => t + soma(l), 0);

export function TelaInicio({ d, nome }: { d: DadosInicio; nome: string }) {
  const router = useRouter();
  const [etapa, setEtapa] = useState<EtapaInicio>("chegaram");
  useEffect(() => {
    const id = window.setInterval(() => document.visibilityState === "visible" && router.refresh(), 20_000);
    return () => window.clearInterval(id);
  }, [router]);

  const cumprimento = d.hora < 5 || d.hora >= 18 ? "Boa noite" : d.hora < 12 ? "Bom dia" : "Boa tarde";
  const maior = Math.max(1, ...ETAPAS.map((e) => total(d.etapas[e.id].lojas)));

  return (
    <div className="in">
      <header className="in-ola">
        <svg viewBox="-46 -128 98 130" aria-hidden>
          <CorpoRobo />
          <Braco d="M-18-46-34-30" mao={[-36, -27]} />
          <g className="in-aceno">
            <Braco d="M18-46 36-58 40-76" mao={[41, -80]} />
          </g>
        </svg>
        <h1>
          {cumprimento}
          {nome && (
            <>
              , <span>{nome}</span>
            </>
          )}
        </h1>
      </header>

      <div className="in-regua" role="group" aria-label="Etapa no gráfico">
        {ETAPAS.map((e) => {
          const { lojas, hoje } = d.etapas[e.id];
          const n = total(lojas);
          return (
            <button key={e.id} type="button" aria-pressed={etapa === e.id} onClick={() => setEtapa(e.id)}>
              <span>
                {e.nome}
                {Boolean(hoje) && <small className="num">{numero(hoje!)} hoje</small>}
              </span>
              <strong className="num">{numero(n)}</strong>
              <i aria-hidden style={{ "--ate": `${n ? Math.max(3, (n / maior) * 100) : 0}%` } as CSSProperties} />
            </button>
          );
        })}
      </div>

      <ul className="in-tres" aria-label="Seus canais">
          {d.canais.map((c) => {
            const { nome: canal, funil, ligar, destinos, destino } = CANAIS.find((x) => x.id === c.id)!;
            return (
              <li key={c.id}>
                <Link href={!c.ligado || c.caiu ? ligar : c.destinos ? funil : destinos}>
                  <MarcaCanal canal={c.id} tamanho={48} apagada={!c.ligado} />
                  <b>{canal}</b>
                  {!c.ligado ? (
                    <em>Ligar</em>
                  ) : c.caiu ? (
                    <em>Conectar de novo</em>
                  ) : !c.destinos ? (
                    <em>Escolher {destino}</em>
                  ) : (
                    <>
                      <strong className="num">{numero(c.hoje)}</strong>
                      <small className="num">
                        {c.hoje === 1 ? "saiu hoje" : "saíram hoje"}, {numero(c.na_fila)} na fila
                      </small>
                      <small className="num">{c.seguro ? "Segurado" : c.sozinhos ? `${c.sozinhos} de ${c.destinos} no automático` : "Só quando você manda"}</small>
                      {c.comissao > 0 && <small className="num">{reais(c.comissao)} em 30 dias</small>}
                    </>
                  )}
                </Link>
              </li>
            );
          })}
      </ul>

      <div className="in-grade">
        <Lojas key={etapa} titulo={ETAPAS.find((e) => e.id === etapa)!.titulo} lojas={d.etapas[etapa].lojas} partes={etapa !== "venderam"} />

        <Link href="/rastreamento" className="in-cartao">
          <span>
            <b>{d.operacao || "pega-oferta"}</b>
            <ArrowUpRight aria-hidden className="h-6 w-6" />
          </span>
          <svg viewBox="0 0 44 34" aria-hidden>
            <rect width="44" height="34" rx="7" fill="#ffd23f" />
            <path d="M0 12h14v10H0M44 12H30v10h14M14 0v34M30 0v34" fill="none" stroke="#8a5a00" strokeWidth="1.6" />
          </svg>
          <strong className="num">{reais(d.comissao)}</strong>
          <span>
            <span>Comissão em 30 dias</span>
            {d.numero && <span className="num" title="WhatsApp ligado">•••• {d.numero}</span>}
          </span>
        </Link>

        <Medidor {...d.vereditos} />

        <div className="in-lado">
          {d.conversas !== null && (
            <section className="in-gente">
              <h2>
                <Link href="/conversas">Conversas</Link>
              </h2>
              {d.conversas.length ? (
                <ul>
                  {d.conversas.map((c) => (
                    <li key={c.id}>
                      <Link href={`/conversas?id=${encodeURIComponent(c.id)}`} title={nomeDe(c)} aria-label={`${nomeDe(c)}${c.nao_lidas ? `, ${c.nao_lidas} por ler` : ""}`}>
                        <Avatar nome={nomeDe(c)} foto={c.foto} tamanho={58} />
                        {c.nao_lidas > 0 && <em className="num">{c.nao_lidas}</em>}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Ninguém chamou ainda.</p>
              )}
            </section>
          )}

          <section className="in-arrumar">
            <h2>{d.arrumar.length ? "Precisa de você" : "Tudo funcionando"}</h2>
            {d.arrumar.length ? (
              <ul>
                {d.arrumar.slice(0, 3).map((p) => (
                  <li key={p.id}>
                    <span>{p.texto}</span>
                    <Link href={p.href}>{p.botao}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Check aria-hidden className="mx-auto h-9 w-9" />
            )}
            {d.arrumar.length > 3 && (
              <Link href="/ia#arrumar" className="in-mais">
                Mais {d.arrumar.length - 3}
              </Link>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** Uma coluna por loja. Passar o mouse ou tocar numa loja troca a legenda pelos numeros dela. */
function Lojas({ titulo, lojas, partes }: { titulo: string; lojas: PorLoja[]; partes: boolean }) {
  const [foco, setFoco] = useState("");
  const maior = Math.max(1, ...lojas.map(soma));
  const vistas = lojas.filter((l) => !foco || l.loja === foco);
  return (
    <section className="in-lojas">
      <h2>{foco ? nomeLoja(foco) : titulo}</h2>
      {partes && (
        <ul className="in-legenda">
          {[...PARTES].reverse().map((p) => (
            <li key={p.id}>
              <i className={`is-${p.id}`} aria-hidden />
              {p.nome} <b className="num">{numero(vistas.reduce((t, l) => t + l[p.id], 0))}</b>
            </li>
          ))}
        </ul>
      )}
      <div className="in-colunas" onPointerLeave={() => setFoco("")}>
        {lojas.map((l, i) => (
          <button
            key={l.loja}
            type="button"
            aria-label={`${nomeLoja(l.loja)}: ${soma(l)}${partes ? `, ${l.boas} boas, ${l.sem_conferir} sem conferir, ${l.problema} com problema` : ""}`}
            className={foco && foco !== l.loja ? "is-fora" : ""}
            onPointerEnter={(e) => e.pointerType === "mouse" && setFoco(l.loja)}
            onFocus={() => setFoco(l.loja)}
            onBlur={() => setFoco("")}
          >
            <span className="in-coluna" style={{ animationDelay: `${i * 45}ms` }}>
              <strong className="num">{numero(soma(l))}</strong>
              {PARTES.map((p) => l[p.id] > 0 && <i key={p.id} className={`is-${p.id}`} style={{ flexGrow: l[p.id] / maior }} />)}
              <s style={{ flexGrow: 1 - soma(l) / maior }} />
            </span>
            {LOGOS[l.loja] ? <img src={LOGOS[l.loja]} alt="" /> : <em>Outras</em>}
          </button>
        ))}
      </div>
    </section>
  );
}

const ARCO = "M22 122A98 98 0 0 1 218 122";

/** De tudo que a sala de quebra conferiu na semana, quanto presta. */
function Medidor({ boas, duvidosas, lixo }: { boas: number; duvidosas: number; lixo: number }) {
  const conferidas = boas + duvidosas + lixo;
  const fatias = [
    { nome: "Boas", n: boas, cor: "var(--in-boa)" },
    { nome: "Duvidosas", n: duvidosas, cor: "var(--in-duvida)" },
    { nome: "Lixo", n: lixo, cor: "var(--in-lixo)" },
  ];
  let ja = 0;
  return (
    <Link href="/quebra" className="in-medidor">
      <h2>Ofertas que prestam</h2>
      <div>
        <svg viewBox="0 0 240 134" aria-hidden>
          <path d={ARCO} pathLength={100} className="is-trilho" />
          {conferidas > 0 &&
            fatias.map((f) => {
              const tam = (f.n / conferidas) * 100;
              const inicio = ja;
              ja += tam;
              // A folga entre as fatias sai da ponta de cada uma
              return tam > 0 && <path key={f.nome} d={ARCO} pathLength={100} stroke={f.cor} strokeDasharray={`${Math.max(0.6, tam - (ja < 99.9 ? 1.4 : 0))} 200`} strokeDashoffset={-inicio} />;
            })}
        </svg>
        <strong className="num">{conferidas ? `${Math.round((boas / conferidas) * 100)}%` : "0"}</strong>
      </div>
      <ul>
        {fatias.map((f) => (
          <li key={f.nome}>
            <i aria-hidden style={{ background: f.cor }} />
            {f.nome} <b className="num">{numero(f.n)}</b>
          </li>
        ))}
      </ul>
    </Link>
  );
}
