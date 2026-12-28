"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Columns2, ExternalLink, MessageCircle, Monitor, Power, Save, Send, Smartphone, Trash2 } from "lucide-react";
import { Chave } from "@/components/ui/chave";
import type { LandingPage } from "@/lib/landing";

export type Campanha = { campanha_slug: string; campanha_nome: string };

/** fetch JSON que lança Error com a mensagem `erro` da API. */
export async function api<T>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method,
    signal,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { erro?: string }).erro || `Erro ${res.status}`);
  return data as T;
}

const VARIAVEIS: Array<[codigo: string, descricao: string, rotulo?: string]> = [
  ["{{nome}}", "Nome da vitrine"],
  ["{{subtitulo}}", "Subtítulo"],
  ["{{logo}}", "Logo da marca"],
  ["{{arroba}}", "@ da marca"],
  ["{{whatsapp_link}}", "Link do WhatsApp"],
  ["{{telegram_link}}", "Link do Telegram"],
  ["{{vitrine_link}}", "Link da vitrine"],
  ["{{ano}}", "Ano atual"],
  ["{{ofertas}}", "1 ou 2 ofertas recentes enviadas"],
  ["{{#whatsapp}}{{/whatsapp}}", "Bloco só com WhatsApp ligado", "{{#whatsapp}}…{{/whatsapp}}"],
  ["{{#telegram}}{{/telegram}}", "Bloco só com Telegram ligado", "{{#telegram}}…{{/telegram}}"],
];

/** Mostra o HTML numa largura de design fixa, reduzida (scale) para caber no espaço disponível. */
function Moldura({ html, largura, altura, rotulo }: { html: string; largura: number; altura: number; rotulo: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const atualizar = () => {
      if (el.clientWidth > 0) setEscala(Math.min(1, el.clientWidth / largura));
    };
    atualizar();
    const ro = new ResizeObserver(atualizar);
    ro.observe(el);
    return () => ro.disconnect();
  }, [largura]);

  return (
    <div className="ed-moldura" style={{ maxWidth: largura, flex: largura > 800 ? 1.55 : 1 }}>
      <p className="ed-moldura-label">{rotulo}</p>
      <div ref={box} className="ed-frame" style={{ height: altura * escala }}>
        {/* sem allow-same-origin: o HTML importado não acessa cookies/API do painel */}
        <iframe
          title={rotulo}
          srcDoc={html}
          sandbox="allow-scripts"
          style={{ width: largura, maxWidth: "none", height: altura, border: 0, transform: `scale(${escala})`, transformOrigin: "0 0" }}
        />
      </div>
    </div>
  );
}

type Props = {
  landing: LandingPage;
  campanhas: Campanha[];
  onSaved: (l: LandingPage) => void;
  onDeleted: (id: string) => void;
  onBack?: () => void;
  onActivate?: (id: string) => Promise<void>;
};

