"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Link2, Pencil, RefreshCw } from "lucide-react";
import { CartaoLinkProprio, type LinkProprio } from "@/components/rastreamento/link-proprio";
import { PageHeader } from "@/components/ui/page-header";
import { SeloRede, Segmentos, Vazio, botao, botaoForte, quando, reais } from "@/components/redes/comum";

interface Rastreio {
  jid: string;
  amazon_tag: string;
  ml_word: string;
  ml_tool: string;
  subid: string;
  subid_automatico: boolean;
}

interface Canal {
  jid: string;
  nome: string;
  tipo: "whatsapp" | "rede" | "bio";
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
  canais: Canal[];
  serie: Array<{ dia: string; posts: number; comissao: number; vendas: number; cliques: number }>;
  calor: { posts: number[][]; vendas: number[][]; cliques: number[][] };
  ultimas: Array<{ id: string; loja: string; produto: string; comissao: number; valor: number; comprado_em: string; canal: string; status: string }>;
  lojas: { shopee: boolean; awin: boolean };
  ultima_sync: string;
  sync?: Record<"awin" | "shopee", { ok: boolean; vendas: number; erro?: string; pulado?: string }>;
  cliques_de_grupo: boolean;
  link_proprio: LinkProprio;
  teste?: { ok: boolean; detalhe: string } | null;
}

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const LOJA: Record<string, string> = { shopee: "Shopee", awin: "Awin", amazon: "Amazon", mercadolivre: "Mercado Livre" };

function SeloCanal({ c, tamanho = 32 }: { c: Pick<Canal, "tipo" | "rede">; tamanho?: number }) {
  if (c.tipo === "rede") return <SeloRede rede={c.rede} tamanho={tamanho} />;
  if (c.tipo === "bio")
    return (
      <span
        className="grid shrink-0 place-items-center rounded-full bg-[var(--sec-rastreio-fg)] text-white"
        style={{ width: tamanho, height: tamanho }}
        aria-label="Link na bio"
      >
        <Link2 className="h-[52%] w-[52%]" />
      </span>
    );
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-[#25d366] text-white" style={{ width: tamanho, height: tamanho }} aria-label="WhatsApp">
      <svg viewBox="0 0 24 24" className="h-[55%] w-[55%]" fill="currentColor" aria-hidden>
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.5 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .3-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.2-1.6-1.2-3s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.3.1.2.1.8-.1 1.4Z" />
      </svg>
    </span>
  );
}

