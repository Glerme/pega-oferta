"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { comoEstaoAsFontes } from "@/lib/coleta";
import { Download, Pause, Play, Plus } from "lucide-react";
import { Folha } from "@/components/galpao/folha";
import { Aviso } from "@/components/ui/aviso";
import { Chave } from "@/components/ui/chave";
import { ehCanalDoZap } from "@/lib/canais";
import { FONTES_GERAIS, NICHOS } from "@/lib/nichos";

interface FonteCatalogo {
  nome: string;
  url: string;
  nicho: string;
}

// Catalogo gratuito BR: mesma lista de nichos que o sistema usa para classificar e postar
const FONTES_GRATUITAS_BR: FonteCatalogo[] = [
  {
    nome: "Promobit · Ofertas do Dia",
    url: "https://www.promobit.com.br/",
    nicho: "geral",
  },
  {
    nome: "Promobit · Central de Cupons",
    url: "https://www.promobit.com.br/cupons/",
    nicho: "geral",
  },
  ...FONTES_GERAIS.map((f) => ({
    nome: f.nome,
    url: f.url,
    nicho: "geral",
  })),
  ...NICHOS.flatMap((n) =>
    n.fontes.map((f) => ({
      nome: f.nome,
      url: f.url,
      nicho: n.id,
    }))
  ),
];
const URLS_CATALOGO = new Set(FONTES_GRATUITAS_BR.map((f) => f.url.toLowerCase()));

interface Fonte {
  id: string;
  nome: string;
  tipo: string;
  url: string;
  ativa: number;
  total_coletadas: number;
  ultima_coleta: string | null;
}

interface GrupoWa {
  jid: string;
  nome: string;
  participantes: number;
  espelhando: boolean;
  souAdmin?: boolean;
}

type Paradas = ReturnType<typeof comoEstaoAsFontes>;

/** "14:30", ou "seg., 14:30" quando nao e hoje. */
function volta(iso: string) {
  const d = new Date(iso);
  if (d.getTime() <= Date.now()) return "agora";
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? hora : `${d.toLocaleDateString("pt-BR", { weekday: "short" })}, ${hora}`;
}

