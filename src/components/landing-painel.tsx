"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  FileUp,
  MessageCircle,
  Pencil,
  Plus,
  Power,
  Send,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { LandingEditor, api, type Campanha } from "@/components/landing-editor";
import { Aviso } from "@/components/ui/aviso";
import { TEMPLATES_LANDING } from "@/lib/landing-templates";
import type { LandingPage } from "@/lib/landing";

type AbaCriar = "modelos" | "importar" | "colar";

function resumoCanais(l: LandingPage) {
  if (l.whatsapp_ativo && l.telegram_ativo) return "WhatsApp e Telegram ligados";
  if (l.whatsapp_ativo) return "Só WhatsApp ligado";
  if (l.telegram_ativo) return "Só Telegram ligado";
  return "Nenhum canal ligado";
}

function formatarAtualizacao(iso: string) {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "";
  const agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const dia = new Date(data.getFullYear(), data.getMonth(), data.getDate());
  const diffDias = Math.round((hoje.getTime() - dia.getTime()) / 86_400_000);

  if (diffDias === 0) {
    const hora = data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    return `Atualizada hoje às ${hora}`;
  }
  if (diffDias === 1) return "Atualizada ontem";
  if (diffDias > 1 && diffDias < 7) return `Atualizada há ${diffDias} dias`;
  const ddmm = data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return `Atualizada em ${ddmm}`;
}

function detalhesModelo(template: (typeof TEMPLATES_LANDING)[number], indice: number) {
  const temTelegram = /telegram/i.test(template.html);
  const canais = temTelegram ? "WhatsApp + Telegram" : "Só WhatsApp";
  if (template.padraoAtiva || indice === 0) {
    return {
      canais,
      tema: "is-escuro" as const,
      descricao: "Cartão único focado em entrada imediata no grupo, ideal para anúncios no celular.",
    };
  }
  if (!temTelegram) {
    return {
      canais,
      tema: "is-verde" as const,
      descricao: "Benefícios, lojas parceiras, passo a passo e perguntas frequentes com botão fixo no rodapé.",
    };
  }
  return {
    canais,
    tema: "is-duplo" as const,
    descricao: "Estrutura completa com escolha lado a lado entre grupo do WhatsApp e canal do Telegram.",
  };
}

