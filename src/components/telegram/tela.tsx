"use client";

import { useCallback, useEffect, useState } from "react";
import { Bot, Clock, MessageSquareText, Plus, Search } from "lucide-react";
import { ConversaDoGrupo, type CategoriaPersonalizada, type DominioCurto, type GrupoCadastrado } from "@/components/central-grupos";
import { TravasEnvio } from "@/components/funil/travas";
import { Avatar } from "@/components/conversas/pecas";
import { EditorMensagemOferta } from "@/components/editor-mensagem-oferta";
import { pedir } from "@/components/funil/comum";
import { Balcao, useAssunto } from "@/components/galpao/balcao";
import { Aviso } from "@/components/ui/aviso";
import { Chave } from "@/components/ui/chave";
import type { BotTelegram, CanalTelegram, RegrasTelegram } from "@/lib/telegram";

interface Estado {
  bots: BotTelegram[];
  regras: RegrasTelegram;
  texto_whatsapp: string;
}
interface Grupos {
  grupos: GrupoCadastrado[];
  nichos: Array<{ id: string; nome: string }>;
  categorias_personalizadas?: CategoriaPersonalizada[];
}

const FIXOS = { novo: "Adicionar canal", regras: "Horário e limites", texto: "Texto do Telegram", bots: "Bots" };

export function TelaTelegram() {
  const [escolhido, abrir] = useAssunto();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [{ grupos, nichos, categorias_personalizadas: categorias }, setGrupos] = useState<Grupos>({ grupos: [], nichos: [] });
  const [dominios, setDominios] = useState<DominioCurto[]>([]);
  const [modoTeste, setModoTeste] = useState(false);
  const [travas, setTravas] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const avisar = useCallback((texto: string, ok = true) => setAviso({ ok, texto }), []);

  const carregar = useCallback(async () => {
    const [t, g, c, d] = await Promise.all([
      pedir("/api/telegram", "GET"),
      pedir("/api/grupos?canal=telegram", "GET"),
      pedir("/api/config", "GET"),
      pedir("/api/dominios", "GET"),
    ]);
    if (!t.bots) return avisar(String(t.erro || "Não consegui abrir o Telegram."), false);
    setEstado(t as unknown as Estado);
    if (g.grupos) setGrupos(g as unknown as Grupos);
    if (Array.isArray(d.dominios)) setDominios(d.dominios as DominioCurto[]);
    setModoTeste(Boolean((c.config as { modo_teste?: boolean } | undefined)?.modo_teste));
  }, [avisar]);

  useEffect(() => {
    carregar();
    const id = window.setInterval(() => document.visibilityState === "visible" && carregar(), 15_000);
    return () => window.clearInterval(id);
  }, [carregar]);

  /** Uma acao da API do Telegram. Devolve a resposta, ou null depois de avisar o erro. */
  async function fazer(corpo: Record<string, unknown>, sucesso = "") {
    const r = await pedir("/api/telegram", "POST", corpo);
    if (r.erro) {
      avisar(String(r.erro), false);
      return null;
    }
    if (r.bots) setEstado(r as unknown as Estado);
    if (sucesso) avisar(sucesso);
    return r;
  }

  if (!estado) return <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok} aoFechar={() => setAviso(null)} />;

  const atual = grupos.find((g) => g.jid === escolhido) ?? grupos[0];
  const aberto = escolhido in FIXOS ? escolhido : (atual?.jid ?? "novo");
  const semBot = estado.bots.length === 0;

  return (
    <>
      <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok} aoFechar={() => setAviso(null)} />
      {semBot ? (
        <div className="tela">
          <section className="rd-ligar">
            <h2>Ligue o seu bot</h2>
            <ol className="passos !mb-8">
              <li>
                <span>
                  No Telegram, abra o <b>@BotFather</b>, mande <code>/newbot</code> e escolha um nome.
                </span>
              </li>
              <li>
                <span>Ele responde com o token. Cole aqui.</span>
              </li>
              <li>
                <span>No seu canal, ponha o bot como administrador, com permissão de postar.</span>
              </li>
            </ol>
            <FormBot ligar={async (token) => Boolean(await fazer({ acao: "ligar", token }, "Bot ligado."))} />
          </section>
        </div>
      ) : (
        <div className="tg">
          <Balcao
            nome="Canais do Telegram"
            assuntos={[
              ...grupos.map((g) => ({
                id: g.jid,
                nome: g.nome,
                agora: (
                  <>
                    {g.modo === "auto" ? <span className="text-ok">Automático</span> : "Manual"}
                    {`, ${g.postadas_hoje} hoje`}
                  </>
                ),
                figura: <Avatar nome={g.nome} tamanho={46} />,
                conta: g.na_fila,
              })),
              { id: "regras", nome: FIXOS.regras, icone: Clock, agora: `Das ${estado.regras.horario_inicio} às ${estado.regras.horario_fim}` },
              { id: "texto", nome: FIXOS.texto, icone: MessageSquareText, agora: estado.regras.texto ? "Próprio" : "O mesmo do WhatsApp" },
              { id: "bots", nome: FIXOS.bots, icone: Bot, agora: estado.bots.map((b) => (b.usuario ? `@${b.usuario}` : b.nome)).join(", ") },
            ]}
            aberto={aberto}
            escolhido={escolhido}
            abrir={abrir}
            titulo={aberto === "novo" ? FIXOS.novo : undefined}
            solto={!(aberto in FIXOS)}
            largo={aberto === "texto"}
            topo={
              <button type="button" onClick={() => abrir("novo")} className="fn-bot is-forte flex-1 justify-center">
                <Plus className="h-4 w-4" /> Adicionar canal
              </button>
            }
          >
            {aberto === "novo" ? (
              <NovoCanal
                bots={estado.bots}
                fazer={fazer}
                aoAdicionar={async (jid) => {
                  await carregar();
                  abrir(jid);
                }}
              />
            ) : aberto === "regras" ? (
              <div className="space-y-5">
                <div className="estado-desligado">
                  <p className="text-sm font-semibold text-tinta">Horário e limites únicos para todos os canais</p>
                  <p className="mt-1 text-sm text-tinta-2">
                    O limite diário único soma WhatsApp, Telegram e Redes juntos. O horário, o intervalo entre envios e o revezamento entre grupos valem para todos os canais.
                  </p>
                  <div className="mt-3">
                    <button type="button" onClick={() => setTravas(true)} className="fn-bot is-forte">
                      Abrir Horário e limites
                    </button>
                  </div>
                </div>
                <Regras regras={estado.regras} salvar={(regras) => fazer({ acao: "regras", regras }, "Salvo.")} />
              </div>
            ) : aberto === "texto" ? (
              <Texto estado={estado} salvar={(texto) => fazer({ acao: "regras", regras: { texto } }, "Salvo.")} />
            ) : aberto === "bots" ? (
              <Bots
                bots={estado.bots}
                ligar={async (token) => Boolean(await fazer({ acao: "ligar", token }, "Bot ligado."))}
                desligar={async (bot) => {
                  await fazer({ acao: "desligar", bot }, "Bot desligado.");
                  await carregar();
                }}
              />
            ) : (
              atual && (
                <ConversaDoGrupo
                  key={atual.jid}
                  grupo={atual}
                  nome={atual.nome}
                  nichos={nichos}
                  categorias={categorias || []}
                  dominios={dominios}
                  numerosDoGrupo={[]}
                  conectado
                  modoTeste={modoTeste}
                  aoMudar={carregar}
                  aoAvisar={(texto, tipo = "ok") => avisar(texto, tipo === "ok")}
                  aoTirar={async () => {
                    await fetch(`/api/grupos?jid=${encodeURIComponent(atual.jid)}`, { method: "DELETE" });
                    abrir("");
                    await carregar();
                  }}
                />
              )
            )}
          </Balcao>
          {travas && (
            <TravasEnvio
              aoFechar={() => setTravas(false)}
              aoSalvar={() => {
                setTravas(false);
                carregar();
              }}
              avisar={(texto, ok = true) => avisar(texto, ok)}
            />
          )}
        </div>
      )}
    </>
  );
}

