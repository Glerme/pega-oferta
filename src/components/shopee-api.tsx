"use client";

import { useEffect, useState } from "react";

/** AppID + Secret da Shopee Affiliate Open API: gera o link curto oficial que credita a venda. */
export function ShopeeApi() {
  const [appId, setAppId] = useState("");
  const [secret, setSecret] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    fetch("/api/afiliados/shopee")
      .then((r) => r.json())
      .then((d: { configurado?: boolean; app_id?: string }) => {
        setConfigurado(Boolean(d.configurado));
        setAppId(d.app_id || "");
      })
      .catch(() => {});
  }, []);

  async function salvar() {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/shopee", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app_id: appId, secret }),
      });
      const d = (await r.json()) as {
        configurado?: boolean;
        teste?: { ok: boolean; link?: string; erro?: string } | null;
      };
      setConfigurado(Boolean(d.configurado));
      setSecret("");
      if (!d.configurado) setMsg({ ok: true, texto: "Desligada. O link sai com o seu Affiliate ID." });
      else if (d.teste?.ok) setMsg({ ok: true, texto: `Funcionando. Link de teste: ${d.teste.link}` });
      else setMsg({ ok: false, texto: `Salvo, mas a Shopee recusou: ${d.teste?.erro || "erro desconhecido"}` });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section>
      <h3>Link curto oficial</h3>
      <p className="dica mt-2">Com a API da Shopee o link sai como s.shopee.com.br. O AppID e a Secret ficam no portal, em Open API.</p>
      <div className="formu mt-5">
        <label>
          AppID
          <input value={appId} onChange={(e) => setAppId(e.target.value)} className="num campo" />
        </label>
        <label>
          Secret
          <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={configurado ? "Guardada. Vazio mantém a mesma" : ""} className="campo" autoComplete="off" />
        </label>
        <button type="button" onClick={salvar} disabled={salvando} className="fn-bot is-forte">
          {salvando ? "Testando" : "Salvar e testar"}
        </button>
        {msg && (
          <p role="status" className={`dica break-all ${msg.ok ? "is-ok" : "is-erro"}`}>
            {msg.texto}
          </p>
        )}
      </div>
    </section>
  );
}
