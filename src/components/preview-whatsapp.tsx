/* eslint-disable @next/next/no-img-element */
"use client";

import { useState, type ReactNode } from "react";

function formatarLinhaWhatsApp(linha: string): ReactNode[] {
  const partes = linha.split(/(\*[^*]+\*|~[^~]+~|`[^`]+`|_[^_]+_)/g);
  return partes.map((p, idx) => {
    if (p.startsWith("*") && p.endsWith("*") && p.length > 2) {
      return <strong key={idx}>{p.slice(1, -1)}</strong>;
    }
    if (p.startsWith("~") && p.endsWith("~") && p.length > 2) {
      return (
        <span key={idx} className="line-through opacity-65">
          {p.slice(1, -1)}
        </span>
      );
    }
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
      return (
        <code key={idx} className="rounded bg-black/10 px-1 py-0.5 font-mono text-[11px] font-bold">
          {p.slice(1, -1)}
        </code>
      );
    }
    if (p.startsWith("_") && p.endsWith("_") && p.length > 2) {
      return <em key={idx}>{p.slice(1, -1)}</em>;
    }
    return <span key={idx}>{p}</span>;
  });
}

export function PreviewWhatsApp({ texto, imagemUrl }: { texto: string; imagemUrl?: string }) {
  const [falhou, setFalhou] = useState<string | null>(null);
  const mostrarImagem = imagemUrl && falhou !== imagemUrl;
  return (
    <div className="flex-1 rounded-[16px] border border-linha bg-[#efeae2] p-4">
      <div className="ml-auto max-w-[320px] overflow-hidden rounded-[12px] rounded-tr-[4px] bg-[#d9fdd3] p-2 shadow-sm">
        {mostrarImagem ? (
          <img
            src={imagemUrl}
            alt="Foto do produto"
            onError={() => setFalhou(imagemUrl)}
            className="h-40 w-full rounded-[8px] bg-white/90 object-contain"
          />
        ) : (
          <div className="flex h-28 items-center justify-center rounded-[8px] bg-white/90 text-xs font-semibold text-[#57524b]">
            [Foto oficial do produto]
          </div>
        )}
        <div className="mt-2 space-y-0.5 whitespace-pre-wrap break-words px-1 text-[12.5px] leading-snug text-[#111b21]">
          {texto.split("\n").map((l, i) => (
            <p key={i} className={l === "" ? "h-2" : ""}>
              {formatarLinhaWhatsApp(l)}
            </p>
          ))}
        </div>
        <p className="mt-1 text-right text-[10px] text-[#667781]">19:42 ✓✓</p>
      </div>
    </div>
  );
}
