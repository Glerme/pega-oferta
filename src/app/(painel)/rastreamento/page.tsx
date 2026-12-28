"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Link2, RefreshCw } from "lucide-react";
import { Foto } from "@/components/funil/cartao";
import { useAssunto } from "@/components/galpao/balcao";
import { Folha } from "@/components/galpao/folha";
import { LigarLinkProprio, type LinkProprio } from "@/components/rastreamento/link-proprio";
import { SeloRede, quando, reais } from "@/components/redes/comum";
import { MarcaCanal } from "@/components/marca-canal";
import { Aviso } from "@/components/ui/aviso";
import { CANAIS, type Canal } from "@/lib/canais";
import { ComCaminho } from "@/components/ui/com-caminho";
import { ehCanalDoZap } from "@/lib/canais";

interface Rastreio {
  jid: string;
  amazon_tag: string;
  ml_word: string;
  ml_tool: string;
  subid: string;
  subid_automatico: boolean;
}

interface Perfil {
  jid: string;
  nome: string;
  tipo: Canal | "bio";
  rede: string;
  posts: number;
  cliques: number;
  unicos: number;
  vendas: number;
  comissao: number;
  por_post: number;
  rastreio: Rastreio;
}

export interface Painel {
  dias: number;
  totais: {
    posts: number;
    vendas: number;
    comissao: number;
    valor: number;
    sem_canal: number;
    cliques: number;
    unicos: number;
    celular: number;
    visitas_bio: number;
  };
  ao_vivo: { total: number; fatias: number[]; ultimo: string };
  campeas: Array<{ id: string; titulo: string; loja: string; preco: number; imagem_url: string; cliques: number; unicos: number; canal: string }>;
  canais: Perfil[];
  serie: Array<{ dia: string; posts: number; comissao: number; vendas: number; cliques: number }>;
  calor: { posts: number[][]; vendas: number[][]; cliques: number[][] };
  ultimas: Array<{ id: string; loja: string; produto: string; comissao: number; valor: number; comprado_em: string; canal: string; status: string }>;
  lojas: { shopee: boolean; awin: boolean };
  ultima_sync: string;
  sync?: Record<"awin" | "shopee", { ok: boolean; vendas: number; erro?: string; pulado?: string }>;
  link_proprio: LinkProprio;
  teste?: { ok: boolean; detalhe: string } | null;
}

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const LOJA: Record<string, string> = { shopee: "Shopee", awin: "Awin", amazon: "Amazon", mercadolivre: "Mercado Livre" };

function SeloCanal({ c, tamanho = 46 }: { c: Pick<Perfil, "tipo" | "rede">; tamanho?: number }) {
  if (c.tipo === "redes") return <SeloRede rede={c.rede} tamanho={tamanho} />;
  if (c.tipo === "bio")
    return (
      <span
        className="grid shrink-0 place-items-center rounded-full bg-[#c2410c] text-white"
        style={{ width: tamanho, height: tamanho }}
        aria-label="Link na bio"
      >
        <Link2 className="h-[52%] w-[52%]" />
      </span>
    );
  if (c.tipo === "telegram") return <MarcaCanal canal="telegram" tamanho={tamanho} />;
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-[#25d366] text-white" style={{ width: tamanho, height: tamanho }} aria-label="WhatsApp">
      <svg viewBox="0 0 24 24" className="h-[55%] w-[55%]" fill="currentColor" aria-hidden>
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.5 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .3-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.2-1.6-1.2-3s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.3.1.2.1.8-.1 1.4Z" />
      </svg>
    </span>
  );
}

type Medida = "comissao" | "vendas" | "cliques" | "posts";
const MEDIDAS: Record<Medida, string> = { comissao: "Comissão", vendas: "Vendas", cliques: "Cliques", posts: "Posts" };

function Trocar<T extends string>({ rotulo, opcoes, valor, trocar }: { rotulo: string; opcoes: Array<[T, string]>; valor: T; trocar: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="troca">
      {opcoes.map(([id, nome]) => (
        <button key={id} type="button" role="radio" aria-checked={valor === id} onClick={() => trocar(id)}>
          {nome}
        </button>
      ))}
    </div>
  );
}