export function LandingPainel() {
  const [landings, setLandings] = useState<LandingPage[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; ok?: boolean } | null>(null);
  const [renomeando, setRenomeando] = useState<{ id: string; nome: string } | null>(null);
  const [confirmarApagarId, setConfirmarApagarId] = useState<string | null>(null);
  const [abaCriar, setAbaCriar] = useState<AbaCriar>("modelos");
  const [colando, setColando] = useState({ nome: "", html: "" });
  const [arrastando, setArrastando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [origem, setOrigem] = useState("");

  const arquivo = useRef<HTMLInputElement>(null);
  const novaSecao = useRef<HTMLElement>(null);
  const primeiraAbaCriar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setOrigem(window.location.origin);
  }, []);

  const carregar = useCallback(async () => {
    try {
      const d = await api<{ landings: LandingPage[]; campanhas: Campanha[] }>("/api/landing");
      setLandings(d.landings);
      setCampanhas(d.campanhas);
    } catch (e) {
      setErro((e as Error).message);
    }
    setCarregado(true);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function rodar(chave: string, fn: () => Promise<unknown>, mensagemOk?: string) {
    setErro("");
    setOcupado(chave);
    try {
      await fn();
      await carregar();
      if (mensagemOk) setAviso({ texto: mensagemOk, ok: true });
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    } finally {
      setOcupado("");
    }
  }

  const criar = (chave: string, nome: string, html: string) =>
    rodar(chave, async () => {
      // canais já ligados se o HTML usa as variáveis/blocos deles
      const d = await api<{ landing: LandingPage }>("/api/landing", "POST", {
        nome,
        html,
        whatsapp_ativo: /whatsapp/.test(html),
        telegram_ativo: /telegram/.test(html),
      });
      setSelId(d.landing.id);
    });

  async function importarArquivo(f?: File) {
    if (!f) return;
    const nome = f.name.replace(/\.html?$/i, "").trim() || "Página importada";
    const html = await f.text();
    await criar("importar", nome, html);
    if (arquivo.current) arquivo.current.value = "";
  }

  async function ativar(id: string) {
    await rodar(`ativar:${id}`, () => api(`/api/landing/${id}/ativar`, "POST"), "Página publicada em /lp.");
  }

  async function copiarLinkLp() {
    const url = `${window.location.origin}/lp`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* fallback silencioso */
    }
    setCopiado(true);
    setAviso({ texto: "Link copiado.", ok: true });
    window.setTimeout(() => setCopiado(false), 1800);
  }

  function irParaCriar(aba: AbaCriar = "modelos") {
    setAbaCriar(aba);
    novaSecao.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => primeiraAbaCriar.current?.focus({ preventScroll: true }), 260);
  }

  const ordenadas = [...landings].sort((a, b) => b.ativa - a.ativa);
  const temAtiva = landings.some((l) => l.ativa);
  const sel = landings.find((l) => l.id === selId);

  const salvou = (l: LandingPage) => {
    setLandings((ls) => ls.map((x) => (x.id === l.id ? { ...x, ...l, ativa: x.ativa } : x)));
    setAviso({ texto: "Alterações salvas.", ok: true });
  };

  if (sel) {
    return (
      <>
        <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok ?? true} aoFechar={() => setAviso(null)} />
        <LandingEditor
          key={sel.id}
          landing={sel}
          campanhas={campanhas}
          onSaved={salvou}
          onBack={() => setSelId(null)}
          onActivate={async (id) => {
            await ativar(id);
          }}
          onDeleted={(id) => {
            setSelId(null);
            setLandings((ls) => ls.filter((x) => x.id !== id));
            setAviso({ texto: "Página apagada.", ok: true });
          }}
        />
      </>
    );
  }

  return (
    <>
      <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok ?? true} aoFechar={() => setAviso(null)} />
      <div className="tela lp">
        <p className="dica">
          Sua página pública de captura em <strong>/lp</strong> para levar visitantes ao WhatsApp e ao Telegram. Só uma fica no ar por vez.
        </p>

        <div className="tela-topo">
          <button type="button" onClick={() => irParaCriar("modelos")} className="fn-bot is-forte">
            <Plus className="h-4 w-4" aria-hidden />
            Nova landing
          </button>
          {temAtiva && (
            <>
              <a href="/lp" target="_blank" rel="noopener noreferrer" className="fn-bot">
                <ExternalLink className="h-4 w-4" aria-hidden />
                Abrir /lp
              </a>
              <button type="button" onClick={copiarLinkLp} className="fn-bot">
                {copiado ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                {copiado ? "Link copiado" : "Copiar link /lp"}
              </button>
            </>
          )}
        </div>

        {erro && (
          <div role="alert" className="lp-erro">
            {erro}
          </div>
        )}

        <section className="lp-sec" aria-label="Suas páginas salvas">
          <h2>Suas páginas salvas</h2>

          {!carregado && (
            <div className="space-y-4">
              <p className="dica" role="status">
                Carregando suas páginas…
              </p>
              <div className="chapa lp-esqueleto" aria-hidden />
              <div className="chapa lp-esqueleto" aria-hidden />
            </div>
          )}

          {carregado && ordenadas.length === 0 && (
            <div className="chapa lp-vazio-card">
              <div className="vazio">
                <p>
                  Nenhuma página de captura ainda. Escolha um modelo pronto ou envie seu HTML abaixo para publicar em /lp.
                </p>
                <button type="button" onClick={() => irParaCriar("modelos")} className="fn-bot is-forte">
                  Escolher um modelo
                </button>
              </div>
            </div>
          )}

          {carregado && ordenadas.length > 0 && (
            <ul className="lp-lista">
              {ordenadas.map((l) => {
                const totalCliques = l.cliques_whatsapp + l.cliques_telegram;
                const atualizada = formatarAtualizacao(l.atualizado_em);
                const emRenomear = renomeando?.id === l.id;
                const emConfirmarApagar = confirmarApagarId === l.id;

                return (
                  <li key={l.id} className={`chapa lp-card ${l.ativa ? "is-ativa" : ""}`}>
                    <div className="lp-card-topo">
                      <div className="lp-ident">
                        {emRenomear ? (
                          <form
                            className="lp-renomear"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const n = renomeando.nome.trim();
                              if (!n) return;
                              setRenomeando(null);
                              rodar(`renomear:${l.id}`, () => api(`/api/landing/${l.id}`, "PATCH", { nome: n }), "Nome atualizado.");
                            }}
                          >
                            <input
                              autoFocus
                              aria-label="Novo nome da página"
                              className="campo"
                              value={renomeando.nome}
                              onChange={(e) => setRenomeando({ id: l.id, nome: e.target.value })}
                            />
                            <button type="submit" disabled={!renomeando.nome.trim() || ocupado === `renomear:${l.id}`} className="fn-bot is-forte">
                              Salvar
                            </button>
                            <button type="button" onClick={() => setRenomeando(null)} className="fn-bot">
                              Cancelar
                            </button>
                          </form>
                        ) : (
                          <div className="lp-titulo-linha">
                            <h3>{l.nome}</h3>
                            {l.ativa ? <span className="lp-selo is-ativa">Ativa em /lp</span> : null}
                          </div>
                        )}

                        <div className="lp-meta">
                          <span>{resumoCanais(l)}</span>
                          {atualizada && (
                            <>
                              <span aria-hidden>·</span>
                              <span>{atualizada}</span>
                            </>
                          )}
                          {l.ativa ? (
                            <>
                              <span aria-hidden>·</span>
                              <code>{origem ? `${origem}/lp` : "/lp"}</code>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="lp-cliques">
                      <div className="lp-stat">
                        <span className="marca-canal is-whatsapp" aria-hidden>
                          <MessageCircle className="h-4 w-4" />
                        </span>
                        <div>
                          <strong className="num">{l.cliques_whatsapp}</strong>
                          <span>Cliques no WhatsApp</span>
                        </div>
                      </div>

                      <div className="lp-stat">
                        <span className="marca-canal is-telegram" aria-hidden>
                          <Send className="h-4 w-4" />
                        </span>
                        <div>
                          <strong className="num">{l.cliques_telegram}</strong>
                          <span>Cliques no Telegram</span>
                        </div>
                      </div>

                      <div className="lp-stat">
                        <span className={`marca-canal ${l.ativa ? "is-total" : "is-neutro"}`} aria-hidden>
                          <TrendingUp className="h-4 w-4" />
                        </span>
                        <div>
                          <strong className="num">{totalCliques}</strong>
                          <span>Total de cliques</span>
                        </div>
                      </div>
                    </div>

                    <div className="lp-acoes">
                      <div className="lp-acoes-grupo">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmarApagarId(null);
                            setSelId(l.id);
                          }}
                          className={`fn-bot ${l.ativa ? "is-escuro" : ""}`}
                        >
                          <Pencil className="h-4 w-4" aria-hidden />
                          Editar
                        </button>
                        {!l.ativa && (
                          <button
                            type="button"
                            disabled={ocupado === `ativar:${l.id}`}
                            onClick={() => ativar(l.id)}
                            className="fn-bot is-ok"
                          >
                            <Power className="h-4 w-4" aria-hidden />
                            {ocupado === `ativar:${l.id}` ? "Ativando…" : "Ativar em /lp"}
                          </button>
                        )}
                      </div>

                      <div className="lp-acoes-grupo is-sec">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmarApagarId(null);
                            setRenomeando({ id: l.id, nome: l.nome });
                          }}
                          className="lp-acao-sec"
                        >
                          <Pencil className="h-4 w-4" aria-hidden />
                          Renomear
                        </button>
                        <button
                          type="button"
                          disabled={ocupado === `duplicar:${l.id}`}
                          onClick={() => {
                            setConfirmarApagarId(null);
                            rodar(
                              `duplicar:${l.id}`,
                              () =>
                                api("/api/landing", "POST", {
                                  nome: `${l.nome} (cópia)`,
                                  html: l.html,
                                  whatsapp_ativo: !!l.whatsapp_ativo,
                                  whatsapp_modo: l.whatsapp_modo,
                                  whatsapp_link: l.whatsapp_link,
                                  cascata_slug: l.cascata_slug,
                                  telegram_ativo: !!l.telegram_ativo,
                                  telegram_link: l.telegram_link,
                                }),
                              "Cópia criada.",
                            );
                          }}
                          className="lp-acao-sec"
                        >
                          <Copy className="h-4 w-4" aria-hidden />
                          Duplicar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmarApagarId(emConfirmarApagar ? null : l.id)}
                          className="lp-acao-sec is-perigo"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                          Apagar
                        </button>
                      </div>
                    </div>

                    {emConfirmarApagar && (
                      <div role="alert" className="lp-confirm">
                        <p>
                          {l.ativa
                            ? "Esta página está no ar em /lp. Se apagar, /lp volta para a vitrine."
                            : "Apagar esta página? Não dá para desfazer."}
                        </p>
                        <div className="lp-confirm-acoes">
                          <button type="button" onClick={() => setConfirmarApagarId(null)} className="fn-bot">
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={ocupado === `apagar:${l.id}`}
                            onClick={() => {
                              setConfirmarApagarId(null);
                              rodar(`apagar:${l.id}`, () => api(`/api/landing/${l.id}`, "DELETE"), "Página apagada.");
                            }}
                            className="fn-bot is-perigo"
                          >
                            {ocupado === `apagar:${l.id}` ? "Apagando…" : "Apagar mesmo"}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section id="nova-landing" ref={novaSecao} className="chapa lp-criar" aria-label="Nova landing">
          <div className="lp-criar-cab">
            <h2>Nova landing</h2>
            <p>
              Comece por um modelo pronto, suba um arquivo <code>.html</code> ou cole seu próprio código.
            </p>
            <div role="radiogroup" aria-label="Como criar a nova página" className="troca">
              <button
                ref={primeiraAbaCriar}
                type="button"
                role="radio"
                aria-checked={abaCriar === "modelos"}
                onClick={() => setAbaCriar("modelos")}
              >
                Escolher modelo
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={abaCriar === "importar"}
                onClick={() => setAbaCriar("importar")}
              >
                Importar arquivo .html
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={abaCriar === "colar"}
                onClick={() => setAbaCriar("colar")}
              >
                Colar código HTML
              </button>
            </div>
          </div>

          {abaCriar === "modelos" && (
            <>
              <div className="lp-modelos">
                {TEMPLATES_LANDING.map((t, i) => {
                  const info = detalhesModelo(t, i);
                  const chave = `modelo:${t.nome}`;
                  return (
                    <article key={t.nome} className="lp-modelo">
                      <div>
                        <div className={`lp-modelo-previa ${info.tema}`} aria-hidden>
                          <div className="lp-mini-bar">
                            <i style={{ width: info.tema === "is-escuro" ? "34%" : "28%", background: info.tema === "is-escuro" ? "#4ade80" : "#facc15" }} />
                            {info.tema === "is-escuro" && <i style={{ width: "24%", background: "rgba(255,255,255,0.22)" }} />}
                          </div>
                          {info.tema === "is-duplo" ? (
                            <div className="lp-mini-linhas is-duplo">
                              <i style={{ height: 22, background: "#25d366" }} />
                              <i style={{ height: 22, background: "#38bdf8" }} />
                            </div>
                          ) : (
                            <div className="lp-mini-linhas">
                              <i style={{ height: 8, width: info.tema === "is-escuro" ? "78%" : "68%", background: "rgba(255,255,255,0.8)" }} />
                              <i style={{ height: 22, width: "100%", background: info.tema === "is-escuro" ? "#22c55e" : "#25d366" }} />
                            </div>
                          )}
                        </div>
                        <span className="lp-modelo-tag">{info.canais}</span>
                        <h3>{t.nome}</h3>
                        <p>{info.descricao}</p>
                      </div>
                      <button
                        type="button"
                        disabled={ocupado === chave}
                        onClick={() => criar(chave, t.nome, t.html)}
                        className="fn-bot"
                      >
                        {ocupado === chave ? "Criando…" : "Usar modelo"}
                      </button>
                    </article>
                  );
                })}
              </div>

              <p className="lp-atalho-metodos">
                <strong>Já tem sua página pronta?</strong> Troque acima para <strong>Importar arquivo .html</strong> ou <strong>Colar código HTML</strong>.
              </p>
            </>
          )}

          {abaCriar === "importar" && (
            <div
              className={`lp-drop ${arrastando ? "is-arrastando" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setArrastando(true);
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastando(false);
                importarArquivo(e.dataTransfer.files?.[0]);
              }}
            >
              <input
                ref={arquivo}
                type="file"
                accept=".html,.htm,text/html"
                hidden
                onChange={(e) => importarArquivo(e.target.files?.[0])}
              />
              <span className="lp-drop-icone" aria-hidden>
                <FileUp className="h-6 w-6" />
              </span>
              <strong>Escolha um arquivo .html do seu computador</strong>
              <p>Arraste o arquivo aqui ou clique no botão abaixo. O nome do arquivo vira o nome da página e você pode editar tudo depois.</p>
              <button
                type="button"
                disabled={ocupado === "importar"}
                onClick={() => arquivo.current?.click()}
                className="fn-bot is-forte"
              >
                <FileUp className="h-4 w-4" aria-hidden />
                {ocupado === "importar" ? "Importando…" : "Escolher arquivo .html"}
              </button>
            </div>
          )}

          {abaCriar === "colar" && (
            <form
              className="formu lp-colar"
              onSubmit={(e) => {
                e.preventDefault();
                const nome = colando.nome.trim();
                if (!nome || !colando.html.trim()) return;
                criar("colar", nome, colando.html).then((ok) => {
                  if (ok) setColando({ nome: "", html: "" });
                });
              }}
            >
              <label>
                Nome da página
                <input
                  required
                  className="campo"
                  placeholder="Ex.: Página principal de ofertas"
                  value={colando.nome}
                  onChange={(e) => setColando((s) => ({ ...s, nome: e.target.value }))}
                />
              </label>
              <label>
                Código HTML
                <textarea
                  required
                  spellCheck={false}
                  className="campo"
                  placeholder="Cole aqui o HTML completo da sua página"
                  value={colando.html}
                  onChange={(e) => setColando((s) => ({ ...s, html: e.target.value }))}
                />
              </label>
              <p className="ed-dica">
                Use <code>{"{{whatsapp_link}}"}</code> e <code>{"{{telegram_link}}"}</code> nos botões para contar cliques em <strong>/lp</strong>.
              </p>
              <button type="submit" disabled={ocupado === "colar"} className="fn-bot is-forte">
                {ocupado === "colar" ? "Criando…" : "Criar landing"}
              </button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
