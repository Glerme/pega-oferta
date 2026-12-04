"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { botao, botaoForte, reais } from "@/components/redes/comum";

type Nivel = "tudo" | "boas" | "bombas" | "personalizado";

interface Regras {
  nivel: Nivel;
  nota_min: number;
  nichos: string[];
  lojas: string[];
  desconto_min: number;
  preco_min: number;
  preco_max: number;
  limite_dia: number;
  horario_inicio: string;
  horario_fim: string;
  nao_repetir_dias: number;
}

interface Previa {
  analisadas: number;
  passariam: number;
  por_dia: number;
  motivos: Array<{ motivo: string; n: number }>;
  melhores: Array<{ id: string; titulo: string; loja: string; preco: number; imagem_url: string; nota: number; desconto: number }>;
  faixas: number[];
}

interface Estado {
  regras: Regras;
  nichos: Array<{ id: string; nome: string }>;
  lojas: string[];
  canais: number;
  previa: Previa;
}

const NIVEIS: Array<{ id: Nivel; nome: string; nota: number | null; texto: string }> = [
  { id: "tudo", nome: "Tudo", nota: 0, texto: "Igual aos grupos. Volume alto." },
  { id: "boas", nome: "Boas", nota: 60, texto: "Nota 60 ou mais. Bom equilíbrio." },
  { id: "bombas", nome: "Só as bombas", nota: 80, texto: "Nota 80 ou mais. Poucas e fortes." },
  { id: "personalizado", nome: "Do meu jeito", nota: null, texto: "Você escolhe a nota mínima." },
];

const NOME_LOJA: Record<string, string> = { amazon: "Amazon", mercadolivre: "Mercado Livre", shopee: "Shopee", aliexpress: "AliExpress" };

function Secao({ titulo, texto, children }: { titulo: string; texto?: string; children: React.ReactNode }) {
  return (
    <section className="p-5 sm:p-6">
      <h2 className="text-[15px] font-bold text-tinta">{titulo}</h2>
      {texto && <p className="mt-0.5 text-xs text-tinta-3">{texto}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Chips de escolha multipla. Nada marcado = todos. */
function Chips({ opcoes, valor, onChange, rotulo }: { opcoes: Array<{ id: string; nome: string }>; valor: string[]; onChange: (v: string[]) => void; rotulo: string }) {
  const todos = valor.length === 0;
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-2">
      <button
        type="button"
        aria-pressed={todos}
        onClick={() => onChange([])}
        className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
          todos ? "border-tinta bg-tinta text-superficie" : "border-linha-forte text-tinta-2 hover:bg-rebaixo"
        }`}
      >
        {todos && <Check className="h-3.5 w-3.5" />} Todos
      </button>
      {opcoes.map((o) => {
        const ligado = valor.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={ligado}
            onClick={() => onChange(ligado ? valor.filter((v) => v !== o.id) : [...valor, o.id])}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition active:scale-[0.97] ${
              ligado ? "border-[var(--sec-redes-fg)] bg-[var(--sec-redes-bg)] text-[var(--sec-redes-fg)]" : "border-linha-forte text-tinta-2 hover:bg-rebaixo"
            }`}
          >
            {ligado && <Check className="h-3.5 w-3.5" />}
            {o.nome}
          </button>
        );
      })}
    </div>
  );
}

function Numero({
  rotulo,
  valor,
  onChange,
  sufixo,
  prefixo,
  ajuda,
  max,
}: {
  rotulo: string;
  valor: number;
  onChange: (v: number) => void;
  sufixo?: string;
  prefixo?: string;
  ajuda?: string;
  max?: number;
}) {
  return (
    <label className="block">
      <span className="text-[13px] font-semibold text-tinta">{rotulo}</span>
      <span className="mt-1.5 flex h-10 items-center rounded-[12px] border border-linha-forte bg-superficie px-3 focus-within:border-fogo">
        {prefixo && <span className="mr-1.5 text-sm text-tinta-3">{prefixo}</span>}
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={max}
          value={valor || ""}
          placeholder="0"
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
          className="num w-full min-w-0 bg-transparent text-sm text-tinta outline-none"
        />
        {sufixo && <span className="ml-1.5 shrink-0 text-xs text-tinta-3">{sufixo}</span>}
      </span>
      {ajuda && <span className="mt-1 block text-[11px] text-tinta-3">{ajuda}</span>}
    </label>
  );
}

