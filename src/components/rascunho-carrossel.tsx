"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";

type Rascunho = {
  dia: string;
  titulo: string;
  status: "pendente" | "enviado" | "dispensado";
  detalhe: string;
  ofertas: Array<{ id: string; titulo: string; preco: number; imagem_url: string }>;
};

/**
 * Rascunho do carrossel de hoje na Esteira: as melhores ofertas do dia. A Esteira nao posta feed sozinha;
 * o dono aprova com um clique (vai para a fila do Buffer com a legenda do modelo) ou dispensa.
 */
export function RascunhoCarrossel() {
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [modoTeste, setModoTeste] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    fetch("/api/buffer/feed?rascunho=1")
      .then((r) => r.json())
      .then((d: { rascunho: Rascunho | null; modo_teste: boolean }) => {
        setRascunho(d.rascunho);
        setModoTeste(d.modo_teste);
      })
      .catch(() => {});
  }, []);

  async function acao(nome: "aprovar_rascunho" | "dispensar_rascunho") {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await fetch("/api/buffer/feed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: nome }),
      }).catch(() => null);
      const d = (await r?.json().catch(() => null)) as { ok?: boolean; detalhe?: string; rascunho?: Rascunho | null } | null;
      if (d?.rascunho !== undefined) setRascunho(d.rascunho);
      if (nome === "aprovar_rascunho") setAviso({ ok: Boolean(d?.ok), texto: d?.detalhe || "Não deu para mandar ao Buffer." });
    } finally {
      setOcupado(false);
    }
  }

  if (!rascunho || rascunho.status === "dispensado") return null;
  const n = rascunho.ofertas.length;

  return (
    <section aria-labelledby="rascunho-titulo" className="caixa p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="sobrelinha">FEED DO INSTAGRAM · RASCUNHO DE HOJE</p>
          <h2 id="rascunho-titulo" className="mt-1 font-display text-lg font-bold text-tinta">
            Carrossel “{rascunho.titulo}” com as {n} melhores ofertas
          </h2>
          <p className="mt-0.5 text-sm text-tinta-2">
            {rascunho.status === "enviado"
              ? rascunho.detalhe
              : "A Esteira não posta no feed sozinha. Aprove para pôr na fila do Buffer com a legenda do modelo."}
          </p>
        </div>
        {rascunho.status === "pendente" && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => acao("dispensar_rascunho")}
              disabled={ocupado}
              className="h-9 rounded-[9px] border border-linha-forte px-3 text-xs font-semibold text-tinta disabled:opacity-50"
            >
              Dispensar
            </button>
            <button
              type="button"
              onClick={() => acao("aprovar_rascunho")}
              disabled={ocupado}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {ocupado ? "Mandando..." : modoTeste ? "Aprovar (modo teste)" : "Aprovar e pôr na fila"}
            </button>
          </div>
        )}
      </div>
      <ol className="mt-4 flex gap-3 overflow-x-auto pb-1">
        {rascunho.ofertas.map((o, i) => (
          <li key={o.id} className="w-28 shrink-0">
            <div className="relative aspect-[4/5] overflow-hidden rounded-[10px] border border-linha bg-superficie">
              {o.imagem_url ? <img src={o.imagem_url} alt="" className="h-full w-full object-cover" /> : null}
              <span className="num absolute left-1.5 top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {i + 1}/{n}
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-tinta-2" title={o.titulo}>
              {o.titulo}
            </p>
            <p className="num text-xs font-semibold text-tinta">{o.preco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
          </li>
        ))}
      </ol>
      {aviso && (
        <p role={aviso.ok ? "status" : "alert"} className={`mt-3 text-xs ${aviso.ok ? "text-ok" : "text-erro"}`}>
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
