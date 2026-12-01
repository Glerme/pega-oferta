"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, FileUp, Pencil, Power, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { LandingEditor, api, type Campanha } from "@/components/landing-editor";
import { TEMPLATES_LANDING } from "@/lib/landing-templates";
import type { LandingPage } from "@/lib/landing";

const btn = "inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-linha-forte bg-superficie px-2.5 text-xs font-semibold text-tinta transition hover:bg-rebaixo disabled:opacity-50";

export default function LandingPagePainel() {
  const [landings, setLandings] = useState<LandingPage[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [renomeando, setRenomeando] = useState<{ id: string; nome: string } | null>(null);
  const [colando, setColando] = useState<{ nome: string; html: string } | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    try {
      const d = await api<{ landings: LandingPage[]; campanhas: Campanha[] }>("/api/landing");
      setLandings(d.landings); setCampanhas(d.campanhas);
    } catch (e) { setErro((e as Error).message); }
    setCarregado(true);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  // Ação com erro visível; recarrega a lista no sucesso.
  async function rodar(fn: () => Promise<unknown>) {
    setErro("");
    try { await fn(); await carregar(); return true; } catch (e) { setErro((e as Error).message); return false; }
  }

  const criar = (nome: string, html: string) => rodar(async () => {
    // canais já ligados se o HTML usa as variáveis/blocos deles
    const d = await api<{ landing: LandingPage }>("/api/landing", "POST", {
      nome, html, whatsapp_ativo: /whatsapp/.test(html), telegram_ativo: /telegram/.test(html),
    });
    setSelId(d.landing.id);
  });

  async function importarArquivo(f?: File) {
    if (!f) return;
    await criar(f.name.replace(/\.html?$/i, ""), await f.text());
    if (arquivo.current) arquivo.current.value = "";
  }

  const sel = landings.find((l) => l.id === selId);
  const salvou = (l: LandingPage) => setLandings((ls) => ls.map((x) => (x.id === l.id ? { ...x, ...l, ativa: x.ativa } : x)));

  return (
    <div className="space-y-6">
      <PageHeader sobrelinha="CAPTAÇÃO" titulo="Landing Page."
        subtitulo="Páginas para levar visitantes ao seu grupo. Só uma fica ativa, publicada em /lp."
        acoes={landings.some((l) => l.ativa) && (
          <a href="/lp" target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-linha-forte bg-superficie px-4 text-sm font-semibold text-tinta transition hover:bg-rebaixo">
            <ExternalLink className="h-4 w-4" />Abrir /lp
          </a>
        )} />

      {erro && <div role="alert" className="rounded-[12px] border border-erro/30 bg-erro-suave px-4 py-3 text-sm font-medium text-erro">{erro}</div>}

      <section className="caixa overflow-hidden">
        <div className="border-b border-linha px-5 py-4"><h2 className="font-display text-base font-bold text-tinta">Suas landings</h2></div>
        {!carregado && <p className="p-5 text-sm text-tinta-3" role="status">Carregando…</p>}
        {carregado && landings.length === 0 && <p className="p-5 text-sm text-tinta-3">Nenhuma landing ainda. Crie uma abaixo.</p>}
        <ul className="divide-y divide-linha">
          {landings.map((l) => (
            <li key={l.id} className={`flex flex-wrap items-center gap-3 px-5 py-3 ${l.id === selId ? "bg-rebaixo/50" : ""}`}>
              <div className="min-w-0 basis-56 flex-1">
                {renomeando?.id === l.id ? (
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = renomeando.nome.trim(); setRenomeando(null); if (n) rodar(() => api(`/api/landing/${l.id}`, "PATCH", { nome: n })); }}>
                    <input autoFocus className="campo !min-h-8 !py-1" value={renomeando.nome} onChange={(e) => setRenomeando({ id: l.id, nome: e.target.value })} />
                    <button className={btn} aria-label="Confirmar nome"><Check className="h-3.5 w-3.5" /></button>
                    <button type="button" className={btn} aria-label="Cancelar" onClick={() => setRenomeando(null)}><X className="h-3.5 w-3.5" /></button>
                  </form>
                ) : (
                  <button type="button" onClick={() => setSelId(l.id === selId ? null : l.id)} className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-left">
                    <span className="truncate text-sm font-semibold text-tinta">{l.nome}</span>
                    {l.ativa ? <span className="selo selo-ok shrink-0">Ativa em /lp</span> : <span className="selo shrink-0">Inativa</span>}
                  </button>
                )}
                <p className="num mt-0.5 text-xs text-tinta-3">WhatsApp: {l.cliques_whatsapp} cliques · Telegram: {l.cliques_telegram} cliques</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button className={btn} onClick={() => setSelId(l.id === selId ? null : l.id)}>{l.id === selId ? "Fechar" : "Editar"}</button>
                {!l.ativa && <button className={btn} onClick={() => rodar(() => api(`/api/landing/${l.id}/ativar`, "POST"))}><Power className="h-3.5 w-3.5" />Ativar</button>}
                <button className={btn} aria-label="Renomear" title="Renomear" onClick={() => setRenomeando({ id: l.id, nome: l.nome })}><Pencil className="h-3.5 w-3.5" /></button>
                <button className={btn} aria-label="Duplicar" title="Duplicar" onClick={() => rodar(() => api("/api/landing", "POST", {
                  nome: `${l.nome} (cópia)`, html: l.html, whatsapp_ativo: !!l.whatsapp_ativo, whatsapp_modo: l.whatsapp_modo,
                  whatsapp_link: l.whatsapp_link, cascata_slug: l.cascata_slug, telegram_ativo: !!l.telegram_ativo, telegram_link: l.telegram_link,
                }))}><Copy className="h-3.5 w-3.5" /></button>
                <button className={`${btn} hover:!text-erro`} aria-label="Apagar" title="Apagar" onClick={() => {
                  if (!confirm(`Apagar a landing "${l.nome}"?${l.ativa ? " Ela está ativa: /lp volta para a vitrine." : ""}`)) return;
                  if (selId === l.id) setSelId(null);
                  rodar(() => api(`/api/landing/${l.id}`, "DELETE"));
                }}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="caixa space-y-4 p-5">
        <h2 className="font-display text-base font-bold text-tinta">Nova landing</h2>
        <div className="flex flex-wrap gap-2">
          <input ref={arquivo} type="file" accept=".html,.htm,text/html" hidden onChange={(e) => importarArquivo(e.target.files?.[0])} />
          <button className={btn} onClick={() => arquivo.current?.click()}><FileUp className="h-3.5 w-3.5" />Importar arquivo .html</button>
          <button className={btn} onClick={() => setColando(colando ? null : { nome: "", html: "" })}>Colar HTML</button>
          {TEMPLATES_LANDING.map((t) => (
            <button key={t.nome} className={btn} onClick={() => criar(t.nome, t.html)}>Template: {t.nome}</button>
          ))}
        </div>
        {colando && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); criar(colando.nome.trim(), colando.html).then((ok) => ok && setColando(null)); }}>
            <input required className="campo" placeholder="Nome da landing" value={colando.nome} onChange={(e) => setColando({ ...colando, nome: e.target.value })} />
            <textarea required spellCheck={false} className="campo h-48 font-mono text-xs" placeholder="Cole o HTML aqui" value={colando.html} onChange={(e) => setColando({ ...colando, html: e.target.value })} />
            <button className="inline-flex h-10 items-center rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte">Criar landing</button>
          </form>
        )}
      </section>

      {sel && <LandingEditor key={sel.id} landing={sel} campanhas={campanhas} onSaved={salvou}
        onDeleted={(id) => { setSelId(null); setLandings((ls) => ls.filter((x) => x.id !== id)); }} />}
    </div>
  );
}
