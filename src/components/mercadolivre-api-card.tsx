"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound, Loader2 } from "lucide-react";

/** OAuth oficial do Mercado Livre (/sites/MLB/search). Sujeito a permissao PolicyAgent da plataforma. */
export function MercadoLivreApiCard() {
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [refreshToken, setRefreshToken] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [origem, setOrigem] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    fetch("/api/afiliados/mercadolivre")
      .then((r) => r.json())
      .then((d: { configurado?: boolean; client_id?: string; origem?: string }) => {
        setConfigurado(Boolean(d.configurado));
        setClientId(d.origem === "ambiente" ? "" : d.client_id || "");
        setOrigem(d.origem || "");
      })
      .catch(() => {});
  }, []);

  async function salvar() {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/mercadolivre", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
        }),
      });
      const d = (await r.json()) as {
        configurado?: boolean;
        origem?: string;
        teste?: { ok: boolean; produtos?: number; erro?: string } | null;
      };
      setConfigurado(Boolean(d.configurado));
      setOrigem(d.origem || "");
      setClientSecret("");
      setRefreshToken("");
      if (!d.configurado) setMsg({ ok: true, texto: "OAuth do Mercado Livre desligado na busca por termos." });
      else if (d.teste?.ok) setMsg({ ok: true, texto: "Funcionando! A busca oficial /sites/MLB/search respondeu." });
      else setMsg({ ok: false, texto: d.teste?.erro || "Salvo, mas o Mercado Livre recusou a busca." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <KeyRound className="h-3.5 w-3.5" /> OAuth oficial do Mercado Livre (busca por termos)
        </p>
        <span className={`selo ${configurado ? "selo-ok" : "selo-alerta"}`}>
          {configurado ? (origem === "ambiente" ? "ligada (servidor)" : "ligada") : "desligada"}
        </span>
      </div>
      <p className="mb-2.5 text-[11.5px] leading-snug text-tinta-3">
        O Mercado Livre não oferece API pública de afiliados. A busca usa OAuth oficial em /sites/MLB/search e pode ser
        bloqueada por PolicyAgent (403) em apps sem permissão aprovada.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          placeholder={origem === "ambiente" ? "Usando o do servidor" : "Client ID"}
          aria-label="Client ID do Mercado Livre"
          className="campo font-mono text-xs"
        />
        <input
          type="password"
          value={clientSecret}
          onChange={(e) => setClientSecret(e.target.value)}
          placeholder={configurado && origem === "painel" ? "Client Secret salvo" : "Client Secret"}
          aria-label="Client Secret do Mercado Livre"
          className="campo font-mono text-xs"
          autoComplete="off"
        />
      </div>
      <input
        type="password"
        value={refreshToken}
        onChange={(e) => setRefreshToken(e.target.value)}
        placeholder={configurado ? "Refresh Token salvo (preencha só para trocar)" : "Refresh Token OAuth"}
        aria-label="Refresh Token do Mercado Livre"
        className="campo mt-2 font-mono text-xs"
        autoComplete="off"
      />
      <button
        type="button"
        onClick={salvar}
        disabled={salvando}
        className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
      >
        {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
        <span>{salvando ? "Testando..." : "Salvar e testar"}</span>
      </button>
      {msg && (
        <p className={`mt-2 break-all text-[11.5px] font-semibold ${msg.ok ? "text-ok" : "text-erro"}`}>{msg.texto}</p>
      )}
    </div>
  );
}