/** Posts por dia (barras) e comissao (linha), com o dia apontado em destaque. */
function Grafico({ serie }: { serie: Painel["serie"] }) {
  const [foco, setFoco] = useState<number | null>(null);
  const W = 720;
  const H = 200;
  const topo = 16;
  const base = H - 24;
  const maxPosts = Math.max(1, ...serie.map((s) => s.posts));
  const maxCom = Math.max(1, ...serie.map((s) => s.comissao));
  const passo = W / serie.length;
  const temVenda = serie.some((s) => s.comissao > 0);
  const pontos = serie.map((s, i) => [i * passo + passo / 2, base - (s.comissao / maxCom) * (base - topo)] as const);
  const maxCli = Math.max(1, ...serie.map((s) => s.cliques));
  const temClique = serie.some((s) => s.cliques > 0);
  const pontosCli = serie.map((s, i) => [i * passo + passo / 2, base - (s.cliques / maxCli) * (base - topo)] as const);
  const atual = foco !== null ? serie[foco] : null;
  const rotuloDia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return (
    <div className="relative">
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-tinta-3">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-linha-forte" /> Posts
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded-full bg-[var(--sec-rastreio-fg)]" /> Comissão
        </span>
        {temClique && (
          <span className="flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed border-tinta-2" /> Cliques
          </span>
        )}
        <span className="num ml-auto text-tinta-2">
          {atual
            ? `${rotuloDia(atual.dia)} · ${atual.posts} post(s) · ${atual.cliques} clique(s) · ${atual.vendas} venda(s) · ${reais(atual.comissao)}`
            : "Passe o mouse num dia"}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[200px] w-full" preserveAspectRatio="none" onMouseLeave={() => setFoco(null)} role="img" aria-label="Posts e comissão por dia">
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1={0} x2={W} y1={base - f * (base - topo)} y2={base - f * (base - topo)} stroke="var(--linha)" strokeWidth={1} />
        ))}
        {serie.map((s, i) => {
          const h = (s.posts / maxPosts) * (base - topo) * 0.92;
          return (
            <g key={s.dia} onMouseEnter={() => setFoco(i)}>
              <rect x={i * passo} y={topo} width={passo} height={base - topo} fill="transparent" />
              <rect
                x={i * passo + passo * 0.18}
                y={base - h}
                width={passo * 0.64}
                height={Math.max(h, s.posts ? 2 : 0)}
                rx={Math.min(4, passo * 0.2)}
                fill={foco === i ? "var(--tinta-3)" : "var(--linha-forte)"}
              />
            </g>
          );
        })}
        {temClique && (
          <polyline
            points={pontosCli.map(([x, y]) => `${x},${y}`).join(" ")}
            fill="none"
            stroke="var(--tinta-2)"
            strokeWidth={1.75}
            strokeDasharray="5 4"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {temVenda && (
          <>
            <polyline
              points={pontos.map(([x, y]) => `${x},${y}`).join(" ")}
              fill="none"
              stroke="var(--sec-rastreio-fg)"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            {pontos.map(([x, y], i) =>
              serie[i].comissao > 0 || foco === i ? (
                <circle key={i} cx={x} cy={y} r={foco === i ? 5 : 3} fill="var(--superficie)" stroke="var(--sec-rastreio-fg)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              ) : null
            )}
          </>
        )}
        <line x1={0} x2={W} y1={base} y2={base} stroke="var(--linha-forte)" strokeWidth={1} />
      </svg>
      <div className="num mt-1 flex justify-between text-[10px] text-tinta-3">
        <span>{serie[0] && rotuloDia(serie[0].dia)}</span>
        <span>{serie.length > 2 && rotuloDia(serie[Math.floor(serie.length / 2)].dia)}</span>
        <span>{serie.length && rotuloDia(serie[serie.length - 1].dia)}</span>
      </div>
      {!temVenda && (
        <p className="pointer-events-none absolute inset-x-0 top-[45%] text-center text-xs text-tinta-3">A linha da comissão aparece quando as lojas devolverem as vendas.</p>
      )}
    </div>
  );
}

/** Mapa de calor: dia da semana x hora. Mostra o horario campeao. */
function MapaCalor({ calor }: { calor: Painel["calor"] }) {
  const [tipo, setTipo] = useState<"vendas" | "cliques" | "posts">(
    calor.vendas.flat().some(Boolean) ? "vendas" : calor.cliques.flat().some(Boolean) ? "cliques" : "posts"
  );
  const dados = calor[tipo];
  const max = Math.max(1, ...dados.flat());
  let melhor: [number, number, number] = [0, 0, 0];
  dados.forEach((linha, d) => linha.forEach((n, h) => n > melhor[2] && (melhor = [d, h, n])));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-tinta-2">
          {melhor[2] > 0 ? (
            <>
              {tipo === "vendas" ? "Mais vendas" : tipo === "cliques" ? "Mais cliques" : "Mais posts"}:{" "}
              <strong className="text-tinta">{`${DIAS[melhor[0]]} às ${String(melhor[1]).padStart(2, "0")}h`}</strong>
            </>
          ) : (
            "Ainda sem dados nesse período."
          )}
        </p>
        <Segmentos
          rotulo="O que o mapa mostra"
          valor={tipo}
          onChange={setTipo}
          opcoes={[
            { id: "vendas", nome: "Vendas" },
            { id: "cliques", nome: "Cliques" },
            { id: "posts", nome: "Posts" },
          ]}
        />
      </div>
      <div className="mt-4 overflow-x-auto">
        <div className="min-w-[460px] sm:min-w-0">
          {dados.map((linha, d) => (
            <div key={d} className="flex items-center gap-[3px] py-[1.5px]">
              <span className="w-9 shrink-0 text-[11px] text-tinta-3">{DIAS[d]}</span>
              {linha.map((n, h) => (
                <span
                  key={h}
                  title={`${DIAS[d]} ${String(h).padStart(2, "0")}h: ${n} ${tipo}`}
                  className={`h-5 min-w-0 flex-1 rounded-[4px] transition-transform hover:scale-125 ${d === melhor[0] && h === melhor[1] && n ? "ring-2 ring-tinta" : ""}`}
                  style={{
                    background: n ? "var(--sec-rastreio-fg)" : "var(--rebaixo)",
                    opacity: n ? 0.18 + 0.82 * (n / max) : 1,
                  }}
                />
              ))}
            </div>
          ))}
          <div className="num flex gap-[3px] pl-9 pt-1 text-[10px] text-tinta-3">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="flex-1 text-center">
                {h % 3 === 0 ? `${h}h` : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Cliques da ultima hora, em fatias de 5 minutos. */
function AoVivo({ dados }: { dados: Painel["ao_vivo"] }) {
  const max = Math.max(1, ...dados.fatias);
  return (
    <section aria-label="Cliques ao vivo" className="caixa flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3.5">
      <span className="flex items-center gap-2.5">
        <span className="relative flex h-2.5 w-2.5" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--sec-rastreio-fg)] opacity-60 motion-reduce:hidden" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--sec-rastreio-fg)]" />
        </span>
        <span className="text-xs font-bold uppercase tracking-wide text-[var(--sec-rastreio-fg)]">Ao vivo</span>
      </span>
      <p className="text-sm text-tinta-2" aria-live="polite">
        <strong className="num text-lg text-tinta">{dados.total}</strong> {dados.total === 1 ? "clique" : "cliques"} na última hora
      </p>
      <span className="flex h-7 items-end gap-[3px]" aria-hidden>
        {dados.fatias.map((n, i) => (
          <span
            key={i}
            className="w-2 rounded-[2px] bg-[var(--sec-rastreio-fg)] transition-all duration-500"
            style={{ height: `${n ? 20 + (n / max) * 80 : 8}%`, opacity: n ? 1 : 0.25 }}
          />
        ))}
      </span>
      <span className="ml-auto text-xs text-tinta-3">{dados.ultimo ? `Último clique ${quando(dados.ultimo)}` : "Nenhum clique ainda"}</span>
    </section>
  );
}

function EditarCanal({ c, dias, aoSalvar, aoFechar }: { c: Canal; dias: number; aoSalvar: (p: Painel, texto: string) => void; aoFechar: () => void }) {
  const [amazon, setAmazon] = useState(c.rastreio.amazon_tag);
  const [ml, setMl] = useState("");
  const [subid, setSubid] = useState(c.rastreio.subid);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  return (
    <form
      className="grid gap-4 bg-rebaixo/60 px-5 py-4 lg:grid-cols-3"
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
        aoSalvar(d, `${c.nome}: identificação salva. Os próximos posts já saem com ela.`);
      }}
    >
      <label className="block">
        <span className="text-[13px] font-semibold text-tinta">Tag da Amazon do canal</span>
        <input value={amazon} onChange={(e) => setAmazon(e.target.value)} placeholder="seunome-ig-20" className="campo mt-1.5 h-10 w-full font-mono text-xs" />
        <span className="mt-1 block text-[11px] text-tinta-3">Crie em Amazon Associados, em Gerenciar IDs de rastreamento. Vazio usa a tag da conta.</span>
      </label>
      <label className="block">
        <span className="text-[13px] font-semibold text-tinta">Etiqueta do Mercado Livre</span>
        <input
          value={ml}
          onChange={(e) => setMl(e.target.value)}
          placeholder={c.rastreio.ml_tool ? `Atual: ${c.rastreio.ml_word} · ${c.rastreio.ml_tool}` : "Cole um link gerado com a etiqueta"}
          className="campo mt-1.5 h-10 w-full font-mono text-xs"
        />
        <span className="mt-1 block text-[11px] text-tinta-3">No Gerador de Links do ML, escolha a etiqueta do canal, gere o link de qualquer produto e cole aqui.</span>
      </label>
      <label className="block">
        <span className="text-[13px] font-semibold text-tinta">Sub-ID (Shopee e Awin)</span>
        <input value={subid} onChange={(e) => setSubid(e.target.value)} className="campo mt-1.5 h-10 w-full font-mono text-xs" maxLength={40} />
        <span className="mt-1 block text-[11px] text-tinta-3">Só letras e números. É por ele que a venda volta para este canal.</span>
      </label>
      <div className="flex flex-wrap items-center justify-end gap-2 lg:col-span-3">
        {erro && (
          <span role="alert" className="mr-auto text-xs font-medium text-erro">
            {erro}
          </span>
        )}
        <button type="button" className={botao} onClick={aoFechar}>
          Cancelar
        </button>
        <button type="submit" className={botaoForte} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </form>
  );
}