export default function FontesPage() {
  const [fontes, setFontes] = useState<Fonte[]>([]);
  const [paradas, setParadas] = useState<Paradas>({ sites: [], fontes: {} });
  const [buscaMin, setBuscaMin] = useState(0);
  const [buscaAtiva, setBuscaAtiva] = useState(true);
  const [waEstado, setWaEstado] = useState<string>("desconectado");
  const [grupos, setGrupos] = useState<GrupoWa[]>([]);
  const [espelhados, setEspelhados] = useState<string[]>([]);
  const [buscaGrupo, setBuscaGrupo] = useState("");
  const [salvandoEspelho, setSalvandoEspelho] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const [folha, setFolha] = useState<"" | "nova" | "awin" | "navegando">("");
  const [ativandoLote, setAtivandoLote] = useState(false);
  const [terceirosLiberadas, setTerceirosLiberadas] = useState<boolean | null>(null);
  const [cienteTerceiros, setCienteTerceiros] = useState(false);
  const [salvandoTerceiros, setSalvandoTerceiros] = useState(false);
  const [mexendo, setMexendo] = useState("");
  const [nichoCatalogo, setNichoCatalogo] = useState<string>("todos");

  // Config Awin direto na interface (zero .env!)
  const [awinPublisherId, setAwinPublisherId] = useState("");
  const [awinToken, setAwinToken] = useState("");
  const [awinConectada, setAwinConectada] = useState(false);
  const [salvandoAwin, setSalvandoAwin] = useState(false);

  // Novo feed RSS
  const [rssNome, setRssNome] = useState("");
  const [rssUrl, setRssUrl] = useState("");

  const APIS_OFICIAIS = [
    { id: "awin", nome: "Awin", logo: "/logos/magalu.png", lojas: "Magalu, KaBuM, Nike, Casas Bahia", docUrl: "https://wiki.awin.com/index.php/API_get_promotions" },
    { id: "shopee", nome: "Shopee", logo: "/logos/shopee.svg", lojas: "Ofertas e comissão extra", docUrl: "https://affiliate.shopee.com.br/" },
    { id: "amazon", nome: "Amazon", logo: "/logos/amazon.svg", lojas: "Libera depois de 3 vendas", docUrl: "https://webservices.amazon.com/paapi5/documentation/" },
    { id: "mercadolivre", nome: "Mercado Livre", logo: "/logos/mercadolivre-oficial.png", lojas: "Busca e catálogo", docUrl: "https://developers.mercadolivre.com.br/pt_br/api-docs-pt-br" },
    { id: "lomadee", nome: "Lomadee", logo: "/logos/aliexpress.svg", lojas: "Centauro, Nike, AliExpress", docUrl: "https://developer.lomadee.com/" },
  ];

  const carregar = useCallback(async () => {
    const [resF, resWa, resCfg, resTermos] = await Promise.all([
      fetch("/api/fontes"),
      fetch("/api/whatsapp/baileys").catch(() => null),
      fetch("/api/config").catch(() => null),
      fetch("/api/termos").catch(() => null),
    ]);
    if (resTermos && resTermos.ok) {
      const dt = (await resTermos.json()) as { fontes_terceiros?: boolean };
      setTerceirosLiberadas(Boolean(dt.fontes_terceiros));
    }
    const df = (await resF.json()) as { fontes: Fonte[]; paradas: Paradas; busca_min: number; auto_ativo?: boolean };
    setFontes(df.fontes || []);
    setParadas(df.paradas);
    setBuscaMin(df.busca_min);
    if (typeof df.auto_ativo === "boolean") setBuscaAtiva(df.auto_ativo);

    if (resWa && resWa.ok) {
      const dw = (await resWa.json()) as {
        estado?: string;
        numero?: string | null;
        grupos?: GrupoWa[];
        grupos_espelhados?: string[];
      };
      setWaEstado(dw.estado || "desconectado");
      setGrupos((dw.grupos || []).filter((g: GrupoWa) => !ehCanalDoZap(g.jid)));
      setEspelhados(dw.grupos_espelhados || []);
    }

    if (resCfg && resCfg.ok) {
      const dc = (await resCfg.json()) as { config?: { awin_api_token?: string } };
      if (dc.config?.awin_api_token) {
        setAwinToken(dc.config.awin_api_token);
        setAwinConectada(true);
      }
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function definirTerceiros(liberar: boolean) {
    setSalvandoTerceiros(true);
    try {
      const res = await fetch("/api/termos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "fontes_terceiros", liberar, ciente: liberar ? cienteTerceiros : undefined }),
      });
      const d = (await res.json().catch(() => ({}))) as { fontes_terceiros?: boolean; erro?: string };
      if (res.ok) {
        setTerceirosLiberadas(Boolean(d.fontes_terceiros));
        setCienteTerceiros(false);
        setAviso(liberar ? "Sites ligados." : "Sites desligados.");
      } else {
        setAviso(d.erro || "Não foi possível salvar.");
      }
    } finally {
      setSalvandoTerceiros(false);
    }
  }

  async function alternarGrupoEspelho(jid: string) {
    const proximo = espelhados.includes(jid)
      ? espelhados.filter((x) => x !== jid)
      : [...espelhados, jid];
    setEspelhados(proximo);
    setSalvandoEspelho(true);
    try {
      const res = await fetch("/api/whatsapp/baileys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "espelho", grupos: proximo }),
      });
      const d = (await res.json().catch(() => ({}))) as { importadas_historico?: number };
      setAviso(
        !proximo.includes(jid)
          ? "Parei de ler esse grupo."
          : d.importadas_historico
            ? `Lendo o grupo. ${d.importadas_historico} mensagens recentes já entraram.`
            : "Lendo o grupo."
      );
    } finally {
      setSalvandoEspelho(false);
    }
  }

  const daUrl = (url: string) => fontes.find((f) => f.url.toLowerCase() === url.toLowerCase());

  /** So quando ela falhou na ultima leitura. */
  const erroDe = (url: string) => {
    const f = daUrl(url);
    const p = f && paradas.fontes[f.id];
    return p && <span className="text-erro">{`${p.erro} Tento de novo: ${volta(p.volta_em)}.`}</span>;
  };

  async function mudarRitmo(busca_min: number) {
    const r = await fetch("/api/fontes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ busca_min }) });
    if (r.ok) setBuscaMin(busca_min);
    setAviso(r.ok ? "Salvo." : "Não consegui salvar.");
  }

  /** Liga ou desliga uma fonte. A do catalogo que ainda nao existe e criada na hora. */
  async function alternarFonte(nome: string, url: string) {
    const existente = daUrl(url);
    setMexendo(url);
    try {
      const res = existente
        ? await fetch(`/api/fontes/${encodeURIComponent(existente.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ativa: existente.ativa !== 1 }),
          })
        : await fetch("/api/fontes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nome, tipo: "rss", url, intervalo_min: 5 }),
          });
      if (!res.ok) setAviso("Não foi possível mudar essa fonte.");
      await carregar();
    } finally {
      setMexendo("");
    }
  }

  async function removerFonte(id: string) {
    await fetch(`/api/fontes/${encodeURIComponent(id)}`, { method: "DELETE" });
    setAviso("Fonte removida.");
    await carregar();
  }

  function copiarFavorito() {
    // Abre o painel (ja logado) com titulo e link prontos para revisar. Nao envia nada sozinho.
    const codigo = `javascript:(function(){window.open('${window.location.origin}/ofertas?colar='+encodeURIComponent(document.title+'\\n'+location.href),'_blank');})();`;
    navigator.clipboard
      .writeText(codigo)
      .then(() => setAviso("Copiado. Crie um favorito e cole no lugar do endereço."))
      .catch(() => setAviso("O navegador não deixou copiar."));
  }

  async function ativarTodasGratuitas() {
    setAtivandoLote(true);
    try {
      let adicionadas = 0;
      for (const item of FONTES_GRATUITAS_BR) {
        // O servidor religa a que ja existe em vez de criar outra
        if (daUrl(item.url)?.ativa !== 1) {
          await fetch("/api/fontes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nome: item.nome, tipo: "rss", url: item.url, intervalo_min: 5 }),
          });
          adicionadas++;
        }
      }
      setAviso(
        adicionadas > 0
          ? `${adicionadas} ${adicionadas === 1 ? "fonte ligada" : "fontes ligadas"}.`
          : "Já estavam todas ligadas."
      );
      await carregar();
    } finally {
      setAtivandoLote(false);
    }
  }

  async function salvarAwin(e: React.FormEvent) {
    e.preventDefault();
    if (!awinPublisherId.trim() || !awinToken.trim()) return;
    setSalvandoAwin(true);
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awin_api_token: awinToken.trim() }),
      });
      const url = `https://api.awin.com/publisher/${awinPublisherId.trim()}/promotions`;
      const jaExiste = fontes.some((f) => /api\.awin\.com\/publisher\//i.test(f.url));
      if (!jaExiste) {
        await fetch("/api/fontes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nome: "Awin · Promoções e cupons",
            tipo: "rss",
            url,
            intervalo_min: 15,
          }),
        });
      }
      setAwinConectada(true);
      setFolha("");
      setAviso("Awin ligada.");
      await carregar();
    } finally {
      setSalvandoAwin(false);
    }
  }

  /** "@canal" vira o link do canal; o resto vai como foi digitado (com https:// se faltar). */
  function urlDaFonte(valor: string) {
    const v = valor.trim();
    if (/^@[A-Za-z][A-Za-z0-9_]{3,31}$/.test(v)) return `https://t.me/${v.slice(1)}`;
    return /^https?:\/\//i.test(v) ? v : `https://${v}`;
  }

  async function adicionarRss(e: React.FormEvent) {
    e.preventDefault();
    if (!rssNome.trim() || !rssUrl.trim()) return;
    await fetch("/api/fontes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: rssNome.trim(), tipo: "rss", url: urlDaFonte(rssUrl), intervalo_min: 15 }),
    });
    setRssNome("");
    setRssUrl("");
    setFolha("");
    setAviso("Fonte ligada.");
    await carregar();
  }

  const gruposFiltrados = grupos.filter((g) =>
    g.nome.toLowerCase().includes(buscaGrupo.trim().toLowerCase())
  );

  const minhas = fontes.filter((f) => f.tipo === "rss" && !URLS_CATALOGO.has(f.url.toLowerCase()));
  const ligadas = FONTES_GRATUITAS_BR.filter((f) => daUrl(f.url)?.ativa === 1).length;
  const doNicho = FONTES_GRATUITAS_BR.filter((f) => nichoCatalogo === "todos" || f.nicho === nichoCatalogo);
  const conectado = waEstado === "conectado";

  return (
    <>
      <Aviso texto={aviso} aoFechar={() => setAviso(null)} />
      <div className="tela ft">
        <div className="tela-topo">
          <button type="button" onClick={() => setFolha("nova")} className="fn-bot is-forte">
            <Plus className="h-4 w-4" /> Site, RSS ou Telegram
          </button>
          <button type="button" onClick={() => setFolha("navegando")} className="fn-bot">
            Pegar navegando
          </button>
          {buscaMin > 0 && (
            <select value={buscaMin} onChange={(e) => mudarRitmo(Number(e.target.value))} aria-label="De quanto em quanto tempo buscar" className="campo">
              {[...new Set([5, 10, 15, 30, 60, 120, buscaMin])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {m < 60 ? `Buscar a cada ${m} min` : m === 60 ? "Buscar a cada hora" : `Buscar a cada ${m / 60} horas`}
                  </option>
                ))}
            </select>
          )}
          <button
            type="button"
            className={`fn-bot ${buscaAtiva ? "" : "is-seguro"}`}
            onClick={async () => {
              const proximo = !buscaAtiva;
              setBuscaAtiva(proximo);
              const res = await fetch("/api/fontes", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ auto_ativo: proximo }),
              });
              if (res.ok) {
                setAviso(
                  proximo
                    ? "Busca automática ligada."
                    : "Busca automática pausada: nenhuma fonte ou termo está sendo consultado. O envio automático dos grupos continua funcionando."
                );
              }
            }}
          >
            {buscaAtiva ? <Play className="h-4 w-4 text-ok" /> : <Pause className="h-4 w-4" />}
            {buscaAtiva ? "Busca automática: Ligada" : "Busca automática: Pausada"}
          </button>
        </div>
        {!buscaAtiva && (
          <div className="estado-desligado mb-4" role="status">
            <span className="estado-desligado-selo">
              <i aria-hidden /> Busca automática pausada
            </span>
            <p className="text-[13.5px] text-tinta-2">
              Nenhuma fonte, busca por termos ou vigia de preços está consultando ofertas agora. Pausar a busca não para o envio automático dos grupos que já têm fila.
            </p>
          </div>
        )}
        {paradas.sites.length > 0 && (
          <section className="ft-paradas" aria-label="Fontes paradas">
            <h2>{paradas.sites.length === 1 ? "Um site parou de responder" : `${paradas.sites.length} sites pararam de responder`}</h2>
            <ul>
              {paradas.sites.map((s) => (
                <li key={s.site}>
                  <b>{s.site}</b>
                  <span>{s.erro}</span>
                  <small className="num">{`${s.fontes === 1 ? "1 fonte parada" : `${s.fontes} fontes paradas`}. Tento de novo: ${volta(s.volta_em)}.`}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="ft-dupla">
          <section id="grupos" className="chapa">
            <h2>Grupos do WhatsApp</h2>
            {conectado && <p className="num">{espelhados.length ? `Lendo ${espelhados.length} de ${grupos.length}` : "Nenhum escolhido"}</p>}
            {!conectado ? (
            <div className="vazio">
              <p>Conecte o WhatsApp para escolher de quais grupos pegar oferta.</p>
              <Link href="/conexoes" className="fn-bot is-forte mt-5">
                Conectar WhatsApp
              </Link>
            </div>
          ) : (
            <div className="linhas">
              <input type="search" value={buscaGrupo} onChange={(e) => setBuscaGrupo(e.target.value)} placeholder="Procurar grupo" aria-label="Procurar grupo" className="campo is-inteiro" />
              <ul className="mt-2">
                {gruposFiltrados.map((g) => (
                  <li key={g.jid} className="is-junto">
                    <span className="min-w-0">
                      <b className="block truncate">{g.nome}</b>
                      <small className="num">{`${g.participantes} pessoas${g.souAdmin ? ", você é admin" : ""}`}</small>
                    </span>
                    <Chave ligada={espelhados.includes(g.jid)} rotulo={`Pegar ofertas de ${g.nome}`} disabled={salvandoEspelho} onClick={() => alternarGrupoEspelho(g.jid)} />
                  </li>
                ))}
              </ul>
              {gruposFiltrados.length === 0 && <p className="vazio">Nenhum grupo com esse nome.</p>}
            </div>
          )}
          </section>
          <section id="sites" className="chapa">
            <h2>Sites de oferta</h2>
            {terceirosLiberadas && <p className="num">{`${ligadas} de ${FONTES_GRATUITAS_BR.length} ligados`}</p>}
            <div className="linhas">
            {terceirosLiberadas === false ? (
              <>
                <p className="dica">São sites de outras pessoas, sem parceria com o pega-oferta. Só entra oferta com link da loja.</p>
                <label className="ciente">
                  <input type="checkbox" checked={cienteTerceiros} onChange={(e) => setCienteTerceiros(e.target.checked)} />
                  <span>
                    Sou responsável por respeitar os termos de uso desses sites e não reproduzir conteúdo protegido deles (
                    <Link href="/termos" className="underline underline-offset-4">
                      Termos, item 3
                    </Link>
                    ).
                  </span>
                </label>
                <button type="button" onClick={() => definirTerceiros(true)} disabled={salvandoTerceiros || !cienteTerceiros} className="fn-bot is-forte">
                  Ligar os sites
                </button>
              </>
            ) : terceirosLiberadas ? (
              <>
                <div className="lado">
                  <select value={nichoCatalogo} onChange={(e) => setNichoCatalogo(e.target.value)} aria-label="Nicho" className="campo is-inteiro">
                    <option value="todos">Todos os nichos</option>
                    <option value="geral">Gerais</option>
                    {NICHOS.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.nome}
                      </option>
                    ))}
                  </select>
                  {ligadas < FONTES_GRATUITAS_BR.length && (
                    <button type="button" disabled={ativandoLote} onClick={ativarTodasGratuitas} className="fn-bot">
                      {ativandoLote ? "Ligando" : "Ligar todos"}
                    </button>
                  )}
                </div>
                <ul>
                  {doNicho.map((item) => (
                    <li key={item.url} className="is-junto">
                      <span className="min-w-0">
                        <b>{item.nome.replace(/^.*? · /, "")}</b>
                        <small>{erroDe(item.url) ?? item.nome.split(" · ")[0]}</small>
                      </span>
                      <Chave ligada={daUrl(item.url)?.ativa === 1} rotulo={item.nome} disabled={mexendo === item.url} onClick={() => alternarFonte(item.nome, item.url)} />
                    </li>
                  ))}
                </ul>
                <div className="botoes">
                  <button type="button" onClick={() => definirTerceiros(false)} disabled={salvandoTerceiros} className="fn-bot is-perigo">
                    Desligar todos os sites
                  </button>
                </div>
              </>
            ) : null}
          </div>
          </section>
        </div>
        {minhas.length > 0 && (
          <section id="minhas" className="ft-solta">
            <h2>Minhas fontes</h2>
              <div className="linhas">
                <ul>
                  {minhas.map((f) => (
                    <li key={f.id} className="is-junto">
                      <span className="min-w-0">
                        <b className="block truncate">{f.nome}</b>
                        <small className="truncate">{erroDe(f.url) ?? f.url.replace(/^https?:\/\//, "")}</small>
                      </span>
                      <span className="linhas-fim">
                        <button type="button" onClick={() => removerFonte(f.id)} className="is-perigo">
                          Tirar
                        </button>
                        <Chave ligada={f.ativa === 1} rotulo={f.nome} disabled={mexendo === f.url} onClick={() => alternarFonte(f.nome, f.url)} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
          </section>
        )}
        <section id="lojas" className="ft-solta">
          <h2>Direto das lojas</h2>
            <div className="linhas">
              <ul>
                {APIS_OFICIAIS.map((api) => (
                  <li key={api.id} className="is-junto">
                    <span className="flex min-w-0 items-center gap-3.5">
                      <span className="balcao-foto">
                        <img src={api.logo} alt="" />
                      </span>
                      <span>
                        <b>{api.nome}</b>
                        <small>{api.lojas}</small>
                      </span>
                    </span>
                    <span className="linhas-fim">
                      {api.id === "awin" && (
                        <button type="button" onClick={() => setFolha("awin")}>
                          {awinConectada ? "Trocar chave" : "Ligar"}
                        </button>
                      )}
                      {api.id !== "awin" && <Link href={`/marcas${api.id === "lomadee" ? "" : `#${api.id}`}`}>Sua tag</Link>}
                      <a href={api.docUrl} target="_blank" rel="noreferrer">
                        Manual
                      </a>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
        </section>
      </div>

      {folha === "nova" && (
        <Folha titulo="Nova fonte" fechar={() => setFolha("")}>
          <form onSubmit={adicionarRss} className="formu">
              <label>
                Nome
                <input required value={rssNome} onChange={(e) => setRssNome(e.target.value)} placeholder="Ofertas de informática" className="campo" />
              </label>
              <label>
                Endereço do site, do RSS ou do canal
                <input required value={rssUrl} onChange={(e) => setRssUrl(e.target.value)} placeholder="https://… ou @canal" className="campo" />
              </label>
              <p className="dica">Do Telegram, só canal público. Pegar oferta de canal de outra pessoa é por sua conta e risco.</p>
              <button type="submit" className="fn-bot is-forte">
                Adicionar fonte
              </button>
            </form>
        </Folha>
      )}
      {folha === "awin" && (
        <Folha titulo={awinConectada ? "Trocar a chave da Awin" : "Ligar a Awin"} fechar={() => setFolha("")}>
          <form onSubmit={salvarAwin} className="formu">
              <label>
                Publisher ID
                <input required inputMode="numeric" value={awinPublisherId} onChange={(e) => setAwinPublisherId(e.target.value)} placeholder="1459201" className="num campo" />
              </label>
              <label>
                Chave da API
                <input required type="password" value={awinToken} onChange={(e) => setAwinToken(e.target.value)} autoComplete="off" className="campo" />
              </label>
              <p className="dica">Fica em ui.awin.com, API Credentials.</p>
              <button type="submit" disabled={salvandoAwin} className="fn-bot is-forte">
                {salvandoAwin ? "Salvando" : "Salvar"}
              </button>
            </form>
        </Folha>
      )}
      {folha === "navegando" && (
        <Folha titulo="Pegar navegando" fechar={() => setFolha("")}>
            <p>Está vendo um produto na loja? Um clique e ele cai em Ofertas com foto e a sua tag.</p>
            <div className="botoes">
              <a href="/api/extensao/download" className="fn-bot is-forte">
                <Download className="h-4 w-4" /> Extensão do Chrome
              </a>
              <button type="button" onClick={copiarFavorito} className="fn-bot">
                Copiar botão para os favoritos
              </button>
            </div>
            <h3>Instalar a extensão</h3>
            <ol className="passos">
              <li>Baixe e extraia o arquivo.</li>
              <li>
                Abra <code>chrome://extensions</code> e ligue o Modo do desenvolvedor.
              </li>
              <li>Clique em “Carregar sem compactação” e escolha a pasta extraída.</li>
            </ol>
        </Folha>
      )}
    </>
  );
}
