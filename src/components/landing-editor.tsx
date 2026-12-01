"use client";

import { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone, Columns2, Trash2, Save } from "lucide-react";
import type { LandingPage } from "@/lib/landing";

export type Campanha = { campanha_slug: string; campanha_nome: string };

/** fetch JSON que lança Error com a mensagem `erro` da API. */
export async function api<T>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method, signal,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { erro?: string }).erro || `Erro ${res.status}`);
  return data as T;
}

const VARIAVEIS: [string, string][] = [
  ["{{nome}}", "Nome da vitrine"], ["{{subtitulo}}", "Subtítulo"],
  ["{{logo}}", "Logo (URL de dados)"], ["{{arroba}}", "@ da marca"],
  ["{{whatsapp_link}}", "Link do WhatsApp"], ["{{telegram_link}}", "Link do Telegram"],
  ["{{vitrine_link}}", "Link da vitrine"], ["{{ano}}", "Ano atual"],
  ["{{#whatsapp}}{{/whatsapp}}", "Bloco só com WhatsApp ligado"],
  ["{{#telegram}}{{/telegram}}", "Bloco só com Telegram ligado"],
];

/** Mostra o HTML numa largura de design fixa, reduzida (scale) para caber no espaço disponível. */
function Moldura({ html, largura, altura, rotulo }: { html: string; largura: number; altura: number; rotulo: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setEscala(Math.min(1, el.clientWidth / largura)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [largura]);
  return (
    <div className="min-w-0" style={{ maxWidth: largura, flex: largura > 800 ? 2.2 : 1 }}>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-tinta-3">{rotulo}</p>
      <div ref={box} className="overflow-hidden rounded-[12px] border border-linha bg-white" style={{ height: altura * escala }}>
        {/* sem allow-same-origin: o HTML importado não acessa cookies/API do painel */}
        <iframe title={rotulo} srcDoc={html} sandbox="allow-scripts"
          style={{ width: largura, height: altura, border: 0, transform: `scale(${escala})`, transformOrigin: "0 0" }} />
      </div>
    </div>
  );
}

type Props = {
  landing: LandingPage;
  campanhas: Campanha[];
  onSaved: (l: LandingPage) => void;
  onDeleted: (id: string) => void;
};

export function LandingEditor({ landing, campanhas, onSaved, onDeleted }: Props) {
  const [f, setF] = useState(() => ({
    nome: landing.nome, html: landing.html,
    whatsapp_ativo: !!landing.whatsapp_ativo, whatsapp_modo: landing.whatsapp_modo,
    whatsapp_link: landing.whatsapp_link, cascata_slug: landing.cascata_slug,
    telegram_ativo: !!landing.telegram_ativo, telegram_link: landing.telegram_link,
  }));
  const set = (p: Partial<typeof f>) => setF((s) => ({ ...s, ...p }));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [previa, setPrevia] = useState("");
  const [modo, setModo] = useState<"desktop" | "celular" | "ambos">("desktop");
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (window.innerWidth >= 1280) setModo("ambos"); }, []);
  useEffect(() => { setF((s) => (s.nome === landing.nome ? s : { ...s, nome: landing.nome })); }, [landing.nome]);

  // Prévia ao vivo: debounce de 400ms, cancela requisição anterior.
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api<{ html: string }>("/api/landing/preview", "POST",
        { html: f.html, whatsapp_ativo: f.whatsapp_ativo, telegram_ativo: f.telegram_ativo }, ctrl.signal)
        .then((d) => setPrevia(d.html))
        .catch((e) => { if (e.name !== "AbortError") setErro(e.message); });
    }, 400);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [f.html, f.whatsapp_ativo, f.telegram_ativo]);

  const sujo = (Object.keys(f) as (keyof typeof f)[]).some((k) =>
    typeof f[k] === "boolean" ? f[k] !== !!landing[k as keyof LandingPage] : f[k] !== landing[k as keyof LandingPage]);

  function inserir(texto: string) {
    const ta = area.current;
    const ini = ta?.selectionStart ?? f.html.length, fim = ta?.selectionEnd ?? f.html.length;
    set({ html: f.html.slice(0, ini) + texto + f.html.slice(fim) });
    // blocos {{#x}}{{/x}}: cursor entre as duas tags
    const cursor = ini + (texto.includes("{{/") ? texto.indexOf("{{/") : texto.length);
    requestAnimationFrame(() => { ta?.focus(); ta?.setSelectionRange(cursor, cursor); });
  }

  async function salvar() {
    setSalvando(true); setErro("");
    try {
      const d = await api<{ landing: LandingPage }>(`/api/landing/${landing.id}`, "PATCH", f);
      onSaved(d.landing);
    } catch (e) { setErro((e as Error).message); }
    setSalvando(false);
  }

  async function apagar() {
    if (!confirm(`Apagar a landing "${landing.nome}"? Não dá para desfazer.`)) return;
    try { await api(`/api/landing/${landing.id}`, "DELETE"); onDeleted(landing.id); }
    catch (e) { setErro((e as Error).message); }
  }

  const toggle = (on: boolean, fn: (v: boolean) => void, rotulo: string) => (
    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-tinta">
      <input type="checkbox" checked={on} onChange={(e) => fn(e.target.checked)} className="h-4 w-4 accent-[var(--fogo)]" />
      {rotulo}
    </label>
  );
  const modoBtn = (id: typeof modo, Icon: typeof Monitor, rotulo: string, cls = "") => (
    <button type="button" onClick={() => setModo(id)} aria-pressed={modo === id}
      className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1 text-xs font-semibold transition ${cls} ${modo === id ? "bg-superficie text-tinta shadow-[var(--sombra)]" : "text-tinta-3 hover:text-tinta"}`}>
      <Icon className="h-3.5 w-3.5" />{rotulo}
    </button>
  );

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="space-y-6">
        {erro && <div role="alert" className="rounded-[12px] border border-erro/30 bg-erro-suave px-4 py-3 text-sm font-medium text-erro">{erro}</div>}

        <section className="caixa overflow-hidden">
          <div className="border-b border-linha px-5 py-4">
            <h2 className="font-display text-base font-bold text-tinta">Variáveis</h2>
            <p className="mt-1 text-xs text-tinta-3">Clique para inserir no cursor. Qualquer {"{{nome}}"} desconhecido fica como está, sem quebrar a página.</p>
          </div>
          <div className="flex flex-wrap gap-2 p-5">
            {VARIAVEIS.map(([v, desc]) => (
              <button key={v} type="button" title={desc} onClick={() => inserir(v)}
                className="rounded-[8px] border border-linha-forte bg-fundo px-2.5 py-1 font-mono text-xs text-tinta transition hover:border-fogo hover:text-fogo">
                {v}
              </button>
            ))}
          </div>
        </section>

        <section className="caixa space-y-4 p-5">
          <h2 className="font-display text-base font-bold text-tinta">Canais</h2>
          <div className="space-y-2">
            {toggle(f.whatsapp_ativo, (v) => set({ whatsapp_ativo: v }), "WhatsApp")}
            {f.whatsapp_ativo && (
              <div className="space-y-2 pl-6">
                <select className="campo" value={f.whatsapp_modo} onChange={(e) => set({ whatsapp_modo: e.target.value as "manual" | "cascata" })}>
                  <option value="manual">Link manual</option>
                  <option value="cascata">Campanha da Cascata</option>
                </select>
                {f.whatsapp_modo === "manual" ? (
                  <input className="campo" placeholder="https://chat.whatsapp.com/..." value={f.whatsapp_link} onChange={(e) => set({ whatsapp_link: e.target.value })} />
                ) : (
                  <select className="campo" value={f.cascata_slug} onChange={(e) => set({ cascata_slug: e.target.value })}>
                    <option value="">{campanhas.length ? "Escolha a campanha…" : "Nenhuma campanha na Cascata"}</option>
                    {campanhas.map((c) => <option key={c.campanha_slug} value={c.campanha_slug}>{c.campanha_nome}</option>)}
                  </select>
                )}
              </div>
            )}
          </div>
          <div className="space-y-2">
            {toggle(f.telegram_ativo, (v) => set({ telegram_ativo: v }), "Telegram")}
            {f.telegram_ativo && (
              <div className="pl-6">
                <input className="campo" placeholder="https://t.me/..." value={f.telegram_link} onChange={(e) => set({ telegram_link: e.target.value })} />
              </div>
            )}
          </div>
          <p className="text-xs text-tinta-3">Canal desligado some da página (blocos {"{{#whatsapp}}"} / {"{{#telegram}}"}). Os cliques são contados em /lp.</p>
        </section>

        <section className="caixa overflow-hidden">
          <div className="border-b border-linha px-5 py-4"><h2 className="font-display text-base font-bold text-tinta">HTML</h2></div>
          <div className="space-y-4 p-5">
            <label className="block text-sm text-tinta-2">Nome
              <input className="campo mt-1.5" value={f.nome} onChange={(e) => set({ nome: e.target.value })} />
            </label>
            <textarea ref={area} spellCheck={false} value={f.html} onChange={(e) => set({ html: e.target.value })}
              aria-label="Código HTML"
              className="campo h-[360px] resize-y font-mono text-xs leading-relaxed" />
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={salvar} disabled={salvando || !sujo || !f.nome.trim()}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte disabled:opacity-50">
                <Save className="h-4 w-4" />{salvando ? "Salvando…" : "Salvar"}
              </button>
              {sujo && <span className="text-xs font-medium text-alerta">Alterações não salvas</span>}
            </div>
            <div className="border-t border-linha pt-4">
              <button type="button" onClick={apagar}
                className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-erro/40 px-3 text-sm font-semibold text-erro transition hover:bg-erro-suave">
                <Trash2 className="h-4 w-4" />Apagar
              </button>
            </div>
          </div>
        </section>
      </div>

      <section className="caixa p-5 xl:sticky xl:top-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-tinta-3">Prévia com os dados da sua conta (atualiza ao digitar)</p>
          <div className="flex rounded-[9px] border border-linha bg-fundo p-0.5">
            {modoBtn("desktop", Monitor, "Desktop")}
            {modoBtn("celular", Smartphone, "Celular")}
            {modoBtn("ambos", Columns2, "Lado a lado", "max-xl:hidden")}
          </div>
        </div>
        <div className="flex items-start gap-4">
          {modo !== "celular" && <Moldura html={previa} largura={1280} altura={800} rotulo="Desktop" />}
          {modo !== "desktop" && <Moldura html={previa} largura={390} altura={800} rotulo="Celular" />}
        </div>
      </section>
    </div>
  );
}
