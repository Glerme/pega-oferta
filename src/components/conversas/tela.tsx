"use client";

import { Archive, ArchiveRestore, ArrowLeft, MailOpen, MessageSquareDot, Pin, PinOff, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { pedir } from "@/components/funil/comum";
import { Gaveta } from "@/components/ui/gaveta";
import type { Mensagem, NaLista, TelaConversas as Dados } from "@/lib/conversas";
import { CenaConversas } from "./cena";
import { Escrever } from "./escrever";
import { fotoParaMandar, linksDeLoja, meusLinks } from "./links";
import { FichaContato } from "./ficha";
import { Mensagens } from "./mensagens";
import { MenuSolto, useMenu } from "./menu-solto";
import { Avatar, EmLinha, FAZENDO, fazendo, hora, mesmoDia, nomeDe, telefoneLegivel, textoPresenca, Tique, Verificado } from "./pecas";
import { ComCaminho } from "@/components/ui/com-caminho";

const PASSO = 80;
const MAX_ARQUIVOS = 10;
const MAX_MB = 20;

export function TelaConversas({ inicial, telefone, nome, whatsapp, ia }: { inicial: string; telefone: string; nome: string; whatsapp: boolean; ia: boolean }) {
  const [d, setD] = useState<Dados | null>(null);
  const [id, setId] = useState(inicial);
  const [busca, setBusca] = useState("");
  const [arquivadas, setArquivadas] = useState(false);
  const [limite, setLimite] = useState(PASSO);
  const [aviso, setAviso] = useState<{ texto: string; ok: boolean } | null>(null);
  const [citando, setCitando] = useState<Mensagem | null>(null);
  const [editando, setEditando] = useState<Mensagem | null>(null);
  const [apagando, setApagando] = useState<Mensagem | null>(null);
  const [levando, setLevando] = useState<Mensagem | null>(null);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [solta, setSolta] = useState(false);
  const [ficha, setFicha] = useState(false);
  const [nova, setNova] = useState(false);
  const [desligar, setDesligar] = useState(false);
  const [caixa, setCaixa] = useState(0);
  const [, tic] = useState(0);
  const versao = useRef("");
  const vez = useRef(0);
  const rascunhos = useRef(new Map<string, string>());

  const avisar = useCallback((texto: string, ok = true) => setAviso({ texto, ok }), []);
  const largar = useCallback(() => {
    setCitando(null);
    setEditando(null);
  }, []);

  const carregar = useCallback(async () => {
    const esta = ++vez.current;
    const r = await pedir(`/api/conversas?${new URLSearchParams({ q: busca.trim(), arquivadas: arquivadas ? "1" : "", id, limite: String(limite) })}`, "GET");
    if (esta !== vez.current) return;
    if (!r.lista) return avisar(String(r.erro || "Não consegui abrir as conversas."), false);
    const chave = `${r.versao}|${busca}|${arquivadas}|${id}|${limite}`;
    if (r.versao && versao.current === chave) return;
    versao.current = chave;
    setD(r as unknown as Dados);
  }, [busca, arquivadas, id, limite, avisar]);
  useEffect(() => {
    const espera = setTimeout(carregar, busca ? 250 : 0);
    const t = setInterval(() => document.visibilityState === "visible" && carregar(), 2_500);
    return () => {
      clearTimeout(espera);
      clearInterval(t);
    };
  }, [carregar, busca]);
  // "digitando" vence sozinho, mesmo sem noticia nova
  useEffect(() => {
    const t = setInterval(() => tic((n) => n + 1), 5_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.ok ? 3_500 : 12_000);
    return () => clearTimeout(t);
  }, [aviso]);

  const abrir = useCallback(
    (novo: string) => {
      setId(novo);
      setLimite(PASSO);
      setArquivos([]);
      setFicha(false);
      largar();
      window.history.replaceState(null, "", novo ? `/conversas?id=${encodeURIComponent(novo)}` : "/conversas");
    },
    [largar]
  );

  const agirEm = useCallback(
    async (alvo: string, acao: string, corpo: Record<string, unknown> = {}, feito = "") => {
      const r = await pedir("/api/conversas", "POST", { acao, id: alvo, ...corpo });
      if (!r.ok) avisar(String(r.erro || "Não deu certo. Tente de novo."), false);
      else if (feito) avisar(feito);
      await carregar();
      return Boolean(r.ok);
    },
    [avisar, carregar]
  );
  const agir = useCallback((acao: string, corpo?: Record<string, unknown>, feito?: string) => agirEm(id, acao, corpo, feito), [agirEm, id]);

  /** Poe na caixa uma oferta ou o link de um grupo, para a pessoa ler e mandar. */
  const por = useCallback(
    async (acao: "preparar" | "link_grupo", corpo: Record<string, unknown>) => {
      const r = await pedir("/api/conversas", "POST", { acao, ...corpo });
      if (!r.texto) {
        avisar(String(r.erro || "Não deu certo. Tente de novo."), false);
        return false;
      }
      const ja = (rascunhos.current.get(id) || "").trim();
      rascunhos.current.set(id, [ja, r.texto].filter(Boolean).join("\n\n"));
      for (const l of linksDeLoja(String(r.texto))) meusLinks.add(l);
      setEditando(null);
      setArquivos(typeof r.foto === "string" && r.foto ? await fotoParaMandar(r.foto).then((f) => [f], () => []) : []);
      setCaixa((n) => n + 1);
      return true;
    },
    [avisar, id]
  );
  const porOferta = useCallback((oferta: string) => por("preparar", { oferta }), [por]);

  // Veio de Pedidos: abre a conversa com aquele numero
  const chamar = useCallback(
    async (fone: string, quem: string) => {
      const r = await pedir("/api/conversas", "POST", { acao: "abrir", telefone: fone, nome: quem });
      if (r.id) abrir(String(r.id));
      else avisar(String(r.erro || "Não consegui abrir essa conversa."), false);
      return Boolean(r.id);
    },
    [abrir, avisar]
  );
  const veio = useRef(false);
  useEffect(() => {
    if (!telefone || !d?.ligada || veio.current) return;
    veio.current = true;
    chamar(telefone, nome);
  }, [telefone, nome, d?.ligada, chamar]);

  const aberta = d?.aberta?.conversa.id === id ? d.aberta : null;
  const existe = Boolean(aberta);
  const ultimaDela = aberta?.mensagens.findLast((m) => !m.minha)?.id || "";
  const naoLidas = aberta?.conversa.nao_lidas || 0;
  // Com a conversa na sua frente, ela conta como lida
  useEffect(() => {
    if (!existe) return;
    const ler = () => document.visibilityState === "visible" && void pedir("/api/conversas", "POST", { acao: "lida", id });
    ler();
    document.addEventListener("visibilitychange", ler);
    return () => document.removeEventListener("visibilitychange", ler);
  }, [existe, id, ultimaDela, naoLidas]);
  useEffect(() => {
    if (!existe || !whatsapp) return;
    const ver = () => document.visibilityState === "visible" && void pedir("/api/conversas", "POST", { acao: "ver", id });
    ver();
    const t = setInterval(ver, 40_000);
    return () => clearInterval(t);
  }, [existe, id, whatsapp]);

  // Abre no fim; mensagem nova so puxa quem ja estava no fim; "ver antigas" nao pula
  const rola = useRef<HTMLDivElement>(null);
  const antes = useRef({ id: "", altura: 0, primeira: "", noFim: true });
  const primeira = aberta?.mensagens[0]?.id || "";
  const ultima = aberta?.mensagens.at(-1)?.id || "";
  const digita = fazendo(aberta?.presenca);
  useLayoutEffect(() => {
    const el = rola.current;
    if (!el || !existe) return;
    const a = antes.current;
    if (a.id === id && a.primeira !== primeira && !a.noFim) el.scrollTop += el.scrollHeight - a.altura;
    else if (a.id !== id || a.noFim) el.scrollTop = el.scrollHeight;
    antes.current = { ...a, id, primeira, altura: el.scrollHeight, noFim: a.id !== id || a.noFim };
  }, [existe, id, primeira, ultima, digita]);

  function porArquivos(fs: File[]) {
    const bons = fs.filter((f) => f.size && f.size <= MAX_MB * 1_000_000);
    setArquivos(bons.slice(0, MAX_ARQUIVOS));
    setEditando(null);
    if (bons.length < fs.length) avisar(`Cada arquivo pode ter até ${MAX_MB} MB.`, false);
    else if (bons.length > MAX_ARQUIVOS) avisar(`Vão os ${MAX_ARQUIVOS} primeiros. Mande o resto depois.`, false);
  }

  if (!d)
    return (
      <div className="cv">
        <CenaConversas lista={[]} ligado={whatsapp} chamando={false} />
        <div className="balcao">{aviso && <p className="balcao-erro"><ComCaminho texto={aviso.texto} /></p>}</div>
      </div>
    );
  if (!d.ligada)
    return (
      <div className="cv">
        <CenaConversas lista={[]} ligado={whatsapp} chamando={false} />
        <div className="balcao is-so"><div className="cv-ligar">
          <span className="estado-desligado-selo mb-3 inline-flex">Desligado por padrão · Seguro</span>
          <p>Responda quem te chama no WhatsApp sem sair daqui: foto, áudio, reação e quem está digitando. Enquanto estiver desligado, mensagens privadas nem chegam ao painel.</p>
          <button type="button" className="fn-bot is-forte" onClick={() => agirEm("", "ligar")}>
            Ligar as conversas
          </button>
          {d.lista.length > 0 && (
            <button type="button" className="fn-bot" onClick={() => agirEm("", "desligar", { apagar: true }, "Tudo apagado.")}>
              Apagar o que ficou guardado
            </button>
          )}
        </div></div>
        {aviso && <p role="status" className={`qb-aviso ${aviso.ok ? "" : "is-erro"}`}><ComCaminho texto={aviso.texto} /></p>}
      </div>
    );

  const c = aberta?.conversa;
  const presenca = textoPresenca(aberta?.presenca);
  const temArquivo = (e: React.DragEvent) => Boolean(c) && e.dataTransfer.types.includes("Files");
  return (
    <div className={`cv ${id ? "is-aberta" : ""}`}>
      <CenaConversas lista={busca || arquivadas ? null : d.lista} ligado={whatsapp} chamando={d.lista.some((l) => l.nao_lidas > 0 || fazendo(d.presencas[l.id]))} />
      <div className="balcao">
        <aside className="balcao-lista" aria-label="Lista de conversas">
          {(!whatsapp || d.modo_teste) && <p className="cv-falta">{!whatsapp ? <Link href="/conexoes">O WhatsApp está desligado. Ligar</Link> : "Modo teste ligado: você lê, mas nada sai"}</p>}
          <div className="flex items-center gap-2 p-3">
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-rebaixo px-4 focus-within:shadow-[0_0_0_2px_var(--foco)]">
              <Search className="h-4 w-4 shrink-0" aria-hidden />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, número ou assunto" aria-label="Buscar nas conversas" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-tinta-2" />
              {busca && (
                <button type="button" onClick={() => setBusca("")} aria-label="Limpar busca">
                  <X className="h-4 w-4" />
                </button>
              )}
            </label>
            <button type="button" onClick={() => setNova(true)} aria-label="Nova conversa" title="Nova conversa" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--wa-verde)] text-[var(--wa-verde-texto)]">
              <Plus className="h-5 w-5" />
            </button>
          </div>
          <ul className="rolagem-wa min-h-0 flex-1 overflow-y-auto">
            {(arquivadas || d.arquivadas > 0) && !busca && (
              <li>
                <button type="button" onClick={() => setArquivadas((a) => !a)} className="flex w-full items-center gap-3 px-5 py-3 text-[15.5px] font-semibold hover:bg-[var(--wa-hover)]">
                  {arquivadas ? <ArrowLeft className="h-5 w-5" /> : <Archive className="h-5 w-5" />} {arquivadas ? "Voltar" : `Arquivadas (${d.arquivadas})`}
                </button>
              </li>
            )}
            {d.lista.map((l) => (
              <Linha key={l.id} l={l} aberta={l.id === id} fazendo={fazendo(d.presencas[l.id])} abrir={() => abrir(l.id)} marcar={(m) => { if (m.nao_lida && l.id === id) abrir(""); agirEm(l.id, "marcar", m); }} />
            ))}
            {d.lista.length === 0 && <li className="px-6 py-14 text-center text-[16px] text-tinta-2">{busca ? "Nada com esse nome ou assunto." : arquivadas ? "Nenhuma arquivada." : "Quem te chamar no WhatsApp aparece aqui."}</li>}
          </ul>
          <button type="button" onClick={() => setDesligar(true)} className="border-t border-linha py-3 text-[15px] font-semibold hover:bg-[var(--wa-hover)]">
            Desligar as conversas
          </button>
        </aside>

        <section
          className="balcao-aberta cv-aberta"
          aria-label={c ? `Conversa com ${nomeDe(c)}` : "Conversa"}
          onDragOver={(e) => { if (temArquivo(e)) { e.preventDefault(); setSolta(true); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSolta(false); }}
          onDrop={(e) => { if (temArquivo(e)) { e.preventDefault(); setSolta(false); porArquivos([...e.dataTransfer.files]); } }}
        >
          {c && aberta ? (
            <>
              <header className="flex items-center gap-1 border-b border-linha bg-superficie px-2 py-2 sm:px-3">
                <button type="button" onClick={() => abrir("")} aria-label="Voltar para a lista" className="grid h-11 w-11 place-items-center rounded-full hover:bg-rebaixo lg:hidden">
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <button type="button" onClick={() => setFicha(true)} aria-haspopup="dialog" aria-label={`Ver dados de ${nomeDe(c)}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1.5 py-1 text-left hover:bg-rebaixo">
                  <Avatar nome={nomeDe(c)} foto={c.foto} tamanho={46} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[17px] font-semibold">
                      <span className="truncate">{nomeDe(c)}</span>
                      {Boolean(c.verificado) && <Verificado />}
                    </span>
                    <span role="status" className={`block truncate text-[14.5px] ${presenca && aberta.presenca?.estado ? "font-semibold text-[var(--wa-ok)]" : "text-tinta-2"}`}>
                      {presenca || (c.bloqueada ? "bloqueada" : [telefoneLegivel(c.telefone), c.comercial && "conta comercial"].filter(Boolean).join(", "))}
                    </span>
                  </span>
                </button>
              </header>
              <div
                ref={rola}
                className="rolagem-wa min-h-0 flex-1 overflow-y-auto bg-[var(--wa-fundo)] px-3 py-4 sm:px-6"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  antes.current.noFim = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
                  antes.current.altura = el.scrollHeight;
                }}
                onLoadCapture={() => { if (antes.current.noFim && rola.current) rola.current.scrollTop = rola.current.scrollHeight; }}
              >
                {aberta.mais && (
                  <button type="button" onClick={() => { antes.current.noFim = false; setLimite((l) => l + 200); }} className="mx-auto block rounded-full bg-[var(--wa-selo)] px-4 py-2 text-[14.5px] font-semibold text-[var(--wa-selo-texto)]">
                    Ver mais antigas
                  </button>
                )}
                <Mensagens
                  itens={aberta.mensagens}
                  nome={nomeDe(c)}
                  presenca={aberta.presenca}
                  agir={agir}
                  avisar={avisar}
                  citar={(m) => { setEditando(null); setCitando(m); }}
                  editar={(m) => { setCitando(null); setArquivos([]); setEditando(m); }}
                  apagar={setApagando}
                  encaminhar={setLevando}
                />
              </div>
              <Escrever key={`${id}-${caixa}`} id={id} nome={nomeDe(c)} ia={ia} citando={citando} editando={editando} arquivos={arquivos} porArquivos={porArquivos} por={por} foco={caixa > 0} largar={largar} agir={agir} avisar={avisar} rascunhos={rascunhos.current} />
              {solta && <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-2xl border-2 border-dashed border-[var(--wa-verde)] bg-superficie/95 text-[22px] font-semibold">Solte para mandar</div>}
            </>
          ) : (
            <p className="m-auto p-8 text-center text-[17px] text-tinta-2">Escolha uma conversa</p>
          )}
        </section>
      </div>

      {ficha && aberta && (
        <FichaContato
          aberta={aberta}
          fechar={() => setFicha(false)}
          agir={agir}
          avisar={avisar}
          porOferta={porOferta}
          aoApagar={async () => { const alvo = id; abrir(""); await agirEm(alvo, "apagar_conversa", {}, "Conversa apagada daqui."); }}
        />
      )}
      {apagando && (
        <Pergunta titulo="Apagar a mensagem?" fechar={() => setApagando(null)}>
          {apagando.minha && Date.now() - Date.parse(apagando.em) < 48 * 3600_000 && (
            <button type="button" className="fn-bot is-forte" onClick={() => { agir("apagar", { mensagem: apagando.id }, "Apagada para todos."); setApagando(null); }}>
              Apagar para todos
            </button>
          )}
          <button type="button" className="fn-bot" onClick={() => { agir("apagar_daqui", { mensagem: apagando.id }, "Apagada daqui."); setApagando(null); }}>
            Apagar só daqui
          </button>
        </Pergunta>
      )}
      {desligar && (
        <Pergunta titulo="Desligar as conversas?" fechar={() => setDesligar(false)}>
          <button type="button" className="fn-bot" onClick={() => { setDesligar(false); abrir(""); agirEm("", "desligar"); }}>
            Desligar e guardar
          </button>
          <button type="button" className="fn-bot is-forte" onClick={() => { setDesligar(false); abrir(""); agirEm("", "desligar", { apagar: true }); }}>
            Desligar e apagar tudo daqui
          </button>
        </Pergunta>
      )}
      {levando && <Encaminhar m={levando} lista={d.lista} de={id} fechar={() => setLevando(null)} agir={agir} />}
      <Gaveta aberta={nova} aoFechar={() => setNova(false)} titulo="Nova conversa">
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (await chamar(String(f.get("telefone")), String(f.get("nome")))) setNova(false);
          }}
        >
          <label className="grid gap-1.5 text-[15px] font-semibold">
            WhatsApp com DDD
            <input name="telefone" type="tel" required autoFocus placeholder="(11) 99999-8888" className="campo num" />
          </label>
          <label className="grid gap-1.5 text-[15px] font-semibold">
            Nome
            <input name="nome" className="campo" />
          </label>
          <button type="submit" className="fn-bot is-forte justify-center">Abrir conversa</button>
        </form>
      </Gaveta>
      {aviso && <p role="status" className={`qb-aviso ${aviso.ok ? "" : "is-erro"}`}><ComCaminho texto={aviso.texto} /></p>}
    </div>
  );
}

function Linha({ l, aberta, fazendo: f, abrir, marcar }: { l: NaLista; aberta: boolean; fazendo: "digitando" | "gravando" | null; abrir: () => void; marcar: (m: Record<string, boolean>) => void }) {
  const menu = useMenu();
  const nome = nomeDe(l);
  const nova = l.nao_lidas > 0;
  return (
    <li className="group relative" onContextMenu={(e) => { e.preventDefault(); menu.abrir(e.clientX, e.clientY); }}>
      <button type="button" onClick={abrir} aria-current={aberta ? "true" : undefined} className={`flex w-full items-center gap-3 px-4 text-left ${aberta ? "bg-[var(--wa-selecionado)]" : "hover:bg-[var(--wa-hover)]"}`}>
        <Avatar nome={nome} foto={l.foto} tamanho={52} />
        <span className="min-w-0 flex-1 border-b border-linha py-3.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className={`truncate text-[16.5px] ${nova ? "font-bold" : "font-semibold"}`}>{nome}</span>
              {Boolean(l.verificado) && <Verificado />}
            </span>
            <span className={`num shrink-0 text-[14px] ${nova ? "font-semibold text-[var(--wa-ok)]" : "text-tinta-2"}`}>{mesmoDia(l.ultima_em, Date.now()) ? hora(l.ultima_em) : new Date(l.ultima_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[15px]">
            {f ? (
              <span className="flex-1 truncate font-semibold text-[var(--wa-ok)]">{FAZENDO[f]}</span>
            ) : (
              <>
                {l.previa?.minha && !l.previa.apagada ? <Tique entrega={l.previa.entrega} /> : null}
                <span className={`min-w-0 flex-1 truncate ${nova ? "" : "text-tinta-2"}`}>{l.previa && <EmLinha m={l.previa} />}</span>
              </>
            )}
            {Boolean(l.fixada) && <Pin className="h-4 w-4 shrink-0 text-tinta-2" aria-label="Fixada" />}
            {nova && <b className="num grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-[var(--wa-verde)] px-1.5 text-[13.5px] text-[var(--wa-verde-texto)]" aria-label={`${l.nao_lidas} não lidas`}>{l.nao_lidas}</b>}
          </span>
        </span>
      </button>
      {menu.botao(`Opções de ${nome}`, "wa-opcoes absolute bottom-3 right-3 bg-superficie opacity-0 shadow-sm focus-visible:opacity-100 group-hover:opacity-100")}
      {menu.em && (
        <MenuSolto
          rotulo={`Opções de ${nome}`}
          {...menu.em}
          fechar={menu.fechar}
          itens={[
            !l.arquivada && { nome: l.fixada ? "Desafixar" : "Fixar no topo", Icone: l.fixada ? PinOff : Pin, fazer: () => marcar({ fixada: !l.fixada }) },
            { nome: nova ? "Marcar como lida" : "Marcar como não lida", Icone: nova ? MailOpen : MessageSquareDot, fazer: () => marcar({ nao_lida: !nova }) },
            { nome: l.arquivada ? "Desarquivar" : "Arquivar", Icone: l.arquivada ? ArchiveRestore : Archive, fazer: () => marcar({ arquivada: !l.arquivada }) },
          ]}
        />
      )}
    </li>
  );
}

function Pergunta({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("keydown", esc);
      antes?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button type="button" tabIndex={-1} aria-label="Fechar" onClick={fechar} className="absolute inset-0 bg-black/50" />
      <div ref={ref} tabIndex={-1} role="alertdialog" aria-modal="true" aria-label={titulo} className="cv-pergunta">
        <h2>{titulo}</h2>
        {children}
        <button type="button" className="h-11 text-[15.5px] font-semibold underline underline-offset-4" onClick={fechar}>
          Cancelar
        </button>
      </div>
    </div>,
    document.body
  );
}

function Encaminhar({ m, lista, de, fechar, agir }: { m: Mensagem; lista: NaLista[]; de: string; fechar: () => void; agir: (acao: string, corpo?: Record<string, unknown>, feito?: string) => Promise<boolean> }) {
  const [para, setPara] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  return (
    <Gaveta aberta aoFechar={fechar} titulo="Encaminhar para">
      <ul>
        {lista.filter((l) => l.id !== de).map((l) => {
          const sim = para.includes(l.id);
          return (
            <li key={l.id}>
              <label className={`flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-rebaixo ${!sim && para.length >= 5 ? "opacity-50" : ""}`}>
                <input type="checkbox" checked={sim} disabled={!sim && para.length >= 5} onChange={() => setPara((p) => (sim ? p.filter((x) => x !== l.id) : [...p, l.id]))} className="h-5 w-5 accent-[var(--wa-verde)]" />
                <Avatar nome={nomeDe(l)} foto={l.foto} tamanho={42} />
                <span className="min-w-0 truncate text-[16px] font-semibold">{nomeDe(l)}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={!para.length || ocupado}
        className="fn-bot is-forte sticky bottom-0 mt-4 w-full justify-center"
        onClick={async () => {
          setOcupado(true);
          if (await agir("encaminhar", { mensagem: m.id, para }, para.length > 1 ? "Encaminhada para todos." : "Encaminhada.")) fechar();
          setOcupado(false);
        }}
      >
        {ocupado ? "Enviando" : para.length > 1 ? `Encaminhar para ${para.length}` : "Encaminhar"}
      </button>
    </Gaveta>
  );
}