export default function RegrasDasRedesPage() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [regras, setRegras] = useState<Regras | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [calculando, setCalculando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const primeira = useRef(true);

  useEffect(() => {
    fetch("/api/redes/regras")
      .then((r) => r.json())
      .then((d: Estado) => {
        setEstado(d);
        setRegras(d.regras);
        setPrevia(d.previa);
      });
  }, []);

  // Previa ao vivo: refaz 400ms depois da ultima mudanca
  useEffect(() => {
    if (!regras) return;
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setCalculando(true);
      try {
        const r = await fetch("/api/redes/regras", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao: "simular", regras }),
          signal: ctrl.signal,
        });
        const d = await r.json();
        if (r.ok) setPrevia(d.previa);
      } catch {
        /* trocou de novo antes de responder */
      } finally {
        setCalculando(false);
      }
    }, 400);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [regras]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  if (!estado || !regras || !previa) {
    return (
      <div className="space-y-4" aria-busy>
        <div className="h-5 w-2/3 animate-pulse rounded-full bg-rebaixo" />
        <div className="h-96 animate-pulse rounded-[18px] bg-rebaixo" />
      </div>
    );
  }

  const mudou = JSON.stringify(regras) !== JSON.stringify(estado.regras);
  const mudar = <K extends keyof Regras>(campo: K, valor: Regras[K]) => setRegras({ ...regras, [campo]: valor });
  const notaMin = regras.nivel === "personalizado" ? regras.nota_min : NIVEIS.find((n) => n.id === regras.nivel)?.nota ?? 0;
  const maiorFaixa = Math.max(1, ...previa.faixas);
  const limiteEfetivo = regras.limite_dia > 0 ? Math.min(regras.limite_dia, previa.por_dia) : previa.por_dia;

  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch("/api/redes/regras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "salvar", regras }),
      });
      const d = await r.json();
      if (!r.ok) {
        setAviso({ ok: false, texto: d.erro || "Não deu para salvar." });
        return;
      }
      setEstado(d);
      setRegras(d.regras);
      setPrevia(d.previa);
      setAviso({
        ok: true,
        texto: d.aplicadas ? `Regras salvas e aplicadas em ${d.aplicadas} canal(is). As filas foram refeitas.` : "Regras salvas. Valem para os canais que você ligar.",
      });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-6 pb-24">
      <PageHeader
        subtitulo="O que vai para Instagram, X, Threads e as outras redes. Vale para todos os canais de Outras Redes; os grupos do WhatsApp continuam com as regras deles."
        acoes={
          <Link href="/redes" className={botao}>
            Canais das redes <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      {aviso && (
        <div role={aviso.ok ? "status" : "alert"} className={`rounded-[12px] px-4 py-3 text-sm font-medium ${aviso.ok ? "bg-ok-suave text-ok" : "bg-erro-suave text-erro"}`}>
          {aviso.texto}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* REGRAS */}
        <div className="caixa divide-y divide-linha">
          <Secao titulo="Nível de seleção" texto="Cada oferta ganha uma nota de 0 a 100: desconto (até 50), preço antigo confirmado, cupom, foto, loja e título.">
            <div role="radiogroup" aria-label="Nível de seleção" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {NIVEIS.map((n) => {
                const ativo = regras.nivel === n.id;
                return (
                  <button
                    key={n.id}
                    type="button"
                    role="radio"
                    aria-checked={ativo}
                    onClick={() => setRegras({ ...regras, nivel: n.id, nota_min: n.nota ?? regras.nota_min })}
                    className={`flex flex-col items-start rounded-[14px] p-3.5 text-left transition active:scale-[0.98] ${
                      ativo ? "bg-tinta text-superficie" : "bg-rebaixo text-tinta hover:bg-rebaixo/70"
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-bold">{n.nome}</span>
                      {n.nota !== null && <span className={`num text-xs ${ativo ? "opacity-70" : "text-tinta-3"}`}>{n.nota ? `${n.nota}+` : "0+"}</span>}
                    </span>
                    <span className={`mt-1 text-xs leading-snug ${ativo ? "opacity-75" : "text-tinta-3"}`}>{n.texto}</span>
                  </button>
                );
              })}
            </div>
            {regras.nivel === "personalizado" && (
              <label className="mt-4 block">
                <span className="flex justify-between text-[13px] font-semibold text-tinta">
                  Nota mínima <span className="num">{regras.nota_min}</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={regras.nota_min}
                  onChange={(e) => mudar("nota_min", Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--sec-redes-fg)]"
                />
              </label>
            )}
          </Secao>

          <Secao titulo="Nichos" texto="Nada marcado: todos os nichos.">
            <Chips rotulo="Nichos" opcoes={estado.nichos} valor={regras.nichos} onChange={(v) => mudar("nichos", v)} />
          </Secao>

          <Secao titulo="Lojas">
            <Chips rotulo="Lojas" opcoes={estado.lojas.map((l) => ({ id: l, nome: NOME_LOJA[l] || l }))} valor={regras.lojas} onChange={(v) => mudar("lojas", v)} />
          </Secao>

          <Secao titulo="Preço e desconto" texto="Deixe 0 para não limitar.">
            <div className="grid gap-4 sm:grid-cols-3">
              <Numero rotulo="Desconto mínimo" valor={regras.desconto_min} onChange={(v) => mudar("desconto_min", v)} sufixo="%" max={95} />
              <Numero rotulo="Preço mínimo" valor={regras.preco_min} onChange={(v) => mudar("preco_min", v)} prefixo="R$" />
              <Numero rotulo="Preço máximo" valor={regras.preco_max} onChange={(v) => mudar("preco_max", v)} prefixo="R$" />
            </div>
          </Secao>

          <Secao titulo="Ritmo de cada canal" texto="Rede social pune excesso. O pega escolhe as melhores notas da fila, não as mais novas.">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Numero rotulo="Posts por dia" valor={regras.limite_dia} onChange={(v) => mudar("limite_dia", v)} sufixo="por canal" ajuda="0 = sem limite" max={100} />
              <label className="block">
                <span className="text-[13px] font-semibold text-tinta">Começa às</span>
                <input type="time" value={regras.horario_inicio} onChange={(e) => mudar("horario_inicio", e.target.value)} className="campo mt-1.5 h-10 w-full text-sm" />
              </label>
              <label className="block">
                <span className="text-[13px] font-semibold text-tinta">Para às</span>
                <input type="time" value={regras.horario_fim} onChange={(e) => mudar("horario_fim", e.target.value)} className="campo mt-1.5 h-10 w-full text-sm" />
              </label>
              <Numero
                rotulo="Não repetir produto"
                valor={regras.nao_repetir_dias}
                onChange={(v) => mudar("nao_repetir_dias", v)}
                sufixo="dias"
                ajuda="No mesmo canal"
                max={60}
              />
            </div>
          </Secao>
        </div>

        {/* PREVIA AO VIVO */}
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start" aria-live="polite">
          <div className={`caixa p-5 transition-opacity ${calculando ? "opacity-60" : ""}`}>
            <h2 className="text-[15px] font-bold text-tinta">Com essas regras</h2>
            <p className="mt-0.5 text-xs text-tinta-3">{`Nas ${previa.analisadas} ofertas dos últimos 3 dias`}</p>
            <div className="mt-4 flex items-end gap-3">
              <span className="num text-[44px] font-bold leading-none tracking-tight text-tinta">{previa.passariam}</span>
              <span className="pb-1 text-sm text-tinta-2">{previa.passariam === 1 ? "passaria" : "passariam"}</span>
            </div>
            <p className="mt-2 text-sm text-tinta-2">
              {previa.por_dia === 0
                ? "Nenhuma por dia. Afrouxe alguma regra."
                : `Umas ${previa.por_dia} por dia. Cada canal posta até ${limiteEfetivo} por dia${regras.limite_dia > 0 && previa.por_dia > regras.limite_dia ? ", as de nota mais alta" : ""}.`}
            </p>

            {/* Notas das ofertas: o que fica de fora em cinza */}
            <div className="mt-5" aria-label="Quantas ofertas em cada faixa de nota">
              <div className="flex h-20 items-end gap-1">
                {previa.faixas.map((n, i) => (
                  <span
                    key={i}
                    title={`Nota ${i * 10}–${i === 9 ? 100 : i * 10 + 9}: ${n} oferta(s)`}
                    className="flex-1 rounded-t-[4px] transition-all"
                    style={{
                      height: `${Math.max(n ? 6 : 2, (n / maiorFaixa) * 100)}%`,
                      background: i * 10 + 9 >= notaMin ? "var(--sec-redes-fg)" : "var(--linha-forte)",
                      opacity: i * 10 + 9 >= notaMin ? 1 : 0.7,
                    }}
                  />
                ))}
              </div>
              <div className="num mt-1.5 flex justify-between text-[10px] text-tinta-3">
                <span>0</span>
                <span>nota</span>
                <span>100</span>
              </div>
            </div>

            {previa.motivos.length > 0 && (
              <div className="mt-5">
                <h3 className="text-xs font-semibold text-tinta-2">O que mais barra</h3>
                <ul className="mt-2 space-y-1.5 text-xs">
                  {previa.motivos.map((m) => (
                    <li key={m.motivo} className="flex justify-between gap-3">
                      <span className="truncate text-tinta-2">{m.motivo}</span>
                      <span className="num shrink-0 text-tinta-3">{m.n}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {previa.melhores.length > 0 && (
            <div className="caixa overflow-hidden">
              <h3 className="px-5 pt-4 text-xs font-semibold text-tinta-2">As primeiras que sairiam</h3>
              <ul className="mt-2 divide-y divide-linha">
                {previa.melhores.map((o) => (
                  <li key={o.id} className="flex items-center gap-3 px-5 py-2.5">
                    {o.imagem_url ? (
                      <img src={o.imagem_url} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-[8px] bg-white object-contain p-0.5 ring-1 ring-linha" />
                    ) : (
                      <span className="h-10 w-10 shrink-0 rounded-[8px] bg-rebaixo" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-tinta">{o.titulo}</span>
                      <span className="num text-[11px] text-tinta-3">
                        {reais(o.preco)}
                        {o.desconto ? ` · -${o.desconto}%` : ""}
                      </span>
                    </span>
                    <span className="num grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--sec-redes-bg)] text-xs font-bold text-[var(--sec-redes-fg)]">
                      {o.nota}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {estado.canais === 0 && (
            <p className="text-xs leading-relaxed text-tinta-3">
              Nenhum canal ligado ainda. As regras valem assim que você ligar um em <Link href="/redes" className="font-semibold text-tinta underline">Outras Redes</Link>.
            </p>
          )}
        </aside>
      </div>

      {/* SALVAR */}
      {mudou && (
        <div className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4 lg:pl-[var(--menu)]">
          <div className="flex items-center gap-3 rounded-full bg-tinta py-2 pl-5 pr-2 text-sm text-superficie shadow-[0_16px_40px_-12px_rgba(0,0,0,0.5)]">
            <span className="font-semibold">Regras mudadas</span>
            <button type="button" className="text-xs font-semibold opacity-70 hover:opacity-100" onClick={() => setRegras(estado.regras)}>
              Desfazer
            </button>
            <button type="button" className={`${botaoForte} rounded-full bg-superficie px-4 text-tinta hover:bg-superficie/90`} disabled={salvando} onClick={salvar}>
              {salvando ? "Aplicando..." : estado.canais ? `Salvar e aplicar em ${estado.canais} canal(is)` : "Salvar regras"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