/** Um numero por vez, dia a dia. O dia apontado aparece em cima; sem apontar, o melhor. */
function PorDia({ serie }: { serie: Painel["serie"] }) {
  const tem = (Object.keys(MEDIDAS) as Medida[]).filter((m) => serie.some((s) => s[m] > 0));
  const [escolhida, setEscolhida] = useState<Medida | "">("");
  const [foco, setFoco] = useState<number | null>(null);
  if (!tem.length) return null;
  const medida = escolhida && tem.includes(escolhida) ? escolhida : tem[0];
  const max = Math.max(...serie.map((s) => s[medida]));
  const melhor = serie.findIndex((s) => s[medida] === max);
  const dia = serie[foco ?? melhor] ?? serie[melhor];
  const data = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const valor = medida === "comissao" ? reais(dia[medida]) : dia[medida].toLocaleString("pt-BR");
  return (
    <div className="text-center">
      {tem.length > 1 && <Trocar rotulo="O que mostrar" opcoes={tem.map((m) => [m, MEDIDAS[m]])} valor={medida} trocar={setEscolhida} />}
      <p className="num barras-dia">{`${foco === null ? "Melhor dia, " : ""}${data(dia.dia)}: ${valor}${medida === "comissao" ? "" : ` ${MEDIDAS[medida].toLowerCase()}`}`}</p>
      <div className="barras" role="img" aria-label={`${MEDIDAS[medida]} por dia. Melhor dia: ${data(serie[melhor].dia)}`} onPointerLeave={() => setFoco(null)}>
        {serie.map((s, i) => (
          <span key={s.dia} onPointerEnter={() => setFoco(i)} onPointerDown={() => setFoco(i)}>
            <i className={(foco ?? melhor) === i ? "is-dia" : ""} style={{ height: `${s[medida] ? Math.max(2, (s[medida] / max) * 100) : 0}%` }} />
          </span>
        ))}
      </div>
      <p className="barras-eixo num">
        <span>{data(serie[0].dia)}</span>
        <span>{data(serie[serie.length - 1].dia)}</span>
      </p>
    </div>
  );
}

