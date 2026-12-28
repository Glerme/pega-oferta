"use client";

import { FileText, Mic, Paperclip, Pencil, Reply, SendHorizontal, Sparkles, Tag, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { pedir } from "@/components/funil/comum";
import type { Mensagem } from "@/lib/conversas";
import { mmss, Ondas, useGravador } from "./gravador";
import { linksDeLoja, meusLinks } from "./links";
import { Mandar } from "./mandar";
import { Citacao, type Agir } from "./mensagens";

interface Props {
  id: string;
  nome: string;
  ia: boolean;
  citando: Mensagem | null;
  editando: Mensagem | null;
  arquivos: File[];
  porArquivos: (f: File[]) => void;
  por: (acao: "preparar" | "link_grupo", corpo: Record<string, unknown>) => Promise<boolean>;
  /** Acabou de receber uma oferta: ja abre pronta para digitar. */
  foco: boolean;
  /** Tira a citacao e a edicao. */
  largar: () => void;
  agir: Agir;
  avisar: (texto: string, ok?: boolean) => void;
  /** Texto pela metade de cada conversa, para nao perder ao trocar. */
  rascunhos: Map<string, string>;
}

const emBase64 = (b: Blob) =>
  new Promise<string>((ok, erro) => {
    const l = new FileReader();
    l.onload = () => ok(String(l.result).split(",")[1] || "");
    l.onerror = () => erro(l.error);
    l.readAsDataURL(b);
  });

const REPETE = 8_000;
const BOTAO = "grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:opacity-50";

export function Escrever(p: Props) {
  const { id, citando, editando, arquivos, agir, rascunhos } = p;
  const [texto, setTexto] = useState(rascunhos.get(id) || "");
  const [ocupado, setOcupado] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const escolher = useRef<HTMLInputElement>(null);
  const [mandando, setMandando] = useState(false);
  const g = useGravador();
  const digitou = useRef(0);
  const fim = useRef<ReturnType<typeof setTimeout>>(undefined);
  const urls = useMemo(() => arquivos.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : "")), [arquivos]);
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls]);

  // Mostra "digitando" la do outro lado enquanto voce escreve ou grava
  const dizer = (oque: string) => void pedir("/api/conversas", "POST", { acao: "digitar", id, oque });
  const parou = () => {
    clearTimeout(fim.current);
    if (digitou.current) dizer("parou");
    digitou.current = 0;
  };
  function escreveu(t: string) {
    setTexto(t);
    if (!editando) rascunhos.set(id, t);
    if (!t.trim()) return parou();
    clearTimeout(fim.current);
    fim.current = setTimeout(parou, 4_000);
    if (Date.now() - digitou.current < REPETE) return;
    digitou.current = Date.now();
    dizer("digitando");
  }
  const sair = useRef(parou);
  sair.current = parou;
  useEffect(() => () => sair.current(), []);
  const gravando = g.gravando;
  useEffect(() => {
    if (!gravando) return;
    const manda = (oque: string) => void pedir("/api/conversas", "POST", { acao: "digitar", id, oque });
    manda("gravando");
    const t = setInterval(() => manda("gravando"), REPETE);
    return () => {
      clearInterval(t);
      manda("parou");
    };
  }, [gravando, id]);

  // Editar traz o texto para a caixa; cancelar devolve o que estava la
  useEffect(() => setTexto(editando ? editando.texto : rascunhos.get(id) || ""), [editando, id, rascunhos]);
  useEffect(() => {
    if (p.foco || citando || editando || arquivos.length) area.current?.focus();
  }, [p.foco, citando, editando, arquivos.length]);
  useLayoutEffect(() => {
    const a = area.current;
    if (!a) return;
    a.style.height = "0px";
    a.style.height = `${Math.min(160, a.scrollHeight)}px`;
  }, [texto, gravando]);

  function saiu() {
    clearTimeout(fim.current);
    digitou.current = 0;
    rascunhos.delete(id);
    setTexto("");
    p.largar();
  }
  async function enviar() {
    const t = texto.trim();
    if (ocupado || (!t && !arquivos.length)) return;
    setOcupado("enviar");
    if (editando) {
      if (await agir("editar", { mensagem: editando.id, texto: t })) p.largar();
    } else if (arquivos.length) {
      let i = 0;
      for (; i < arquivos.length; i++) {
        const f = arquivos[i];
        const foi = await agir("arquivo", { base64: await emBase64(f), mime: f.type, nome: f.name, texto: i ? "" : t, citar: i ? undefined : citando?.id });
        if (!foi) break;
      }
      // O que ja saiu sai da fila; o resto espera
      p.porArquivos(arquivos.slice(i));
      if (i) saiu();
    } else if (await agir("texto", { texto: t, citar: citando?.id })) saiu();
    setOcupado("");
    area.current?.focus();
  }
  async function mandarGravacao() {
    const b = await g.parar();
    if (!b) return;
    setOcupado("enviar");
    if (await agir("audio", { base64: await emBase64(b), mime: b.type, citar: citando?.id })) p.largar();
    setOcupado("");
  }
  async function rascunhar() {
    setOcupado("ia");
    const r = await pedir("/api/conversas", "POST", { acao: "rascunho", id });
    setOcupado("");
    if (!r.texto) return p.avisar(String(r.erro || "A IA não respondeu."), false);
    setTexto(String(r.texto));
    rascunhos.set(id, String(r.texto));
    area.current?.focus();
  }

  // Link de loja escrito ou colado a mao ainda pode ser de outra pessoa
  const semTag = linksDeLoja(texto).some((l) => !meusLinks.has(l));
  async function porTag() {
    setOcupado("tag");
    const r = await pedir("/api/conversas", "POST", { acao: "minha_tag", texto });
    setOcupado("");
    if (!r.texto) return p.avisar(String(r.erro || "Não consegui abrir esse link."), false);
    const novo = String(r.texto);
    for (const l of linksDeLoja(novo)) meusLinks.add(l);
    if (novo === texto.trim()) return p.avisar("Já estava com a sua tag.");
    setTexto(novo);
    if (!editando) rascunhos.set(id, novo);
  }

  const m = editando ?? citando;
  const vazio = !texto.trim() && !arquivos.length;
  if (g.gravando)
    return (
      <div className="cv-escrever flex items-center gap-2.5">
        <button type="button" onClick={g.cancelar} aria-label="Descartar gravação" className={`${BOTAO} text-erro hover:bg-erro-suave`}>
          <Trash2 className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-3 rounded-[22px] bg-superficie px-4 py-2.5">
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-erro" />
          <span className="num w-10 shrink-0 text-[15px]">{mmss(g.segundos)}</span>
          <Ondas nivel={g.nivel} />
        </div>
        <button type="button" onClick={mandarGravacao} aria-label="Enviar áudio" className={`${BOTAO} bg-[var(--wa-verde)] text-[var(--wa-verde-texto)]`}>
          <SendHorizontal className="h-5 w-5" />
        </button>
      </div>
    );
  return (
    <form
      className="cv-escrever"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      {g.erro && <p role="alert" className="mb-2 text-[14.5px] font-semibold text-erro">{g.erro}</p>}
      {m && (
        <div className="mb-2 flex items-start gap-2 rounded-xl bg-superficie p-2">
          {editando ? <Pencil className="ml-1 mt-2 h-4 w-4 shrink-0 text-[var(--wa-ok)]" aria-label="Editando" /> : <Reply className="ml-1 mt-2 h-4 w-4 shrink-0 text-[var(--wa-ok)]" aria-label="Respondendo" />}
          <div className="min-w-0 flex-1">
            <Citacao m={m} minha={Boolean(m.minha)} nome={p.nome} />
          </div>
          <button type="button" onClick={p.largar} aria-label="Cancelar" className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-rebaixo">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {arquivos.length > 0 && (
        <ul className="mb-2 flex gap-2 overflow-x-auto rounded-xl bg-superficie p-2">
          {arquivos.map((f, i) => (
            <li key={`${f.name}-${i}`} className="relative shrink-0">
              {urls[i] ? (
                <img src={urls[i]} alt={f.name} className="h-20 w-20 rounded-lg object-cover" />
              ) : (
                <span className="flex h-20 w-32 flex-col justify-between rounded-lg bg-rebaixo p-2 text-[13.5px]">
                  <FileText className="h-5 w-5" />
                  <span className="truncate">{f.name}</span>
                </span>
              )}
              <button type="button" onClick={() => p.porArquivos(arquivos.filter((_, j) => j !== i))} aria-label={`Tirar ${f.name}`} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/70 text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {mandando && <Mandar id={id} por={p.por} fechar={() => setMandando(false)} />}
      {semTag && (
        <button type="button" onClick={porTag} disabled={Boolean(ocupado)} className="cv-tag">
          <Tag className="h-4 w-4" /> {ocupado === "tag" ? "Trocando o link" : "Pôr a minha tag nesse link"}
        </button>
      )}
      <div className="flex items-end gap-1.5">
        {!editando && (
          <>
            <input
              ref={escolher}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                p.porArquivos([...arquivos, ...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
            <button type="button" onClick={() => escolher.current?.click()} disabled={Boolean(ocupado)} aria-label="Foto, vídeo ou arquivo" title="Foto, vídeo ou arquivo" className={`${BOTAO} hover:bg-rebaixo`}>
              <Paperclip className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => setMandando((v) => !v)} disabled={Boolean(ocupado)} aria-expanded={mandando} aria-label="Mandar oferta ou link do grupo" title="Mandar oferta ou link do grupo" className={`${BOTAO} ${mandando ? "bg-rebaixo" : "hover:bg-rebaixo"}`}>
              <Tag className="h-5 w-5" />
            </button>
            {p.ia && !arquivos.length && (
              <button type="button" onClick={rascunhar} disabled={Boolean(ocupado)} aria-label="Escrever com a IA" title="A IA lê esta conversa e escreve um rascunho. Quem manda é você" className={`${BOTAO} hover:bg-rebaixo`}>
                <Sparkles className={`h-5 w-5 ${ocupado === "ia" ? "animate-pulse" : ""}`} />
              </button>
            )}
          </>
        )}
        <div className="flex min-w-0 flex-1 rounded-[22px] bg-superficie px-4 py-2.5 focus-within:shadow-[0_0_0_2px_var(--wa-verde)]">
          <textarea
            ref={area}
            rows={1}
            value={texto}
            onChange={(e) => escreveu(e.target.value)}
            onPaste={(e) => {
              const fs = [...e.clipboardData.files];
              if (!fs.length || editando) return;
              e.preventDefault();
              p.porArquivos([...arquivos, ...fs]);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                enviar();
              }
            }}
            aria-label="Mensagem"
            placeholder={arquivos.length ? "Legenda" : "Mensagem"}
            className="max-h-40 min-h-6 w-full resize-none bg-transparent text-[16px] leading-6 outline-none placeholder:text-tinta-2"
          />
        </div>
        {vazio && !editando ? (
          <button type="button" onClick={() => void g.iniciar()} disabled={Boolean(ocupado)} aria-label="Gravar áudio" title="Gravar áudio" className={`${BOTAO} bg-[var(--wa-verde)] text-[var(--wa-verde-texto)]`}>
            <Mic className={`h-5 w-5 ${ocupado === "enviar" ? "animate-pulse" : ""}`} />
          </button>
        ) : (
          <button type="submit" disabled={vazio || Boolean(ocupado)} aria-label="Enviar" className={`${BOTAO} bg-[var(--wa-verde)] text-[var(--wa-verde-texto)]`}>
            <SendHorizontal className={`h-5 w-5 ${ocupado === "enviar" ? "animate-pulse" : ""}`} />
          </button>
        )}
      </div>
    </form>
  );
}
