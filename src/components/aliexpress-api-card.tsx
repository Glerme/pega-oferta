"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound, Loader2 } from "lucide-react";

/** App Key + Secret da AliExpress Affiliate API: usada pela Busca por termos dos grupos. */
export function AliExpressApiCard() {
  const [appKey, setAppKey] = useState("");
  const [secret, setSecret] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [origem, setOrigem] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    fetch("/api/afiliados/aliexpress")
      .then((r) => r.json())
      .then((d: { configurado?: boolean; app_key?: string; origem?: string }) => {
        setConfigurado(Boolean(d.configurado));
        setAppKey(d.origem === "ambiente" ? "" : d.app_key || "");
        setOrigem(d.origem || "");
      })
      .catch(() => {});
  }, []);

  async function salvar() {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/aliexpress", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app_key: appKey, secret }),
      });
      const d = (await r.json()) as {
        configurado?: boolean;
        origem?: string;
        teste?: { ok: boolean; produtos?: number; erro?: string } | null;
      };
      setConfigurado(Boolean(d.configurado));
      setOrigem(d.origem || "");
      setSecret("");
      if (!d.configurado) setMsg({ ok: true, texto: "API desligada. A busca por termos não procura no AliExpress." });
      else if (d.teste?.ok) setMsg({ ok: true, texto: "Funcionando! A busca por termos já pode procurar no AliExpress." });
      else setMsg({ ok: false, texto: `Salvo, mas o AliExpress recusou: ${d.teste?.erro || "erro desconhecido"}` });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <KeyRound className="h-3.5 w-3.5" /> API de afiliados do AliExpress (busca por termos)
        </p>
        <span className={`selo ${configurado ? "selo-ok" : "selo-alerta"}`}>
          {configurado ? (origem === "ambiente" ? "ligada (servidor)" : "ligada") : "desligada"}
        </span>
      </div>
      <p className="mb-2.5 text-[11.5px] leading-snug text-tinta-3">
        Deixa os grupos procurarem produtos no AliExpress pelos termos que você escolher, já com o seu link de afiliado.
        Peça a App Key e a App Secret em openservice.aliexpress.com (AliExpress Affiliates).
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          value={appKey}
          onChange={(e) => setAppKey(e.target.value)}
          placeholder={origem === "ambiente" ? "Usando a do servidor" : "App Key"}
          aria-label="App Key do AliExpress"
          className="campo font-mono text-xs"
        />
        <input
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={configurado && origem === "painel" ? "Secret salva (deixe vazio pra manter)" : "App Secret"}
          aria-label="App Secret do AliExpress"
          className="campo font-mono text-xs"
          autoComplete="off"
        />
      </div>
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
