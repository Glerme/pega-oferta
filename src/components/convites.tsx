"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, LayoutTemplate, MessageCircle, Send } from "lucide-react";
import type { LandingPage } from "@/lib/landing";

interface GrupoConvite {
  id: string;
  campanha_slug: string;
  campanha_nome: string;
  nome_grupo: string;
  link_convite: string;
  membros_atuais: number;
  limite_membros: number;
  cliques: number;
}

interface GrupoWa {
  jid: string;
  nome: string;
  participantes: number;
  souAdmin?: boolean;
}

const NOVO = { slug: "vip", campanha: "Meus grupos", nome: "", link: "", membros: "0", limite: "1000" };

/** Um link so para divulgar: quando um grupo lota, quem clicar cai no proximo. */
export function Convites({ gruposWa, conectado, avisar }: { gruposWa: GrupoWa[]; conectado: boolean; avisar: (texto: string, ok?: boolean) => void }) {
  const [grupos, setGrupos] = useState<GrupoConvite[] | null>(null);
  const [parte, setParte] = useState<"links" | "whatsapp" | "mao" | "pagina">("links");
  const [soAdmin, setSoAdmin] = useState(true);
  const [puxando, setPuxando] = useState("");
  const [copiado, setCopiado] = useState("");
  const [f, setF] = useState(NOVO);
  const [landingAtiva, setLandingAtiva] = useState<LandingPage | null>(null);
  const [hostPublico, setHostPublico] = useState("");

  useEffect(() => {
    setHostPublico(window.location.host);
  }, []);

  const carregar = useCallback(async () => {
    const [rc, rl] = await Promise.all([
      fetch("/api/cascata").then((r) => r.json()).catch(() => ({})),
      fetch("/api/landing").then((r) => r.json()).catch(() => ({})),
    ]);
    const d = rc as { grupos?: GrupoConvite[] };
    setGrupos(d.grupos || []);
    const ld = rl as { landings?: LandingPage[] };
    setLandingAtiva((ld.landings || []).find((l) => l.ativa) || null);
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const guardar = (corpo: Record<string, unknown>) => fetch("/api/cascata", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });

  async function puxar(g: GrupoWa) {
    setPuxando(g.jid);
    try {
      const r = (await fetch(`/api/whatsapp/baileys?convite=${encodeURIComponent(g.jid)}`)
        .then((x) => x.json())
        .catch(() => ({}))) as { link?: string; erro?: string };
      if (!r.link) {
        avisar(`O WhatsApp não liberou o link de ${g.nome}. ${r.erro || "É preciso ser admin do grupo."} Cole o link à mão.`, false);
        setF({ ...f, nome: g.nome, membros: String(g.participantes) });
        setParte("mao");
        return;
      }
      const res = await guardar({ campanha_slug: "meus-grupos", campanha_nome: "Meus grupos", nome_grupo: g.nome, link_convite: r.link, membros_atuais: g.participantes, limite_membros: 1000 });
      avisar(res.ok ? `${g.nome} entrou no link.` : "Não consegui salvar.", res.ok);
      await carregar();
    } finally {
      setPuxando("");
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const res = await guardar({
      campanha_slug: f.slug.trim().toLowerCase(),
      campanha_nome: f.campanha.trim(),
      nome_grupo: f.nome.trim(),
      link_convite: f.link.trim(),
      membros_atuais: Number(f.membros) || 0,
      limite_membros: Number(f.limite) || 1000,
    });
    if (!res.ok) return avisar("Não consegui salvar.", false);
    setF({ ...f, nome: "", link: "" });
    setParte("links");
    await carregar();
  }

  async function tirar(id: string) {
    await fetch(`/api/cascata?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await carregar();
  }

  function copiar(slug: string) {
    navigator.clipboard.writeText(`${window.location.origin}/entrar/${slug}`);
    setCopiado(slug);
    setTimeout(() => setCopiado(""), 1500);
  }

  function copiarLp() {
    navigator.clipboard?.writeText(`${window.location.origin}/lp`).catch(() => {});
    setCopiado("lp");
    avisar("Link copiado");
    setTimeout(() => setCopiado(""), 1800);
  }

  const links = Object.entries(Object.groupBy(grupos || [], (g) => g.campanha_slug)) as Array<[string, GrupoConvite[]]>;
  const doWhats = gruposWa.filter((g) => !soAdmin || g.souAdmin);
  const campo = (chave: keyof typeof NOVO, rotulo: string, mais: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label>
      {rotulo}
      <input required value={f[chave]} onChange={(e) => setF({ ...f, [chave]: e.target.value })} className="campo" {...mais} />
    </label>
  );

  return (
    <div className="text-center">
      <p className="dica">Divulgue um link só. Quando um grupo lota, quem clicar cai no próximo.</p>
      <div role="radiogroup" aria-label="Partes do link" className="troca cv-troca my-5">
        {(
          [
            ["links", "Seus links"],
            ["whatsapp", "Pôr grupo do WhatsApp"],
            ["mao", "Colar convite"],
            ["pagina", "Página de captura (/lp)"],
          ] as const
        ).map(([id, nome]) => (
          <button key={id} type="button" role="radio" aria-checked={parte === id} onClick={() => setParte(id)}>
            {nome}
          </button>
        ))}
      </div>

      {parte === "links" ? (
        grupos && links.length === 0 ? (
          <p className="balcao-vazio">Nenhum link ainda.</p>
        ) : (
          links.map(([slug, itens]) => (
            <section key={slug} className="linhas mb-8">
              <h3>{itens[0].campanha_nome || slug}</h3>
              <div className="botoes !mt-3 !mb-2">
                <button type="button" onClick={() => copiar(slug)} className="fn-bot">
                  {copiado === slug ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado === slug ? "Copiado" : `/entrar/${slug}`}
                </button>
              </div>
              <ul>
                {itens.map((g) => {
                  const cheio = Math.min(100, Math.round((g.membros_atuais / Math.max(1, g.limite_membros)) * 100));
                  return (
                    <li key={g.id} className="is-junto">
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{g.nome_grupo}</b>
                        <small className="num">{`${g.membros_atuais} de ${g.limite_membros} pessoas, ${g.cliques === 1 ? "1 clique" : `${g.cliques} cliques`}`}</small>
                        <span className={`falta mt-2 ${cheio >= 100 ? "" : "is-ok"}`} aria-hidden>
                          <i style={{ width: `${cheio}%` }} />
                        </span>
                      </span>
                      <span className="linhas-fim">
                        <button type="button" onClick={() => tirar(g.id)} className="is-perigo">
                          Tirar
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )
      ) : parte === "whatsapp" ? (
        <div className="linhas">
          <select value={soAdmin ? "admin" : "todos"} onChange={(e) => setSoAdmin(e.target.value === "admin")} aria-label="Quais grupos mostrar" className="campo is-inteiro">
            <option value="admin">{`Onde sou admin (${gruposWa.filter((g) => g.souAdmin).length})`}</option>
            <option value="todos">{`Todos (${gruposWa.length})`}</option>
          </select>
          <ul className="mt-2">
            {doWhats.map((g) => (
              <li key={g.jid} className="is-junto">
                <span className="min-w-0">
                  <b className="block truncate">{g.nome}</b>
                  <small className="num">{`${g.participantes} pessoas`}</small>
                </span>
                <button type="button" disabled={puxando === g.jid} onClick={() => puxar(g)} className="fn-bot">
                  {puxando === g.jid ? "Puxando" : "Pôr no link"}
                </button>
              </li>
            ))}
          </ul>
          {doWhats.length === 0 && <p className="balcao-vazio">{conectado ? "Nenhum grupo aqui." : "O WhatsApp está desligado."}</p>}
        </div>
      ) : parte === "pagina" ? (
        landingAtiva ? (
          <div className="chapa lp-atalho">
            <div className="lp-atalho-topo">
              <span className="lp-selo is-ativa">Ativa em /lp</span>
              <span className="lp-atalho-url">{hostPublico ? `${hostPublico}/lp` : "/lp"}</span>
            </div>

            <div>
              <h3>{landingAtiva.nome}</h3>
              <p className="lp-atalho-desc">
                A página pública em <strong>/lp</strong> leva visitantes para o WhatsApp e o Telegram juntos. Para editar, criar modelos ou trocar a página ativa, abra a tela dedicada.
              </p>
            </div>

            <div className="lp-atalho-stats">
              <div className="lp-stat">
                <span className="marca-canal is-whatsapp" aria-hidden>
                  <MessageCircle className="h-4 w-4" />
                </span>
                <div>
                  <strong className="num">{landingAtiva.cliques_whatsapp}</strong>
                  <span>Cliques no WhatsApp</span>
                </div>
              </div>
              <div className="lp-stat">
                <span className="marca-canal is-telegram" aria-hidden>
                  <Send className="h-4 w-4" />
                </span>
                <div>
                  <strong className="num">{landingAtiva.cliques_telegram}</strong>
                  <span>Cliques no Telegram</span>
                </div>
              </div>
            </div>

            <div className="lp-atalho-acoes">
              <Link href="/landing" className="fn-bot is-forte">
                <LayoutTemplate className="h-4 w-4" aria-hidden />
                Gerenciar em Landing Page
              </Link>
              <a href="/lp" target="_blank" rel="noreferrer" className="fn-bot">
                <ExternalLink className="h-4 w-4" aria-hidden />
                Abrir /lp
              </a>
              <button type="button" onClick={copiarLp} className="fn-bot">
                {copiado === "lp" ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                {copiado === "lp" ? "Link copiado" : "Copiar /lp"}
              </button>
            </div>
          </div>
        ) : (
          <div className="chapa lp-atalho">
            <span className="estado-desligado-selo">
              <i aria-hidden />
              Nenhuma página ativa
            </span>
            <p className="lp-atalho-desc">
              Quem abrir <strong>/lp</strong> agora vai direto para a vitrine. Crie ou ative uma página de captura para receber cliques do WhatsApp e do Telegram.
            </p>
            <div className="lp-atalho-acoes">
              <Link href="/landing" className="fn-bot is-forte">
                <LayoutTemplate className="h-4 w-4" aria-hidden />
                Criar em Landing Page
              </Link>
            </div>
          </div>
        )
      ) : (
        <form onSubmit={salvar} className="formu text-left">
          {campo("campanha", "Nome do link")}
          {campo("slug", "Final do endereço", { placeholder: "vip" })}
          {campo("nome", "Nome do grupo", { placeholder: "Ofertas de tecnologia 1" })}
          {campo("link", "Convite do grupo", { type: "url", placeholder: "https://chat.whatsapp.com/..." })}
          {campo("membros", "Quantas pessoas tem", { type: "number", min: 0 })}
          {campo("limite", "Quantas cabem", { type: "number", min: 1 })}
          <button type="submit" className="fn-bot is-forte">
            Salvar
          </button>
        </form>
      )}
    </div>
  );
}