function FormBot({ ligar }: { ligar: (token: string) => Promise<boolean> }) {
  const [token, setToken] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <form
      className="formu"
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        if (await ligar(token)) setToken("");
        setOcupado(false);
      }}
    >
      <label>
        Token do bot
        <input required type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" placeholder="123456789:AA…" className="campo" />
      </label>
      <button type="submit" disabled={ocupado} className="fn-bot is-forte">
        {ocupado ? "Ligando" : "Ligar bot"}
      </button>
    </form>
  );
}

function NovoCanal({ bots, fazer, aoAdicionar }: { bots: BotTelegram[]; fazer: (corpo: Record<string, unknown>) => Promise<Record<string, unknown> | null>; aoAdicionar: (jid: string) => Promise<void> }) {
  const [bot, setBot] = useState(bots[0].id);
  const [canal, setCanal] = useState("");
  const [achados, setAchados] = useState<CanalTelegram[] | null>(null);
  const [ocupado, setOcupado] = useState("");
  const usuario = bots.find((b) => b.id === bot)?.usuario;

  async function adicionar(qual: string) {
    setOcupado(qual);
    const r = await fazer({ acao: "adicionar", bot, canal: qual });
    setOcupado("");
    if (r) await aoAdicionar((r.grupo as GrupoCadastrado).jid);
  }

  return (
    <div className="linhas">
      <p className="dica">Antes, ponha {usuario ? <b>@{usuario}</b> : "o bot"} como administrador do canal, com permissão de postar.</p>
      {bots.length > 1 && (
        <select value={bot} onChange={(e) => setBot(e.target.value)} aria-label="Bot" className="campo is-inteiro">
          {bots.map((b) => (
            <option key={b.id} value={b.id}>
              {b.nome}
            </option>
          ))}
        </select>
      )}
      <form
        className="lado"
        onSubmit={(e) => {
          e.preventDefault();
          adicionar(canal);
        }}
      >
        <input required value={canal} onChange={(e) => setCanal(e.target.value)} placeholder="@seucanal ou t.me/seucanal" aria-label="Canal ou grupo" className="campo is-inteiro" />
        <button type="submit" disabled={Boolean(ocupado)} className="fn-bot is-forte">
          Adicionar
        </button>
      </form>
      <h3>Canal privado</h3>
      <p className="dica">Ele aparece aqui se o bot entrou nas últimas 24 horas.</p>
      <div className="botoes">
        <button
          type="button"
          className="fn-bot"
          disabled={Boolean(ocupado)}
          onClick={async () => {
            setOcupado("procurar");
            const r = await fazer({ acao: "procurar", bot });
            setAchados(r ? ((r.canais as CanalTelegram[]) ?? []) : null);
            setOcupado("");
          }}
        >
          <Search className="h-4 w-4" /> {ocupado === "procurar" ? "Procurando" : "Procurar"}
        </button>
      </div>
      {achados && (
        <ul>
          {achados.map((c) => (
            <li key={c.id} className="is-junto">
              <span className="flex min-w-0 items-center gap-3.5">
                <Avatar nome={c.nome} tamanho={46} />
                <b className="truncate">{c.nome}</b>
              </span>
              <button type="button" disabled={Boolean(ocupado)} onClick={() => adicionar(c.id)} className="fn-bot">
                Adicionar
              </button>
            </li>
          ))}
        </ul>
      )}
      {achados?.length === 0 && <p className="balcao-vazio">Nenhum canal novo. Tire o bot do canal, ponha de novo e procure outra vez.</p>}
    </div>
  );
}