export default function RastreamentoPage() {
  const [dias, setDias] = useState<7 | 30 | 90>(30);
  const [p, setP] = useState<Painel | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [editando, setEditando] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  const carregar = useCallback(async (d: number) => {
    const r = await fetch(`/api/rastreamento?dias=${d}`);
    if (r.ok) setP(await r.json());
  }, []);

  useEffect(() => {
    carregar(dias);
  }, [dias, carregar]);

  // Com o link proprio ligado o painel acompanha os cliques ao vivo (a cada 15 s, so com a aba visivel)
  const aoVivoLigado = Boolean(p?.link_proprio.ativo || p?.cliques_de_grupo || p?.totais.cliques);
  useEffect(() => {
    if (!aoVivoLigado) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") carregar(dias);
    }, 15_000);
    return () => clearInterval(id);
  }, [aoVivoLigado, dias, carregar]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.ok ? 5000 : 10000);
    return () => clearTimeout(t);
  }, [aviso]);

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
          return s.ok ? `${LOJA[l]}: ${s.vendas} venda(s)` : `${LOJA[l]}: ${s.erro}`;
        })
        .filter(Boolean);
      const falhou = (["shopee", "awin"] as const).some((l) => d.sync?.[l] && !d.sync[l].ok && !d.sync[l].pulado);
      setAviso({ ok: !falhou, texto: partes.length ? partes.join(" · ") : "Nenhuma loja com API ligada. Configure a Shopee ou a Awin em Contas de Afiliado." });
    } finally {
      setBuscando(false);
    }
  }

  const ranking = useMemo(() => (p ? p.canais.filter((c) => c.posts || c.vendas) : []), [p]);
  const maxComissao = Math.max(1, ...(ranking.map((c) => c.comissao) || [1]));

  if (!p) {
    return (
      <div className="space-y-4" aria-busy>
        <div className="h-5 w-2/3 animate-pulse rounded-full bg-rebaixo" />
        <div className="h-24 animate-pulse rounded-[18px] bg-rebaixo" />
        <div className="h-72 animate-pulse rounded-[18px] bg-rebaixo" />
      </div>
    );
  }

  const t = p.totais;

  return (
    <div className="space-y-6">
      <PageHeader
        subtitulo="De onde vem a sua comissão. Cada grupo e cada rede sai com a própria identificação na loja, as vendas voltam ligadas ao canal e, com o link próprio, cada clique é contado na hora."
        acoes={
          <>
            <Segmentos
              rotulo="Período"
              valor={String(dias) as "7" | "30" | "90"}
              onChange={(v) => setDias(Number(v) as 7 | 30 | 90)}
              opcoes={[
                { id: "7", nome: "7 dias" },
                { id: "30", nome: "30 dias" },
                { id: "90", nome: "90 dias" },
              ]}
            />
            <button type="button" className={botaoForte} onClick={buscarVendas} disabled={buscando}>
              <RefreshCw className={`h-3.5 w-3.5 ${buscando ? "animate-spin" : ""}`} /> {buscando ? "Buscando..." : "Buscar vendas"}
            </button>
          </>
        }
      />

      {aviso && (
        <div role={aviso.ok ? "status" : "alert"} className={`rounded-[12px] px-4 py-3 text-sm font-medium ${aviso.ok ? "bg-ok-suave text-ok" : "bg-erro-suave text-erro"}`}>
          {aviso.texto}
        </div>
      )}

      {aoVivoLigado && <AoVivo dados={p.ao_vivo} />}

      {/* NUMEROS */}
      <section aria-label="Resumo" className="caixa grid grid-cols-2 overflow-hidden sm:grid-cols-5">
        <div className="col-span-2 bg-[var(--sec-rastreio-bg)] px-5 py-4 sm:col-span-1">
          <dt className="text-xs font-semibold text-[var(--sec-rastreio-fg)]">Comissão</dt>
          <dd className="num mt-1 text-[30px] font-bold leading-none tracking-tight text-tinta">{reais(t.comissao)}</dd>
          <dd className="mt-1.5 text-xs text-tinta-3">{`${reais(t.valor)} vendidos`}</dd>
        </div>
        {(
          [
            ["Vendas", String(t.vendas), t.sem_canal ? `${t.sem_canal} sem canal` : "todas com canal"],
            [
              "Cliques",
              aoVivoLigado ? t.cliques.toLocaleString("pt-BR") : "—",
              aoVivoLigado
                ? `${t.unicos.toLocaleString("pt-BR")} únicos · ${t.cliques ? Math.round((t.celular / t.cliques) * 100) : 0}% celular`
                : "ligue o link próprio",
            ],
            ["Posts", String(t.posts), `em ${p.canais.filter((c) => c.posts).length} canal(is)`],
            [
              t.cliques ? "Cliques por post" : "Comissão por post",
              t.cliques ? (t.posts ? (t.cliques / t.posts).toFixed(1).replace(".", ",") : "—") : t.posts ? reais(t.comissao / t.posts) : "—",
              t.cliques ? `${t.cliques && t.vendas ? ((t.vendas / t.cliques) * 100).toFixed(1).replace(".", ",") : "0"}% viram venda` : "média do período",
            ],
          ] as const
        ).map(([rotulo, valor, nota]) => (
          <div key={rotulo} className="px-5 py-4">
            <dt className="text-xs font-semibold text-tinta-3">{rotulo}</dt>
            <dd className="num mt-1 text-[28px] font-bold leading-none tracking-tight text-tinta">{valor}</dd>
            <dd className="mt-1.5 text-xs text-tinta-3">{nota}</dd>
          </div>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="caixa p-5">
          <h2 className="text-[15px] font-bold text-tinta">Posts e comissão por dia</h2>
          <div className="mt-3">
            <Grafico serie={p.serie} />
          </div>
        </section>
        <section className="caixa p-5">
          <h2 className="text-[15px] font-bold text-tinta">Melhor horário</h2>
          <div className="mt-3">
            <MapaCalor calor={p.calor} />
          </div>
        </section>
      </div>

      {/* CANAIS */}
      <section className="caixa overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-2 px-5 pb-3 pt-4">
          <div>
            <h2 className="text-[15px] font-bold text-tinta">Canais</h2>
            <p className="text-xs text-tinta-3">Com o que o link de cada canal sai: verde é a tag própria do canal, cinza é a da conta. Toque no lápis para dar ao canal a tag da Amazon ou a etiqueta do ML.</p>
          </div>
        </div>
        {p.canais.length === 0 ? (
          <Vazio
            titulo="Nenhum canal ainda"
            texto="Ligue grupos em Meus Grupos ou redes em Outras Redes. Cada um ganha um sub-ID sozinho."
            acao={
              <Link href="/redes" className={botao}>
                Abrir Outras Redes
              </Link>
            }
          />
        ) : (
          <>
          <div
            aria-hidden
            className="hidden gap-x-4 border-t border-linha bg-rebaixo/50 px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-tinta-3 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_80px_70px_minmax(140px,1fr)_40px]"
          >
            <span>Canal</span>
            <span>O link sai com</span>
            <span className="text-right">Cliques</span>
            <span className="text-right">Vendas</span>
            <span className="text-right">Comissão</span>
            <span />
          </div>
          <ul className="divide-y divide-linha border-t border-linha">
            {p.canais.map((c) => {
              const aberto = editando === c.jid;
              return (
                <li key={c.jid}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_80px_70px_minmax(140px,1fr)_40px]">
                    <span className="flex min-w-0 items-center gap-3">
                      <SeloCanal c={c} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-tinta">{c.nome}</span>
                        <span className="num block truncate text-xs text-tinta-3">{c.tipo === "bio"
                            ? `${p.totais.visitas_bio.toLocaleString("pt-BR")} visita(s) na página`
                            : `${c.posts} post(s) · ${c.por_post ? `${reais(c.por_post)}/post` : "sem venda ainda"}`}</span>
                      </span>
                    </span>
                    {/* Com o que o link sai */}
                    <span className="col-span-2 row-start-2 flex flex-wrap gap-1.5 lg:col-span-1 lg:row-start-auto">
                      <span className="num rounded-[7px] bg-rebaixo px-2 py-1 font-mono text-[11px] text-tinta-2" title="Sub-ID (Shopee e Awin)">
                        {c.rastreio.subid}
                      </span>
                      <span
                        className={`rounded-[7px] px-2 py-1 text-[11px] font-semibold ${c.rastreio.amazon_tag ? "bg-ok-suave text-ok" : "bg-rebaixo text-tinta-3"}`}
                        title={c.rastreio.amazon_tag || "Usa a tag da conta"}
                      >
                        <span className="inline-flex items-center gap-1">
                          {c.rastreio.amazon_tag && <Check className="h-3 w-3" />} Amazon
                        </span>
                      </span>
                      <span
                        className={`rounded-[7px] px-2 py-1 text-[11px] font-semibold ${c.rastreio.ml_tool ? "bg-ok-suave text-ok" : "bg-rebaixo text-tinta-3"}`}
                        title={c.rastreio.ml_tool ? `${c.rastreio.ml_word} · ${c.rastreio.ml_tool}` : "Usa a etiqueta da conta"}
                      >
                        <span className="inline-flex items-center gap-1">
                          {c.rastreio.ml_tool && <Check className="h-3 w-3" />} ML
                        </span>
                      </span>
                    </span>
                    <span className="num hidden text-right text-sm text-tinta lg:block" title={`${c.unicos} únicos`}>
                      {c.cliques ? c.cliques.toLocaleString("pt-BR") : <span className="text-tinta-3">—</span>}
                    </span>
                    <span className="num hidden text-right text-sm text-tinta lg:block">{c.vendas}</span>
                    <span className="hidden items-center gap-2 lg:flex">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-rebaixo">
                        <span className="block h-full rounded-full bg-[var(--sec-rastreio-fg)] transition-all" style={{ width: `${(c.comissao / maxComissao) * 100}%` }} />
                      </span>
                      <span className="num w-20 text-right text-sm font-semibold text-tinta">{reais(c.comissao)}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Editar identificação de ${c.nome}`}
                      aria-expanded={aberto}
                      onClick={() => setEditando(aberto ? "" : c.jid)}
                      className="col-start-2 row-start-1 grid h-9 w-9 place-items-center justify-self-end rounded-[10px] text-tinta-3 transition hover:bg-rebaixo hover:text-tinta lg:col-start-auto lg:row-start-auto"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                  {aberto && (
                    <EditarCanal
                      c={c}
                      dias={dias}
                      aoFechar={() => setEditando("")}
                      aoSalvar={(novo, texto) => {
                        setP(novo);
                        setEditando("");
                        setAviso({ ok: true, texto });
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          </>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="caixa overflow-hidden">
          <h2 className="px-5 pt-4 text-[15px] font-bold text-tinta">Campeãs de clique</h2>
          {p.campeas.length === 0 ? (
            <Vazio
              titulo={aoVivoLigado ? "Nenhum clique ainda" : "Os cliques aparecem com o link próprio"}
              texto={
                p.link_proprio.ativo
                  ? "Os próximos posts já saem com o link curto. Cada clique aparece aqui em segundos."
                  : "Ligue o link próprio ao lado para saber quais ofertas o seu público clica de verdade."
              }
            />
          ) : (
            <ol className="mt-2 divide-y divide-linha">
              {p.campeas.map((o, i) => (
                <li key={o.id} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="num w-5 shrink-0 text-center text-xs font-bold text-tinta-3">{i + 1}</span>
                  <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-white ring-1 ring-linha">
                    {o.imagem_url ? <img src={o.imagem_url} alt="" className="h-full w-full object-contain p-1" loading="lazy" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-tinta">{o.titulo}</span>
                    <span className="block truncate text-xs text-tinta-3">
                      {[LOJA[o.loja] || o.loja, o.preco ? reais(o.preco) : "", o.canal ? `mais em ${o.canal}` : ""].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="num block text-sm font-bold text-tinta">{o.cliques.toLocaleString("pt-BR")}</span>
                    <span className="num block text-[11px] text-tinta-3">{`${o.unicos} únicos`}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <CartaoLinkProprio
          config={p.link_proprio}
          dias={dias}
          aoMudar={(novo) => {
            setP(novo as unknown as Painel);
            if (novo.teste) setAviso({ ok: novo.teste.ok, texto: novo.teste.detalhe });
          }}
        />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="caixa overflow-hidden">
          <h2 className="px-5 pt-4 text-[15px] font-bold text-tinta">Últimas vendas</h2>
          {p.ultimas.length === 0 ? (
            <Vazio
              titulo="Nenhuma venda devolvida ainda"
              texto={
                p.lojas.shopee || p.lojas.awin
                  ? "Toque em Buscar vendas. A loja leva algumas horas para mostrar um pedido."
                  : "Ligue a API da Shopee ou o token da Awin em Contas de Afiliado para as vendas voltarem sozinhas."
              }
            />
          ) : (
            <ul className="mt-2 divide-y divide-linha">
              {p.ultimas.map((v) => (
                <li key={v.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-tinta">{v.produto}</span>
                    <span className="block truncate text-xs text-tinta-3">{`${LOJA[v.loja] || v.loja} · ${v.canal || "sem canal"} · ${quando(v.comprado_em)}`}</span>
                  </span>
                  <span className="num shrink-0 text-sm font-semibold text-[var(--sec-rastreio-fg)]">{`+${reais(v.comissao)}`}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="caixa p-5">
          <h2 className="text-[15px] font-bold text-tinta">Como cada loja devolve a venda</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {(
              [
                ["Shopee", p.lojas.shopee, p.lojas.shopee ? "Automático pela API, com o sub-ID do canal." : "Ligue AppID e Secret em Contas de Afiliado."],
                ["Awin", p.lojas.awin, p.lojas.awin ? "Automático pela API, pelo clickref do canal." : "Precisa do token e do ID de publisher da Awin."],
                ["Amazon", null, "No relatório da Amazon, filtre por ID de rastreamento: cada canal com tag própria aparece separado."],
                ["Mercado Livre", null, "Em Métricas do afiliado, filtre pela etiqueta do canal."],
              ] as const
            ).map(([nome, auto, texto]) => (
              <li key={nome} className="flex gap-3">
                <span
                  className={`mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ${auto === true ? "bg-ok" : auto === false ? "bg-linha-forte" : "bg-alerta"}`}
                  aria-hidden
                />
                <span>
                  <strong className="text-tinta">{nome}</strong>
                  <span className="block text-xs text-tinta-3">{texto}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-tinta-3">{p.ultima_sync ? `Última busca de vendas ${quando(p.ultima_sync)}.` : "Ainda não buscou vendas."}</p>
        </section>
      </div>
    </div>
  );
}
