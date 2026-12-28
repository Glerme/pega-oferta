"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AceitarTermos({ versao }: { versao: string }) {
  const router = useRouter();
  const [ciente, setCiente] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function aceitar() {
    setEnviando(true);
    setErro(null);
    try {
      const res = await fetch("/api/termos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "aceitar" }),
      });
      if (!res.ok) {
        setErro("Não foi possível registrar o aceite. Tente de novo.");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-[15px] font-semibold text-tinta">
        Para continuar usando o painel, leia e aceite os termos (versão {versao}).
      </p>
      <label className="flex cursor-pointer items-start gap-3 text-[15px] text-tinta-2">
        <input
          type="checkbox"
          checked={ciente}
          onChange={(e) => setCiente(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--acao,#16a34a)]"
        />
        <span>
          Li e aceito os termos. Sou responsável pelos meus grupos e canais, pelo que eu divulgo e pelas fontes que eu ligar.
        </span>
      </label>
      {erro && <p className="text-[15px] font-semibold text-erro">{erro}</p>}
      <button type="button" onClick={aceitar} disabled={!ciente || enviando} className="btn-primario disabled:opacity-50">
        {enviando ? "Registrando..." : "Aceitar e continuar"}
      </button>
    </div>
  );
}