function Regras({ regras, salvar }: { regras: RegrasTelegram; salvar: (r: Partial<RegrasTelegram>) => Promise<unknown> }) {
  const [f, setF] = useState(regras);
  const [salvando, setSalvando] = useState(false);
  return (
    <form
      className="linhas"
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        await salvar({ horario_inicio: f.horario_inicio, horario_fim: f.horario_fim, limite_dia: f.limite_dia });
        setSalvando(false);
      }}
    >
      <ul>
        <li>
          <span>Começa às</span>
          <input type="time" required aria-label="Começa às" value={f.horario_inicio} onChange={(e) => setF({ ...f, horario_inicio: e.target.value })} className="num campo" />
        </li>
        <li>
          <span>Para às</span>
          <input type="time" required aria-label="Para às" value={f.horario_fim} onChange={(e) => setF({ ...f, horario_fim: e.target.value })} className="num campo" />
        </li>
        <li>
          <span>Posts por dia em cada canal</span>
          <input type="number" min={0} max={500} inputMode="numeric" placeholder="livre" aria-label="Posts por dia em cada canal" value={f.limite_dia || ""} onChange={(e) => setF({ ...f, limite_dia: Math.max(0, Number(e.target.value) || 0) })} className="num campo" />
        </li>
      </ul>
      <div className="botoes">
        <button type="submit" disabled={salvando} className="fn-bot is-forte">
          {salvando ? "Salvando" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

function Texto({ estado, salvar }: { estado: Estado; salvar: (texto: string) => Promise<unknown> }) {
  const [proprio, setProprio] = useState(Boolean(estado.regras.texto));
  return (
    <>
      <label className="tg-proprio">
        Usar um texto só do Telegram
        <Chave
          ligada={proprio}
          rotulo="Usar um texto só do Telegram"
          onClick={() => {
            setProprio(!proprio);
            if (proprio && estado.regras.texto) salvar("");
          }}
        />
      </label>
      {proprio && <EditorMensagemOferta marcaNome="" telegram templateInicial={estado.regras.texto || estado.texto_whatsapp} salvar={salvar} />}
    </>
  );
}

function Bots({ bots, ligar, desligar }: { bots: BotTelegram[]; ligar: (token: string) => Promise<boolean>; desligar: (id: string) => Promise<void> }) {
  const [confirmar, setConfirmar] = useState("");
  return (
    <div className="linhas">
      <ul>
        {bots.map((b) => (
          <li key={b.id} className="is-junto">
            <span className="min-w-0">
              <b className="block truncate">{b.nome}</b>
              {b.usuario && <small>@{b.usuario}</small>}
            </span>
            <button type="button" className="fn-bot is-perigo" onClick={() => (confirmar === b.id ? desligar(b.id) : setConfirmar(b.id))}>
              {confirmar === b.id ? "Os canais dele saem daqui. Desligar?" : "Desligar"}
            </button>
          </li>
        ))}
      </ul>
      <h3>Outro bot</h3>
      <FormBot ligar={ligar} />
    </div>
  );
}