export function LandingEditor({ landing, campanhas, onSaved, onDeleted, onBack, onActivate }: Props) {
  const [f, setF] = useState(() => ({
    nome: landing.nome,
    html: landing.html,
    whatsapp_ativo: !!landing.whatsapp_ativo,
    whatsapp_modo: landing.whatsapp_modo,
    whatsapp_link: landing.whatsapp_link,
    cascata_slug: landing.cascata_slug,
    telegram_ativo: !!landing.telegram_ativo,
    telegram_link: landing.telegram_link,
  }));
  const set = (p: Partial<typeof f>) => setF((s) => ({ ...s, ...p }));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [ativando, setAtivando] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const [confirmarVoltar, setConfirmarVoltar] = useState(false);
  const [previa, setPrevia] = useState("");
  const [modo, setModo] = useState<"desktop" | "celular" | "ambos">("desktop");
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (window.innerWidth < 768) setModo("celular");
    else if (window.innerWidth >= 1280) setModo("ambos");
    else setModo("desktop");
  }, []);

  useEffect(() => {
    setF((s) => (s.nome === landing.nome ? s : { ...s, nome: landing.nome }));
  }, [landing.nome]);

  // Prévia ao vivo: debounce de 400ms, cancela requisição anterior.
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api<{ html: string }>(
        "/api/landing/preview",
        "POST",
        { html: f.html, whatsapp_ativo: f.whatsapp_ativo, telegram_ativo: f.telegram_ativo },
        ctrl.signal,
      )
        .then((d) => setPrevia(d.html))
        .catch((e) => {
          if (e.name !== "AbortError") setErro(e.message);
        });
    }, 400);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [f.html, f.whatsapp_ativo, f.telegram_ativo]);

  const sujo = (Object.keys(f) as (keyof typeof f)[]).some((k) =>
    typeof f[k] === "boolean" ? f[k] !== !!landing[k as keyof LandingPage] : f[k] !== landing[k as keyof LandingPage],
  );

  function inserir(texto: string) {
    const ta = area.current;
    const ini = ta?.selectionStart ?? f.html.length;
    const fim = ta?.selectionEnd ?? f.html.length;
    set({ html: f.html.slice(0, ini) + texto + f.html.slice(fim) });
    // blocos {{#x}}{{/x}}: cursor entre as duas tags
    const cursor = ini + (texto.includes("{{/") ? texto.indexOf("{{/") : texto.length);
    requestAnimationFrame(() => {
      ta?.focus();
      ta?.setSelectionRange(cursor, cursor);
    });
  }

  async function salvar() {
    if (!f.nome.trim()) return;
    setSalvando(true);
    setErro("");
    try {
      const d = await api<{ landing: LandingPage }>(`/api/landing/${landing.id}`, "PATCH", f);
      setConfirmarVoltar(false);
      onSaved(d.landing);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function confirmarExclusao() {
    setApagando(true);
    setErro("");
    try {
      await api(`/api/landing/${landing.id}`, "DELETE");
      onDeleted(landing.id);
    } catch (e) {
      setErro((e as Error).message);
      setApagando(false);
    }
  }

  async function ativar() {
    if (!onActivate) return;
    setAtivando(true);
    setErro("");
    try {
      await onActivate(landing.id);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setAtivando(false);
    }
  }

  function pedirVoltar() {
    if (!onBack) return;
    if (sujo) {
      setConfirmarVoltar(true);
      return;
    }
    onBack();
  }

  const modoBtn = (id: typeof modo, Icon: typeof Monitor, rotulo: string, cls = "") => (
    <button
      type="button"
      role="radio"
      aria-checked={modo === id}
      onClick={() => setModo(id)}
      className={cls}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {rotulo}
    </button>
  );

  return (
    <div className="lp-editando">
      <header className="ed-barra">
        <div className="ed-barra-esq">
          {onBack && (
            <button type="button" onClick={pedirVoltar} className="fn-bot">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Voltar para landings
            </button>
          )}
          <h1>{f.nome.trim() || landing.nome}</h1>
          {landing.ativa ? (
            <span className="lp-selo is-ativa">Ativa em /lp</span>
          ) : (
            onActivate && (
              <button type="button" onClick={ativar} disabled={ativando} className="fn-bot is-ok">
                <Power className="h-4 w-4" aria-hidden />
                {ativando ? "Ativando…" : "Ativar em /lp"}
              </button>
            )
          )}
        </div>

        <div className="ed-barra-dir">
          {sujo && <span className="ed-pendente">Alterações não salvas</span>}
          {landing.ativa ? (
            <a href="/lp" target="_blank" rel="noopener noreferrer" className="fn-bot">
              <ExternalLink className="h-4 w-4" aria-hidden />
              Abrir /lp
            </a>
          ) : null}
          <button
            type="button"
            onClick={salvar}
            disabled={salvando || !sujo || !f.nome.trim()}
            className="fn-bot is-forte"
          >
            <Save className="h-4 w-4" aria-hidden />
            {salvando ? "Salvando…" : "Salvar alterações"}
          </button>
        </div>
      </header>

      {confirmarVoltar && onBack && (
        <div role="alert" className="lp-confirm mb-5">
          <p>Sair sem salvar as alterações?</p>
          <div className="lp-confirm-acoes">
            <button type="button" onClick={() => setConfirmarVoltar(false)} className="fn-bot">
              Continuar editando
            </button>
            <button type="button" onClick={onBack} className="fn-bot is-perigo">
              Sair sem salvar
            </button>
          </div>
        </div>
      )}

      {erro && (
        <div role="alert" className="lp-erro">
          {erro}
        </div>
      )}

      <div className="ed-grade">
        <div className="ed-col">
          <section className="chapa ed-bloco">
            <div className="ed-bloco-topo">
              <h2>Nome e canais de destino</h2>
              <p>Escolha para onde os botões de /lp levam</p>
            </div>

            <label className="ed-campo-rotulo">
              Nome da página
              <input
                className="campo"
                value={f.nome}
                onChange={(e) => set({ nome: e.target.value })}
                placeholder="Ex.: Página principal de ofertas"
              />
            </label>

            <div className="ed-canal-item">
              <div className="ed-canal-linha">
                <span className="ed-canal-nome">
                  <span className="marca-canal is-whatsapp" aria-hidden>
                    <MessageCircle className="h-4 w-4" />
                  </span>
                  WhatsApp
                </span>
                <Chave
                  ligada={f.whatsapp_ativo}
                  rotulo="Mostrar botão do WhatsApp"
                  onClick={() => set({ whatsapp_ativo: !f.whatsapp_ativo })}
                />
              </div>
              {f.whatsapp_ativo && (
                <div className="ed-canal-campos">
                  <select
                    aria-label="Modo do link do WhatsApp"
                    className="campo"
                    value={f.whatsapp_modo}
                    onChange={(e) => set({ whatsapp_modo: e.target.value as "manual" | "cascata" })}
                  >
                    <option value="manual">Link manual</option>
                    <option value="cascata">Grupos em cascata</option>
                  </select>
                  {f.whatsapp_modo === "manual" ? (
                    <input
                      aria-label="Link do WhatsApp"
                      className="campo"
                      placeholder="https://chat.whatsapp.com/..."
                      value={f.whatsapp_link}
                      onChange={(e) => set({ whatsapp_link: e.target.value })}
                    />
                  ) : (
                    <select
                      aria-label="Campanha da cascata"
                      className="campo"
                      value={f.cascata_slug}
                      onChange={(e) => set({ cascata_slug: e.target.value })}
                    >
                      <option value="">
                        {campanhas.length ? "Escolha o link da cascata…" : "Nenhum link na cascata"}
                      </option>
                      {campanhas.map((c) => (
                        <option key={c.campanha_slug} value={c.campanha_slug}>
                          {`${c.campanha_nome} (/entrar/${c.campanha_slug})`}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            <div className="ed-canal-item">
              <div className="ed-canal-linha">
                <span className="ed-canal-nome">
                  <span className="marca-canal is-telegram" aria-hidden>
                    <Send className="h-4 w-4" />
                  </span>
                  Telegram
                </span>
                <Chave
                  ligada={f.telegram_ativo}
                  rotulo="Mostrar botão do Telegram"
                  onClick={() => set({ telegram_ativo: !f.telegram_ativo })}
                />
              </div>
              {f.telegram_ativo && (
                <div className="ed-canal-campos">
                  <input
                    aria-label="Link do Telegram"
                    className="campo"
                    placeholder="https://t.me/..."
                    value={f.telegram_link}
                    onChange={(e) => set({ telegram_link: e.target.value })}
                  />
                </div>
              )}
            </div>

            <p className="ed-dica">
              Canal desligado some da página automaticamente. Todos os cliques são contados em <strong>/lp</strong>.
            </p>
          </section>

          <section className="chapa ed-bloco">
            <div className="ed-bloco-topo">
              <h2>Código HTML e campos automáticos</h2>
              <p>Toque numa peça para inserir no cursor</p>
            </div>

            <div className="editor-pecas" aria-label="Variáveis disponíveis">
              {VARIAVEIS.map(([codigo, desc, rotulo]) => (
                <button key={codigo} type="button" title={desc} onClick={() => inserir(codigo)}>
                  {rotulo ?? codigo}
                </button>
              ))}
            </div>

            <textarea
              ref={area}
              spellCheck={false}
              value={f.html}
              onChange={(e) => set({ html: e.target.value })}
              aria-label="Código HTML"
              className="campo ed-code-area"
            />

            <div className="ed-rodape">
              <button
                type="button"
                onClick={() => setConfirmarApagar((v) => !v)}
                className="fn-bot is-perigo"
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                Apagar página
              </button>
              <button
                type="button"
                onClick={salvar}
                disabled={salvando || !sujo || !f.nome.trim()}
                className="fn-bot is-forte"
              >
                <Save className="h-4 w-4" aria-hidden />
                {salvando ? "Salvando…" : "Salvar alterações"}
              </button>
            </div>

            {confirmarApagar && (
              <div role="alert" className="lp-confirm">
                <p>
                  {landing.ativa
                    ? "Esta página está no ar em /lp. Se apagar, /lp volta para a vitrine."
                    : "Apagar esta página? Não dá para desfazer."}
                </p>
                <div className="lp-confirm-acoes">
                  <button type="button" onClick={() => setConfirmarApagar(false)} className="fn-bot">
                    Cancelar
                  </button>
                  <button type="button" onClick={confirmarExclusao} disabled={apagando} className="fn-bot is-perigo">
                    {apagando ? "Apagando…" : "Apagar mesmo"}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        <section className="chapa ed-previa xl:sticky xl:top-6" aria-label="Prévia ao vivo">
          <div className="ed-previa-topo">
            <div>
              <h2>Prévia ao vivo</h2>
              <span>Com os dados da sua conta · atualiza ao digitar</span>
            </div>
            <div role="radiogroup" aria-label="Tamanho da prévia" className="troca">
              {modoBtn("desktop", Monitor, "Computador")}
              {modoBtn("celular", Smartphone, "Celular")}
              {modoBtn("ambos", Columns2, "Lado a lado", "ed-so-desktop max-xl:hidden")}
            </div>
          </div>

          <div className="ed-molduras">
            {modo !== "celular" && <Moldura html={previa} largura={1280} altura={800} rotulo="Computador · 1280 px" />}
            {modo !== "desktop" && <Moldura html={previa} largura={390} altura={800} rotulo="Celular · 390 px" />}
          </div>
        </section>
      </div>
    </div>
  );
}
