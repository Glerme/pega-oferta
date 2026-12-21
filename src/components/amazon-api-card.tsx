"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound, Loader2 } from "lucide-react";

/** Amazon Creators API (OAuth 2.0): busca oficial no catalogo Amazon Brasil com link direto. */
export function AmazonApiCard() {
  const [credentialId, setCredentialId] = useState("");
  const [secret, setSecret] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [origem, setOrigem] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    fetch("/api/afiliados/amazon")
      .then((r) => r.json())
      .then((d: { configurado?: boolean; credential_id?: string; origem?: string }) => {
        setConfigurado(Boolean(d.configurado));
        setCredentialId(d.origem === "ambiente" ? "" : d.credential_id || "");
        setOrigem(d.origem || "");
      })
      .catch(() => {});
  }, []);

  async function salvar() {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/amazon", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential_id: credentialId, secret }),
      });
      const d = (await r.json()) as {
        configurado?: boolean;
        origem?: string;
        teste?: { ok: boolean; produtos?: number; erro?: string } | null;
      };
      setConfigurado(Boolean(d.configurado));
      setOrigem(d.origem || "");
      setSecret("");
      if (!d.configurado) setMsg({ ok: true, texto: "Amazon Creators API desligada na busca por termos." });
      else if (d.teste?.ok) setMsg({ ok: true, texto: "Funcionando! A busca por termos já pode consultar a Amazon Brasil." });
      else setMsg({ ok: false, texto: d.teste?.erro || "Salvo, mas a Amazon Creators API recusou a consulta." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <KeyRound className="h-3.5 w-3.5" /> Amazon Creators API (busca por termos)
        </p>
        <span className={`selo ${configurado ? "selo-ok" : "selo-alerta"}`}>
          {configurado ? (origem === "ambiente" ? "ligada (servidor)" : "ligada") : "desligada"}
        </span>
      </div>
      <p className="mb-2.5 text-[11.5px] leading-snug text-tinta-3">
        Substitui a PA-API 5.0 (descontinuada). Exige conta Amazon Associados Brasil ativa com 10 vendas qualificadas
        nos últimos 30 dias e tag -20. Links saem direto para a Amazon e preços não são gravados em histórico.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          value={credentialId}
          onChange={(e) => setCredentialId(e.target.value)}
          placeholder={origem === "ambiente" ? "Usando a do servidor" : "Credential ID"}
          aria-label="Credential ID da Amazon Creators API"
          className="campo font-mono text-xs"
        />
        <input
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={configurado && origem === "painel" ? "Secret salva (deixe vazio pra manter)" : "Credential Secret"}
          aria-label="Credential Secret da Amazon Creators API"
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