/** Mapa de calor: dia da semana x hora. Mostra o horario campeao. */
function MapaCalor({ calor }: { calor: Painel["calor"] }) {
  const [tipo, setTipo] = useState<"vendas" | "cliques" | "posts">(calor.vendas.flat().some(Boolean) ? "vendas" : calor.cliques.flat().some(Boolean) ? "cliques" : "posts");
  const dados = calor[tipo];
  const max = Math.max(1, ...dados.flat());
  let melhor: [number, number, number] = [0, 0, 0];
  dados.forEach((linha, d) => linha.forEach((n, h) => n > melhor[2] && (melhor = [d, h, n])));
  return (
    <div className="text-center">
      <Trocar
        rotulo="O que o mapa mostra"
        valor={tipo}
        trocar={setTipo}
        opcoes={[
          ["vendas", "Vendas"],
          ["cliques", "Cliques"],
          ["posts", "Posts"],
        ]}
      />
      <p className="num barras-dia">{melhor[2] ? `${DIAS[melhor[0]]}, ${melhor[1]} h` : "Ainda sem dados nesse período"}</p>
      <div className="calor">
        {dados.map((linha, d) => (
          <div key={d}>
            <b>{DIAS[d]}</b>
            {linha.map((n, h) => (
              <i key={h} title={`${DIAS[d]}, ${h} h: ${n} ${tipo}`} className={n && d === melhor[0] && h === melhor[1] ? "is-melhor" : ""} style={n ? { background: `color-mix(in srgb, #d4531a ${Math.round(22 + 78 * (n / max))}%, var(--rebaixo))` } : undefined} />
            ))}
          </div>
        ))}
        <div className="num" aria-hidden>
          <b />
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h}>{h % 3 === 0 ? h : ""}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function EditarCanal({ c, dias, aoSalvar, aoFechar }: { c: Perfil; dias: number; aoSalvar: (p: Painel) => void; aoFechar: () => void }) {
  const [amazon, setAmazon] = useState(c.rastreio.amazon_tag);
  const [ml, setMl] = useState("");
  const [subid, setSubid] = useState(c.rastreio.subid);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  return (
    <form
      className="formu"
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        setErro("");
        const r = await fetch("/api/rastreamento", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao: "salvar_canal", dias, jid: c.jid, amazon_tag: amazon, ml_link: ml || undefined, subid }),
        });
        const d = await r.json();
        setSalvando(false);
        if (!r.ok) return setErro(d.erro || "Não deu para salvar.");
        aoSalvar(d);
      }}
    >
      <label>
        Tag da Amazon só deste canal
        <input value={amazon} onChange={(e) => setAmazon(e.target.value)} placeholder="Vazio usa a da conta" className="campo" />
      </label>
      <label>
        Etiqueta do Mercado Livre
        <input value={ml} onChange={(e) => setMl(e.target.value)} placeholder={c.rastreio.ml_tool ? `${c.rastreio.ml_word}, ${c.rastreio.ml_tool}` : "Cole um link gerado com a etiqueta"} className="campo" />
      </label>
      <label>
        Sub-ID da Shopee e da Awin
        <input value={subid} onChange={(e) => setSubid(e.target.value)} className="campo" maxLength={40} />
      </label>
      {erro && (
        <p role="alert" className="dica is-erro">
          <ComCaminho texto={erro} />
        </p>
      )}
      <div className="botoes !mt-1">
        <button type="button" className="fn-bot" onClick={aoFechar}>
          Cancelar
        </button>
        <button type="submit" className="fn-bot is-forte" disabled={salvando}>
          {salvando ? "Salvando" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

/** O ultimo resumo visto (30 dias): voltar para ca mostra na hora e atualiza em seguida. */
let guardado: Painel | null = null;

export default function RastreamentoPage() {
  const [escolhido, abrir] = useAssunto();
  const [dias, setDias] = useState<7 | 30 | 90>(30);
  const [p, setP] = useState<Painel | null>(guardado);
  const [buscando, setBuscando] = useState(false);
  const [editando, setEditando] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  const carregar = useCallback(async (d: number) => {
    const r = await fetch(`/api/rastreamento?dias=${d}`);
    if (!r.ok) return;
    const novo = (await r.json()) as Painel;
    if (d === 30) guardado = novo;
    setP(novo);
  }, []);

  useEffect(() => {
    carregar(dias);
  }, [dias, carregar]);

  // Com o link proprio ligado o painel acompanha os cliques ao vivo (a cada 15 s, so com a aba visivel)
  const aoVivoLigado = Boolean(p?.link_proprio.ativo);
  useEffect(() => {
    if (!aoVivoLigado) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") carregar(dias);
    }, 15_000);
    return () => clearInterval(id);
  }, [aoVivoLigado, dias, carregar]);

  async function buscarVendas() {
    setBuscando(true);
    try {
      const r = await fetch("/api/rastreamento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "sincronizar", dias }),
      });
      const d = (await r.json()) as Painel;
      setP(d);
      const partes = (["shopee", "awin"] as const)
        .map((l) => {
          const s = d.sync?.[l];
          if (!s || s.pulado) return "";
          return s.ok ? `${LOJA[l]}: ${s.vendas === 1 ? "1 venda" : `${s.vendas} vendas`}` : `${LOJA[l]}: ${s.erro}`;
        })
        .filter(Boolean);
      const falhou = (["shopee", "awin"] as const).some((l) => d.sync?.[l] && !d.sync[l].ok && !d.sync[l].pulado);
      setAviso({ ok: !falhou, texto: partes.length ? partes.join(", ") : "Nenhuma loja devolve venda ainda. Ligue a Shopee ou a Awin em Afiliado." });
    } finally {
      setBuscando(false);
    }
  }

  const t = p?.totais;
  const n = (v: number, um: string, varios: string) => (v === 1 ? `1 ${um}` : `${v.toLocaleString("pt-BR")} ${varios}`);
  const ligado = p?.link_proprio.ativo;
  const canal = p?.canais.find((c) => c.jid === editando);
  const maior = Math.max(1, ...(p?.canais.map((c) => c.comissao) ?? []));

  return (
    <>
      <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok} aoFechar={() => setAviso(null)} />
      <div className="tela vd">
        <div className="tela-topo">
          <Trocar
            rotulo="Período"
            valor={String(dias)}
            trocar={(d) => setDias(Number(d) as 7 | 30 | 90)}
            opcoes={[
              ["7", "7 dias"],
              ["30", "30 dias"],
              ["90", "90 dias"],
            ]}
          />
          <button type="button" className="fn-bot is-forte" onClick={buscarVendas} disabled={buscando}>
            <RefreshCw className={`h-4 w-4 ${buscando ? "animate-spin" : ""}`} /> {buscando ? "Buscando" : "Buscar vendas"}
          </button>
          <Link href="/configuracoes/dominios" className="fn-bot">
            <Link2 className="h-4 w-4" /> Domínios e links curtos
          </Link>
        </div>

        {p && t && (
          <>
            <section className="vd-total">
              <h2>Sua comissão</h2>
              <strong className="num">{reais(t.comissao)}</strong>
              <p className="num">
                {[`${reais(t.valor)} vendidos`, n(t.vendas, "venda", "vendas"), n(t.posts, "post", "posts"), (ligado || t.cliques > 0) && n(t.cliques, "clique", "cliques"), t.posts > 0 && t.comissao > 0 && `${reais(t.comissao / t.posts)} por post`].filter(Boolean).map((x) => (
                  <span key={String(x)}>{x}</span>
                ))}
              </p>
              {ligado && (
                <p className="num vd-vivo" aria-live="polite">
                  {`${n(p.ao_vivo.total, "clique", "cliques")} na última hora${p.ao_vivo.ultimo ? `, o último ${quando(p.ao_vivo.ultimo)}` : ""}`}
                </p>
              )}
              <PorDia serie={p.serie} />
            </section>

            <div className="vd-dupla">
              <section>
                <h2>Quem mais vende</h2>
                {p.canais.length > 0 && (
                  <ul className="vd-tres">
                    {CANAIS.map((k) => {
                      // O link na bio e seu, mas quem leva gente ate ele sao as redes
                      const meus = p.canais.filter((c) => c.tipo === k.id || (k.id === "redes" && c.tipo === "bio"));
                      const vendas = meus.reduce((s, c) => s + c.vendas, 0);
                      return (
                        <li key={k.id}>
                          <MarcaCanal canal={k.id} tamanho={34} apagada={!meus.length} />
                          <b>{k.nome}</b>
                          <strong className="num">{reais(meus.reduce((s, c) => s + c.comissao, 0))}</strong>
                          <small className="num">{n(vendas, "venda", "vendas")}</small>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {p.canais.length === 0 ? (
                  <div className="vazio">
                    <p>Ligue um grupo ou uma rede para separar as vendas de cada um.</p>
                    <div className="botoes">
                      <Link href="/cascata" className="fn-bot">
                        Abrir Grupos e canais
                      </Link>
                      <Link href="/redes/contas" className="fn-bot">
                        Abrir Redes
                      </Link>
                    </div>
                  </div>
                ) : (
                  <ol className="vd-canais">
                    {[...p.canais]
                      .sort((a, b) => b.comissao - a.comissao)
                      .map((c) => (
                        <li key={c.jid}>
                          <button type="button" onClick={() => setEditando(c.jid)} title="Identificar as vendas deste canal">
                            <SeloCanal c={c} tamanho={44} />
                            <span>
                              <b>{c.nome}{ehCanalDoZap(c.jid) && " (canal)"}</b>
                              <small className="num">
                                {[c.tipo === "bio" ? n(t.visitas_bio, "visita", "visitas") : n(c.posts, "post", "posts"), c.cliques > 0 && n(c.cliques, "clique", "cliques"), c.vendas > 0 && n(c.vendas, "venda", "vendas")].filter(Boolean).join(", ")}
                              </small>
                            </span>
                            <strong className="num">{reais(c.comissao)}</strong>
                            <i style={{ transform: `scaleX(${c.comissao / maior})` }} />
                          </button>
                        </li>
                      ))}
                  </ol>
                )}
              </section>
              <section>
                <h2>Últimas vendas</h2>
                {p.ultimas.length === 0 ? (
                  <div className="vazio">
                    <p>{p.lojas.shopee || p.lojas.awin ? "Nenhuma venda ainda. A loja leva algumas horas para mostrar um pedido." : "Ligue a Shopee ou a Awin para as vendas voltarem sozinhas."}</p>
                    {!p.lojas.shopee && !p.lojas.awin && (
                      <Link href="/marcas#shopee" className="fn-bot mt-5">
                        Abrir Afiliado
                      </Link>
                    )}
                  </div>
                ) : (
                  <ul className="vd-ultimas">
                    {p.ultimas.map((v) => (
                      <li key={v.id}>
                        <span>
                          <b>{v.produto}</b>
                          <small>{`${LOJA[v.loja] || v.loja}, ${v.canal || "sem canal"}, ${quando(v.comprado_em)}`}</small>
                        </span>
                        <strong className="num">+{reais(v.comissao)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {p.campeas.length > 0 && (
              <section>
                <h2>Mais clicadas</h2>
                <ol className="vd-campeas">
                  {p.campeas.map((o) => (
                    <li key={o.id}>
                      <Foto src={o.imagem_url} />
                      <strong className="num">{n(o.cliques, "clique", "cliques")}</strong>
                      <b>{o.titulo}</b>
                      <small className="num">{[o.preco > 0 && reais(o.preco), o.canal].filter(Boolean).join(", ")}</small>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <section>
              <h2>Melhor horário</h2>
              <MapaCalor key={dias} calor={p.calor} />
            </section>

            <div className="botoes">
              <button type="button" className="fn-bot" onClick={() => abrir("link")}>
                <Link2 className="h-4 w-4" /> {`Contar cliques: ${p.link_proprio.modo === "nenhum" ? "desligado" : ligado ? "ligado" : p.link_proprio.testado_em ? "o endereço não abriu" : "falta testar"}`}
              </button>
              <button type="button" className="fn-bot" onClick={() => abrir("lojas")}>
                De onde vêm as vendas
              </button>
            </div>
          </>
        )}
      </div>

      {p && canal && (
        <Folha titulo={canal.nome} fechar={() => setEditando("")}>
          <EditarCanal
            key={canal.jid}
            c={canal}
            dias={dias}
            aoFechar={() => setEditando("")}
            aoSalvar={(novo) => {
              setP(novo);
              setEditando("");
              setAviso({ ok: true, texto: `Salvo. Os próximos posts de ${canal.nome} já saem assim.` });
            }}
          />
        </Folha>
      )}
      {p && escolhido === "link" && (
        <Folha titulo="Contar cliques" fechar={() => abrir("")}>
          <LigarLinkProprio
            config={p.link_proprio}
            dias={dias}
            aoMudar={(novo) => {
              setP(novo as unknown as Painel);
              if (novo.teste) setAviso({ ok: novo.teste.ok, texto: novo.teste.detalhe });
            }}
          />
        </Folha>
      )}
      {p && escolhido === "lojas" && (
        <Folha titulo="De onde vêm as vendas" fechar={() => abrir("")}>
          <div className="linhas">
            {p.ultima_sync && <p className="dica">{`Última busca ${quando(p.ultima_sync)}`}</p>}
            <ul>
              {(
                [
                  ["Shopee", p.lojas.shopee ? "Volta sozinha, separada por canal" : "Ligue AppID e Secret em Afiliado", p.lojas.shopee],
                  ["Awin", p.lojas.awin ? "Volta sozinha, separada por canal" : "Ligue o token em Fontes", p.lojas.awin],
                  ["Amazon", "No relatório da Amazon, filtre pela tag do canal", null],
                  ["Mercado Livre", "Nas métricas do afiliado, filtre pela etiqueta do canal", null],
                ] as const
              ).map(([nome, texto, auto]) => (
                <li key={nome} className="is-junto">
                  <span>
                    <b>{nome}</b>
                    <small>{texto}</small>
                  </span>
                  <b className={auto ? "text-ok" : "text-tinta-2"}>{auto === null ? "Na loja" : auto ? "Ligada" : "Desligada"}</b>
                </li>
              ))}
            </ul>
          </div>
        </Folha>
      )}
    </>
  );
}
