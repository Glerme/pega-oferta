"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Send } from "lucide-react";

type Canal = { id: string; nome: string; so_lembrete: boolean };
type Modo = "fila" | "agora" | "agendar";

const MODOS: Array<[Modo, string]> = [
  ["fila", "Pôr na fila do Buffer"],
  ["agora", "Enviar agora"],
  ["agendar", "Agendar"],
];

const rotulo = "mb-1.5 block text-xs font-semibold uppercase tracking-wider text-tinta-3";

/**
 * Post de feed do Instagram pelo Buffer: canal, legenda editavel e como enviar (fila, agora ou agendar).
 * children: o botao de download, que fica ao lado do "Mandar ao Buffer". titulo: capa do carrossel (2 ou mais ofertas).
 */
export function FeedBuffer({
  ids,
  tema,
  categoria,
  titulo = "",
  children,
}: {
  ids: string[];
  tema: string;
  categoria: string;
  titulo?: string;
  children?: ReactNode;
}) {
  const [canais, setCanais] = useState<Canal[]>([]);
  const [canal, setCanal] = useState("");
  const [legenda, setLegenda] = useState("");
  const [modoTeste, setModoTeste] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState("");
  // Oferta invalida ou carrossel fora do limite: nao deixa mandar
  const [bloqueio, setBloqueio] = useState("");
  // Legenda mexida pelo dono: mudar a ordem ou o titulo nao apaga o que ele escreveu
  const editada = useRef(false);
  const [refazer, setRefazer] = useState(0);
  const [mexeu, setMexeu] = useState(false);
  const [modo, setModo] = useState<Modo>("fila");
  const [quando, setQuando] = useState("");
  const [mandando, setMandando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const chaveIds = ids.join(",");

  useEffect(() => {
    setCarregando(true);
    setAviso(null);
    fetch(`/api/buffer/feed?${new URLSearchParams({ ids: chaveIds, titulo })}`)
      .then((r) => r.json())
      .then((d: { legenda: string; erro: string; canais: Canal[]; erro_canais: string; modo_teste: boolean }) => {
        if (!editada.current) setLegenda(d.legenda);
        setCanais(d.canais);
        setCanal((atual) => (d.canais.some((c) => c.id === atual) ? atual : d.canais[0]?.id || ""));
        setModoTeste(d.modo_teste);
        setBloqueio(d.erro);
        setErroCarga(d.erro_canais);
      })
      .catch(() => setErroCarga("Não deu para carregar a legenda e os canais."))
      .finally(() => setCarregando(false));
  }, [chaveIds, titulo, refazer]);

  const lembrete = canais.find((c) => c.id === canal)?.so_lembrete;
  const pronto = !carregando && !bloqueio && legenda.trim() && (canal || modoTeste) && (modo !== "agendar" || quando);

  async function mandar() {
    setMandando(true);
    setAviso(null);
    try {
      const r = await fetch("/api/buffer/feed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids,
          canal_id: canal,
          tema,
          categoria,
          titulo,
          legenda,
          // datetime-local vem na hora do navegador: vira ISO aqui
          envio: { modo, quando: modo === "agendar" && quando ? new Date(quando).toISOString() : undefined },
        }),
      }).catch(() => null);
      const d = (await r?.json().catch(() => null)) as { ok?: boolean; detalhe?: string } | null;
      setAviso({ ok: Boolean(d?.ok), texto: d?.detalhe || "Não deu para mandar ao Buffer." });
    } finally {
      setMandando(false);
    }
  }

  return (
    <div className="mt-3 space-y-2.5 border-t border-linha pt-3">
      <span className={rotulo}>Post no feed pelo Buffer</span>
      {bloqueio && (
        <p role="alert" className="rounded-[10px] bg-erro-suave px-3 py-2 text-xs font-medium text-erro">
          {bloqueio}
        </p>
      )}
      {erroCarga && (
        <p role="alert" className="text-xs text-erro">
          {erroCarga}
        </p>
      )}
      {!carregando && !canais.length && !modoTeste && !erroCarga && (
        <p className="text-xs text-tinta-3">Conecte um Instagram no Buffer em Redes para mandar o post.</p>
      )}
      {canais.length === 1 && (
        <p className="text-xs text-tinta-2">
          Instagram · {canais[0].nome}
          {canais[0].so_lembrete ? " (lembrete)" : ""}
        </p>
      )}
      {canais.length > 1 && (
        <select value={canal} onChange={(e) => setCanal(e.target.value)} className="campo text-sm" aria-label="Canal do Instagram">
          {canais.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
              {c.so_lembrete ? " (lembrete)" : ""}
            </option>
          ))}
        </select>
      )}

      <label className="block">
        <span className={rotulo}>Legenda</span>
        <textarea
          value={legenda}
          onChange={(e) => {
            editada.current = true;
            setMexeu(true);
            setLegenda(e.target.value);
          }}
          rows={4}
          maxLength={2200}
          disabled={carregando}
          aria-describedby="feed-legenda-ajuda"
          className="campo resize-y text-sm"
        />
        <span id="feed-legenda-ajuda" className="mt-1 flex justify-between gap-2 text-xs text-tinta-3">
          <span>#publi é obrigatório e vem primeiro. Sem link: o post manda para a bio.</span>
          <span className="flex shrink-0 gap-2">
            {mexeu && (
              <button
                type="button"
                onClick={() => {
                  editada.current = false;
                  setMexeu(false);
                  setRefazer((n) => n + 1);
                }}
                className="font-semibold text-tinta-2 underline"
              >
                Refazer
              </button>
            )}
            <span className="num">{legenda.length}/2200</span>
          </span>
        </span>
      </label>

      <div>
        <div role="radiogroup" aria-label="Como enviar" className="grid grid-cols-3 gap-2">
          {MODOS.map(([valor, nome]) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={modo === valor}
              onClick={() => setModo(valor)}
              className={`min-h-10 rounded-[10px] border px-2 py-1.5 text-xs font-semibold leading-tight ${
                modo === valor ? "border-acao bg-acao text-acao-texto" : "border-linha bg-superficie text-tinta-2"
              }`}
            >
              {nome}
            </button>
          ))}
        </div>
        {modo === "agendar" && (
          <input
            type="datetime-local"
            value={quando}
            onChange={(e) => setQuando(e.target.value)}
            aria-label="Data e hora do post"
            className="campo mt-2 text-sm"
          />
        )}
        <p className="mt-1.5 text-xs text-tinta-3">
          {modoTeste
            ? "Modo teste ligado: nada vai ao Buffer, o envio só é simulado."
            : lembrete
              ? "Conta pessoal: o Buffer avisa no seu celular e você posta."
              : "O Buffer publica sozinho no Instagram."}
        </p>
      </div>

      <div className={`grid gap-2 ${children ? "grid-cols-2" : "grid-cols-1"}`}>
        {children}
        <button
          type="button"
          onClick={mandar}
          disabled={!pronto || mandando}
          className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border border-linha-forte bg-superficie px-2 text-sm font-semibold text-tinta hover:border-tinta-3 disabled:opacity-60"
        >
          <Send className="h-4 w-4" />
          <span>{mandando ? "Mandando..." : "Mandar ao Buffer"}</span>
        </button>
      </div>
      {aviso && (
        <p role={aviso.ok ? "status" : "alert"} className={`text-xs ${aviso.ok ? "text-ok" : "text-erro"}`}>
          {aviso.texto}
        </p>
      )}
    </div>
  );
}
