"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import type { Temas } from "@/lib/arte-temas";

/**
 * Arte "Achado" de 1 oferta (story ou post) ou de 3 ofertas (post "3 achados de hoje"),
 * gerada no servidor com o tema escolhido, para baixar em PNG.
 */
export function ArteOfertaModal({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const tres = ids.length === 3;
  const [temas, setTemas] = useState<Temas | null>(null);
  const [tema, setTema] = useState("");
  const [formato, setFormato] = useState<"story" | "feed">(tres ? "feed" : "story");
  const [categoria, setCategoria] = useState("");
  const [categoriaUsada, setCategoriaUsada] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [baixando, setBaixando] = useState(false);
  const [erroBaixar, setErroBaixar] = useState("");

  useEffect(() => {
    const fechar = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [onClose]);

  useEffect(() => {
    fetch("/api/arte/temas")
      .then((r) => r.json())
      .then((d: Temas) => {
        setTemas(d);
        setTema(d.padrao);
      })
      .catch(() => setErro("Não deu para carregar os temas."));
  }, []);

  // A categoria so vai para a arte 400ms depois de parar de digitar
  useEffect(() => {
    const t = setTimeout(() => setCategoriaUsada(categoria.trim()), 400);
    return () => clearTimeout(t);
  }, [categoria]);

  const qs = new URLSearchParams({ ids: ids.join(","), formato, tema, categoria: categoriaUsada }).toString();
  useEffect(() => {
    setCarregando(true);
    setErro("");
  }, [qs]);
  const tamanho = formato === "feed" ? "1080×1350" : "1080×1920";

  // POST: so o download reserva o numero do achado
  async function baixar() {
    setBaixando(true);
    setErroBaixar("");
    try {
      const r = await fetch("/api/arte", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: ids.join(","), formato, tema, categoria: categoriaUsada }),
      }).catch(() => null);
      if (!r?.ok) return setErroBaixar("Não deu para gerar a arte. Tente de novo.");
      const url = URL.createObjectURL(await r.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || "arte.png";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="arte-titulo"
        className="caixa hachura grid max-h-[95vh] w-full max-w-3xl grid-cols-1 gap-6 overflow-auto p-6 md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-center md:col-span-6">
          {tema && !erro && (
            <img
              src={`/api/arte?${qs}`}
              alt="Prévia da arte"
              onLoad={() => setCarregando(false)}
              onError={() => {
                setCarregando(false);
                setErro("Não deu para gerar a arte.");
              }}
              className={`max-h-[520px] w-auto rounded-[16px] border border-linha shadow-[var(--sombra-alta)] transition-opacity ${carregando ? "opacity-50" : ""}`}
            />
          )}
          {erro && <p className="text-sm text-tinta-2">{erro}</p>}
        </div>

        <div className="flex flex-col justify-between md:col-span-6">
          <div>
            <div className="flex items-center justify-between">
              <p className="sobrelinha">{tres ? "POST · 3 ACHADOS DE HOJE" : "ARTE DO ACHADO"}</p>
              <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg border border-linha text-tinta-3 hover:text-tinta" aria-label="Fechar">
                <X className="h-4 w-4" />
              </button>
            </div>
            <h2 id="arte-titulo" className="mt-2 font-display text-2xl font-bold text-tinta">
              {tres ? "Seus 3 achados num post só." : "Criativo pronto sem abrir o Canva."}
            </h2>
            <p className="mt-1 text-sm text-tinta-2">Cores e arte de fundo vêm do tema. Edite os temas em Redes → Arte do story.</p>

            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-tinta-3">Tema</span>
                <select value={tema} onChange={(e) => setTema(e.target.value)} className="campo text-sm" disabled={!temas}>
                  {temas?.temas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                      {t.id === temas.padrao ? " (padrão)" : ""}
                    </option>
                  ))}
                </select>
              </label>

              {!tres && (
                <div>
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-tinta-3">Formato</span>
                  <div role="radiogroup" aria-label="Formato" className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ["story", "Story 9:16"],
                        ["feed", "Post 4:5"],
                      ] as const
                    ).map(([f, nome]) => (
                      <button
                        key={f}
                        type="button"
                        role="radio"
                        aria-checked={formato === f}
                        onClick={() => setFormato(f)}
                        className={`h-10 rounded-[10px] border text-xs font-semibold ${
                          formato === f ? "border-acao bg-acao text-acao-texto" : "border-linha bg-superficie text-tinta-2"
                        }`}
                      >
                        {nome}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-tinta-3">Categoria</span>
                <input
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  maxLength={24}
                  placeholder={tres ? "Ex.: BORA!" : "Ex.: Verão"}
                  className="campo text-sm"
                />
                <span className="mt-1 block text-xs text-tinta-3">
                  {tres ? "Aparece ao lado do selo de preço." : "Aparece antes do “ACHADO 0N”, que é numerado sozinho a cada dia."}
                </span>
              </label>
            </div>
          </div>

          <button
            type="button"
            onClick={baixar}
            disabled={!tema || baixando}
            className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            <span>{baixando ? "Gerando..." : `Baixar PNG (${tamanho})`}</span>
          </button>
          {erroBaixar && (
            <p role="alert" className="mt-2 text-xs text-erro">
              {erroBaixar}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
