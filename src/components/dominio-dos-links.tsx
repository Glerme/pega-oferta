"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function DominioDosLinks({ valor, aoMudar }: { valor: string; aoMudar: (host: string) => void }) {
  const [dados, setDados] = useState<{ origem_padrao: string; dominios: Array<{ host: string; estado: string }> }>();
  const [erro, setErro] = useState(false);

  useEffect(() => {
    fetch("/api/dominios")
      .then(async (r) => {
        if (!r.ok) throw new Error();
        setDados(await r.json());
      })
      .catch(() => setErro(true));
  }, []);

  const origem = dados?.origem_padrao || "";
  const padrao = origem ? new URL(origem).hostname : "Endereço padrão";
  const ativos = dados?.dominios.filter((d) => d.estado === "ativo") || [];
  const indisponivel = Boolean(valor && dados && !ativos.some((d) => d.host === valor));
  const endereco = valor && !indisponivel ? `https://${valor}` : origem;
  return (
    <div className="border-b border-linha pb-5">
      <label htmlFor="grupo-dominio" className="text-base font-bold text-tinta">Domínio dos links</label>
      <select id="grupo-dominio" aria-describedby="grupo-dominio-previa" className="campo mt-2"
        value={valor || ""} disabled={!dados} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">{origem ? `Padrão · ${padrao}` : "Padrão"}</option>
        {valor && (!dados || indisponivel) && <option value={valor} disabled>{valor}{indisponivel && " (indisponível)"}</option>}
        {ativos.map((d) => <option key={d.host} value={d.host}>{d.host}</option>)}
      </select>
      <p id="grupo-dominio-previa" aria-live="polite" className="mt-2 break-all text-sm text-tinta-2">
        {erro ? "Não foi possível carregar os domínios."
          : !dados ? "Carregando domínios…"
          : endereco ? <>{indisponivel ? "Os novos links usam o padrão" : "Prévia"} <code>{endereco}/l/Ab3k8Np</code></>
          : "Configure a URL HTTPS padrão para gerar links próprios."}
      </p>
      <Link href="/configuracoes/dominios" className="inline-flex min-h-11 items-center text-sm font-semibold text-fogo hover:underline">
        Gerenciar domínios
      </Link>
    </div>
  );
}
