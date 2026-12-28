"use client";

import { Bot, ChevronDown, Copy, Download, FileText, Forward, Mic, Pencil, Reply, Star, StarOff, Trash2 } from "lucide-react";
import { Fragment, useRef, useState } from "react";
import type { Mensagem, Presenca } from "@/lib/conversas";
import { MenuSolto } from "./menu-solto";
import { EmLinha, FAZENDO, fazendo, hora, mesmoDia, rotuloDia, TextoWhatsapp, Tique, urlDe } from "./pecas";
import { PlayerAudio } from "./player";
import { Visor } from "./visor";

export type Agir = (acao: string, corpo?: Record<string, unknown>, feito?: string) => Promise<boolean>;

const REACOES = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const QUINZE_MIN = 15 * 60_000;

/** Rola ate a mensagem e pisca. false = ela nao esta na tela. */
export function irPara(id: string): boolean {
  const el = document.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`);
  if (!el) return false;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.remove("wa-pisca");
  void el.offsetWidth;
  el.classList.add("wa-pisca");
  return true;
}

export function Citacao({ m, minha, nome, aoClicar }: { m: Pick<Mensagem, "tipo" | "texto">; minha: boolean; nome: string; aoClicar?: () => void }) {
  const Caixa = aoClicar ? "button" : "div";
  return (
    <Caixa {...(aoClicar ? { type: "button" as const, onClick: aoClicar } : {})} className="mb-1 block w-full rounded-[7px] border-l-4 border-[var(--wa-ok)] bg-black/[0.07] px-2.5 py-1.5 text-left text-[14px] leading-snug">
      <span className="block font-semibold text-[var(--wa-ok)]">{minha ? "Você" : nome}</span>
      <span className="line-clamp-2 break-words">
        <EmLinha m={m} />
      </span>
    </Caixa>
  );
}

interface Props {
  itens: Mensagem[];
  nome: string;
  presenca: Presenca | null;
  agir: Agir;
  avisar: (texto: string, ok?: boolean) => void;
  citar: (m: Mensagem) => void;
  editar: (m: Mensagem) => void;
  apagar: (m: Mensagem) => void;
  encaminhar: (m: Mensagem) => void;
}

export function Mensagens(p: Props) {
  const { itens, nome, agir, avisar } = p;
  const [menu, setMenu] = useState<{ m: Mensagem; x: number; y: number } | null>(null);
  const [vendo, setVendo] = useState("");
  const digita = fazendo(p.presenca);
  const m = menu?.m;
  return (
    <>
      {itens.map((x, i) => {
        const antes = itens[i - 1];
        const novoDia = !antes || !mesmoDia(antes.em, x.em);
        return (
          <Fragment key={x.id}>
            {novoDia && <p className="mx-auto my-3 w-fit rounded-[8px] bg-[var(--wa-selo)] px-3 py-1 text-[13.5px] font-semibold text-[var(--wa-selo-texto)] first-letter:uppercase">{rotuloDia(x.em)}</p>}
            <Balao
              m={x}
              nome={nome}
              primeira={novoDia || antes.minha !== x.minha}
              abrirMenu={(px, py) => setMenu({ m: x, x: px, y: py })}
              ver={() => setVendo(x.id)}
              aoCitada={() => irPara(x.cita_id) || avisar("Essa mensagem é mais antiga que o que está na tela.", false)}
            />
          </Fragment>
        );
      })}
      {digita && (
        <p className="wa-chega mt-2.5 w-fit rounded-[10px] rounded-tl-none bg-[var(--wa-recebida)] px-4 py-3 text-[var(--wa-meta)]">
          {digita === "digitando" ? <span className="wa-pontos" aria-hidden><i /><i /><i /></span> : <span className="wa-ondas" aria-hidden><Mic className="h-4 w-4" /><i /><i /><i /><i /></span>}
          <span className="sr-only">{FAZENDO[digita]}</span>
        </p>
      )}

      {m && menu && (
        <MenuSolto
          rotulo="Opções da mensagem"
          x={menu.x}
          y={menu.y}
          fechar={() => setMenu(null)}
          topo={
            <div className="mb-1 flex justify-between border-b border-linha px-1 pb-1.5" role="group" aria-label="Reagir">
              {REACOES.map((e) => (
                <button
                  key={e}
                  type="button"
                  role="menuitem"
                  aria-label={m.reacao_eu === e ? `Tirar ${e}` : `Reagir com ${e}`}
                  onClick={() => {
                    setMenu(null);
                    agir("reagir", { mensagem: m.id, emoji: m.reacao_eu === e ? "" : e });
                  }}
                  className={`grid h-10 w-10 place-items-center rounded-full text-[21px] ${m.reacao_eu === e ? "bg-[var(--wa-verde)]/25" : "hover:bg-rebaixo"}`}
                >
                  {e}
                </button>
              ))}
            </div>
          }
          itens={[
            { nome: "Responder", Icone: Reply, fazer: () => p.citar(m) },
            !!m.texto && {
              nome: "Copiar",
              Icone: Copy,
              fazer: () => void navigator.clipboard.writeText(m.texto).then(() => avisar("Copiada."), () => avisar("O navegador não deixou copiar.", false)),
            },
            !!m.arquivo && { nome: "Baixar", Icone: Download, href: urlDe(m.arquivo) },
            (m.tipo === "texto" || !!m.arquivo) && { nome: "Encaminhar", Icone: Forward, fazer: () => p.encaminhar(m) },
            { nome: m.favorita ? "Tirar dos favoritos" : "Favoritar", Icone: m.favorita ? StarOff : Star, fazer: () => void agir("favoritar", { mensagem: m.id, sim: !m.favorita }) },
            !!m.minha && m.tipo === "texto" && Date.now() - Date.parse(m.em) < QUINZE_MIN && { nome: "Editar", Icone: Pencil, fazer: () => p.editar(m) },
            { nome: "Apagar", Icone: Trash2, perigo: true, fazer: () => p.apagar(m) },
          ]}
        />
      )}
      {vendo && <Visor fotos={itens.filter((x) => x.arquivo && (x.tipo === "imagem" || x.tipo === "video"))} id={vendo} nome={nome} trocar={setVendo} fechar={() => setVendo("")} responder={p.citar} encaminhar={p.encaminhar} />}
    </>
  );
}

function Balao({ m, nome, primeira, abrirMenu, ver, aoCitada }: { m: Mensagem; nome: string; primeira: boolean; abrirMenu: (x: number, y: number) => void; ver: () => void; aoCitada: () => void }) {
  const segura = useRef<ReturnType<typeof setTimeout>>(undefined);
  const soltar = () => clearTimeout(segura.current);
  const reacoes = [m.reacao_eles, m.reacao_eu].filter(Boolean);
  const midia = Boolean(m.arquivo) && !m.apagada;
  const rabo = primeira ? (m.minha ? "rounded-tr-none" : "rounded-tl-none") : "";
  return (
    <div data-msg={m.id} className={`group relative -mx-3 flex px-3 sm:-mx-6 sm:px-6 ${m.minha ? "justify-end" : "justify-start"} ${primeira ? "pt-2.5" : "pt-1"} ${reacoes.length ? "pb-5" : ""}`}>
      <div
        className={`toque-segura relative max-w-[min(480px,86%)] rounded-[10px] ${rabo} p-1.5 text-[15.5px] leading-snug shadow-sm ${m.minha ? "bg-[var(--wa-enviada)] text-[var(--wa-enviada-texto)]" : "bg-[var(--wa-recebida)] text-[var(--wa-enviada-texto)]"}`}
        onPointerDown={(e) => {
          if (e.pointerType !== "touch" || m.apagada) return;
          const { clientX, clientY } = e;
          segura.current = setTimeout(() => abrirMenu(clientX, clientY), 450);
        }}
        onPointerUp={soltar}
        onPointerMove={soltar}
        onPointerCancel={soltar}
        onContextMenu={(e) => {
          if (m.apagada || (e.target as HTMLElement).closest("a,img,video")) return;
          e.preventDefault();
          abrirMenu(e.clientX, e.clientY);
        }}
      >
        {!m.apagada && (
          <button
            type="button"
            aria-label="Opções da mensagem"
            aria-haspopup="menu"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              abrirMenu(r.left, r.bottom + 4);
            }}
            className={`wa-opcoes absolute top-1 grid h-8 w-8 place-items-center rounded-full bg-[var(--wa-recebida)] opacity-0 shadow-sm transition-opacity focus-visible:opacity-100 group-hover:opacity-100 ${m.minha ? "-left-10" : "-right-10"}`}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        )}
        {m.cita_id && !m.apagada && <Citacao m={{ tipo: "texto", texto: m.cita_texto }} minha={Boolean(m.cita_minha)} nome={nome} aoClicar={aoCitada} />}
        {midia && m.tipo === "imagem" && (
          <button type="button" onClick={ver} className="block cursor-zoom-in" aria-label="Abrir foto">
            <img src={urlDe(m.arquivo)} alt={m.texto || "Foto"} loading="lazy" className="block max-h-[min(380px,60svh)] max-w-full rounded-[7px] object-contain" />
          </button>
        )}
        {midia && m.tipo === "figurinha" && <img src={urlDe(m.arquivo)} alt="Figurinha" loading="lazy" className="block h-[150px] w-[150px] object-contain" />}
        {midia && m.tipo === "video" && <video src={`${urlDe(m.arquivo)}#t=0.1`} controls playsInline preload="metadata" className="block max-h-[380px] w-full min-w-[220px] rounded-[7px] bg-black" />}
        {midia && m.tipo === "audio" && <PlayerAudio src={urlDe(m.arquivo)} nossa={Boolean(m.minha)} />}
        {midia && m.tipo === "documento" ? (
          <a href={urlDe(m.arquivo)} target="_blank" rel="noreferrer" download={m.arquivo.endsWith(".pdf") ? undefined : m.texto} className="flex items-center gap-2.5 rounded-[7px] bg-black/5 px-3 py-3 font-semibold">
            <FileText className="h-5 w-5 shrink-0" />
            <span className="min-w-0 truncate">{m.texto || "Documento"}</span>
          </a>
        ) : m.tipo === "texto" && !m.apagada ? (
          <TextoLongo texto={m.texto} />
        ) : midia ? (
          m.texto && <TextoLongo texto={m.texto} />
        ) : (
          <p className="px-1.5 pt-0.5 text-[var(--wa-meta)]">
            <EmLinha m={m} />
          </p>
        )}
        <p className="mt-0.5 flex items-center justify-end gap-1 px-1.5 text-[13px] text-[var(--wa-meta)]">
          {Boolean(m.favorita) && <Star className="h-3.5 w-3.5 fill-current" aria-label="Favorita" />}
          {Boolean(m.editada) && !m.apagada && <span>editada</span>}
          {Boolean(m.robo) && <Bot className="h-[15px] w-[15px]" aria-label="Saiu sozinha" />}
          <span className="num">{hora(m.em)}</span>
          {Boolean(m.minha) && !m.apagada && <Tique entrega={m.entrega} />}
        </p>
        {reacoes.length > 0 && !m.apagada && (
          <button type="button" onClick={(e) => abrirMenu(e.clientX, e.clientY)} aria-label={`Reações: ${reacoes.join(" ")}`} className={`absolute -bottom-4 rounded-full border border-linha bg-superficie px-1.5 py-0.5 text-[15px] leading-none shadow-sm ${m.minha ? "right-2" : "left-2"}`}>
            {reacoes.join(" ")}
          </button>
        )}
      </div>
    </div>
  );
}

const LONGO = 900;
/** Mensagem comprida abre com "Ler mais", como no celular. */
function TextoLongo({ texto }: { texto: string }) {
  const [tudo, setTudo] = useState(false);
  const cabe = tudo || texto.length <= LONGO + 200;
  return (
    <div className="whitespace-pre-wrap break-words px-1.5 pt-0.5">
      <TextoWhatsapp texto={cabe ? texto : `${texto.slice(0, LONGO).trimEnd()}…`} />
      {!cabe && (
        <button type="button" onClick={() => setTudo(true)} className="ml-1 font-semibold text-[var(--wa-link)]">
          Ler mais
        </button>
      )}
    </div>
  );
}
