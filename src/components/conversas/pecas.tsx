"use client";

import { BadgeCheck, Ban, Camera, Check, CheckCheck, CircleAlert, EyeOff, FileText, Mic, Smartphone, Sticker, User, Video } from "lucide-react";
import { Fragment, useState } from "react";
import type { Conversa, Entrega, Mensagem, Presenca, TipoMensagem } from "@/lib/conversas";

/** O que a lista, a conversa e a ficha dividem. */

export const urlDe = (arquivo: string) => `/api/conversas/midia/${arquivo}`;

const TONS = ["#0f766e", "#b45309", "#7c3aed", "#be123c", "#1d4ed8", "#15803d", "#a16207", "#475569"];
/** A foto da pessoa ou do grupo. Sem foto, as iniciais, sempre na mesma cor. */
export function Avatar({ nome, foto, tamanho = 48 }: { nome: string; foto?: string; tamanho?: number }) {
  const [falhou, setFalhou] = useState("");
  const lado = { width: tamanho, height: tamanho };
  if (foto && falhou !== foto) return <img src={urlDe(foto)} onError={() => setFalhou(foto)} alt="" loading="lazy" className="shrink-0 rounded-full object-cover" style={lado} />;
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const p = nome.trim().split(/\s+/).filter((x) => /^[\p{L}\p{N}]/u.test(x));
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-bold text-white" style={{ ...lado, background: TONS[h % TONS.length], fontSize: tamanho * 0.34 }}>
      {/\p{L}/u.test(nome) ? ((p[0]?.[0] || "") + (p[1]?.[0] || "")).toUpperCase() : <User style={{ width: tamanho * 0.5, height: tamanho * 0.5 }} />}
    </span>
  );
}

/** *negrito*, _italico_, ~riscado~ e links, como o WhatsApp mostra. */
export function TextoWhatsapp({ texto }: { texto: string }) {
  const linhas = texto.split("\n");
  return (
    <>
      {linhas.map((linha, i) => (
        <Fragment key={i}>
          {linha.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`|https?:\/\/\S+)/g).map((parte, j) => {
            if (/^`[^`]+`$/.test(parte)) return <code key={j}>{parte.slice(1, -1)}</code>;
            if (/^\*[^*]+\*$/.test(parte)) return <strong key={j}>{parte.slice(1, -1)}</strong>;
            if (/^_[^_]+_$/.test(parte)) return <em key={j}>{parte.slice(1, -1)}</em>;
            if (/^~[^~]+~$/.test(parte)) return <s key={j}>{parte.slice(1, -1)}</s>;
            if (/^https?:\/\//.test(parte))
              return (
                <a key={j} href={parte} target="_blank" rel="noreferrer" className="break-all text-[var(--wa-link)] underline">
                  {parte}
                </a>
              );
            return <Fragment key={j}>{parte}</Fragment>;
          })}
          {i < linhas.length - 1 && <br />}
        </Fragment>
      ))}
    </>
  );
}

export function telefoneLegivel(t: string): string {
  const br = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(t);
  return br ? `(${br[1]}) ${br[2]}-${br[3]}` : t ? `+${t}` : "";
}
export const nomeDe = (c: Pick<Conversa, "nome" | "comercial" | "telefone">) => c.nome || (c.comercial !== "Conta comercial" && c.comercial) || telefoneLegivel(c.telefone) || "Sem nome";

export const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
export const mesmoDia = (a: string, b: string | number) => new Date(a).toDateString() === new Date(b).toDateString();
export function rotuloDia(iso: string): string {
  if (mesmoDia(iso, Date.now())) return "Hoje";
  if (mesmoDia(iso, Date.now() - 86_400_000)) return "Ontem";
  const d = new Date(iso);
  return Date.now() - d.getTime() < 7 * 86_400_000 ? d.toLocaleDateString("pt-BR", { weekday: "long" }) : d.toLocaleDateString("pt-BR");
}

const ROTULO: Record<Exclude<TipoMensagem, "texto">, [string, typeof Camera]> = {
  imagem: ["Foto", Camera],
  video: ["Vídeo", Video],
  audio: ["Áudio", Mic],
  figurinha: ["Figurinha", Sticker],
  documento: ["Documento", FileText],
  vista_unica: ["Visualização única, abra no celular", EyeOff],
  celular: ["Esta só abre no celular", Smartphone],
};
/** A mensagem em uma linha: na lista, na citacao e nas favoritas. */
export function EmLinha({ m }: { m: Pick<Mensagem, "tipo" | "texto"> & { apagada?: number } }) {
  const [nome, Icone] = m.apagada ? (["Mensagem apagada", Ban] as const) : m.tipo === "texto" ? ["", null] : ROTULO[m.tipo];
  return (
    <>
      {Icone && <Icone className="mr-1 inline h-4 w-4 align-[-3px]" aria-hidden />}
      {m.texto.replace(/(^|\s)([*_~])(\S(?:[^\n]*?\S)?)\2(?=$|[\s.,!?])/g, "$1$3") || nome}
    </>
  );
}

/** O selo do proprio WhatsApp: so para conta verificada por ele. */
export const Verificado = () => <BadgeCheck className="h-[18px] w-[18px] shrink-0 fill-[#1d9bf0] text-white" aria-label="Verificado pelo WhatsApp" />;

export function Tique({ entrega }: { entrega: Entrega }) {
  if (entrega === "falhou") return <CircleAlert className="h-4 w-4 shrink-0 text-erro" aria-label="Não foi entregue" />;
  if (entrega === "enviada") return <Check className="h-4 w-4 shrink-0" aria-label="Enviada" />;
  if (entrega === "entregue") return <CheckCheck className="h-4 w-4 shrink-0" aria-label="Entregue" />;
  if (entrega === "lida") return <CheckCheck className="h-4 w-4 shrink-0 text-[var(--wa-check)]" aria-label="Lida" />;
  return null;
}

/** Sem noticia nova nesse tempo, parou de digitar. */
export const fazendo = (p?: Presenca | null) => (p && (p.estado === "digitando" || p.estado === "gravando") && Date.now() - p.em < 25_000 ? p.estado : null);
export const FAZENDO = { digitando: "digitando…", gravando: "gravando áudio…" };
export function textoPresenca(p?: Presenca | null): string {
  const f = fazendo(p);
  if (f) return FAZENDO[f];
  if (!p) return "";
  if (p.estado) return Date.now() - p.em < 10 * 60_000 ? "online" : "";
  return p.visto ? `visto por último ${rotuloDia(p.visto).toLowerCase()} às ${hora(p.visto)}` : "";
}
