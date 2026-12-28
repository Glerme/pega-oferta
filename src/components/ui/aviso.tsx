"use client";

import { useEffect } from "react";
import { ComCaminho } from "@/components/ui/com-caminho";
import { paraOnde } from "@/lib/para-onde";

/** Recado que aparece embaixo da tela e some sozinho. */
export function Aviso({ texto, ok = true, aoFechar }: { texto: string | null; ok?: boolean; aoFechar: () => void }) {
  useEffect(() => {
    if (!texto) return;
    const id = window.setTimeout(aoFechar, paraOnde(texto) ? 15_000 : ok ? 5_000 : 9_000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, ok]);
  return texto ? (
    <p role="status" className={`aviso-solto ${ok ? "" : "aviso-erro"}`}>
      <ComCaminho texto={texto} aoIr={aoFechar} />
    </p>
  ) : null;
}
