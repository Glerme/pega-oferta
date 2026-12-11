"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Temas } from "@/lib/arte-temas";
import { FeedBuffer } from "@/components/feed-buffer";

export type OfertaCarrossel = { id: string; titulo: string; imagem_url: string; preco: number };

const rotulo = "mb-1 block text-xs font-semibold uppercase tracking-wider text-tinta-3";
const TITULO_PADRAO = "ACHADOS DO DIA";

/**
 * Carrossel do feed: capa com titulo editavel, 1 oferta por slide (1/N) e o slide final de CTA.
 * O dono reordena as ofertas marcadas aqui; o envio e o mesmo do post de 1 produto (FeedBuffer).
 */
export function CarrosselModal({
  ofertas: iniciais,
  onClose,
  onMudar,
}: {
  ofertas: OfertaCarrossel[];
  onClose: () => void;
  /** Nova ordem (ou oferta tirada), para a marcacao da lista acompanhar. */
  onMudar: (ids: string[]) => void;
}) {
  const [ofertas, setOfertas] = useState(iniciais);
  const [temas, setTemas] = useState<Temas | null>(null);
  const [tema, setTema] = useState("");
  const [titulo, setTitulo] = useState(TITULO_PADRAO);
  const [categoria, setCategoria] = useState("");
  // Texto vai para a arte 400ms depois de parar de digitar
  const [usados, setUsados] = useState({ titulo: TITULO_PADRAO, categoria: "" });
  const [slide, setSlide] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erroArte, setErroArte] = useState(false);
  const n = ofertas.length;
  const total = n + 1 + (n <= 8 ? 1 : 0);
  const ids = ofertas.map((o) => o.id);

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
      .catch(() => setErroArte(true));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setUsados({ titulo: titulo.trim() || TITULO_PADRAO, categoria: categoria.trim() }), 400);
    return () => clearTimeout(t);
  }, [titulo, categoria]);

  useEffect(() => setSlide((s) => Math.min(s, total - 1)), [total]);

  const qs = new URLSearchParams({ ids: ids.join(","), slide: String(slide), tema, titulo: usados.titulo, categoria: usados.categoria }).toString();
  useEffect(() => {
    setCarregando(true);
    setErroArte(false);
  }, [qs]);

  function mudar(lista: OfertaCarrossel[]) {
    setOfertas(lista);
    onMudar(lista.map((o) => o.id));
  }
  function mover(i: number, d: -1 | 1) {
    const lista = [...ofertas];
    [lista[i], lista[i + d]] = [lista[i + d], lista[i]];
    mudar(lista);
  }

  const nomeSlide = slide === 0 ? "Capa" : slide <= n ? `Oferta ${slide}/${n}` : "Slide final";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="carrossel-titulo"
        className="caixa hachura grid max-h-[95vh] w-full max-w-4xl grid-cols-1 gap-6 overflow-auto p-6 md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center justify-center gap-3 md:col-span-6">
          {n <= 9 && tema && !erroArte && (
            <img
              src={`/api/arte?${qs}`}
              alt={`Prévia: ${nomeSlide}`}
              onLoad={() => setCarregando(false)}
              onError={() => {
                setCarregando(false);
                setErroArte(true);
              }}
              className={`max-h-[520px] w-auto rounded-[16px] border border-linha shadow-[var(--sombra-alta)] transition-opacity ${carregando ? "opacity-50" : ""}`}
            />
          )}
          {erroArte && <p className="text-sm text-tinta-2">Não deu para gerar a arte.</p>}
          {n > 9 && <p className="text-sm text-tinta-2">Tire ofertas para ver a prévia: o carrossel leva até 9.</p>}
          {n <= 9 && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSlide((s) => Math.max(0, s - 1))}
                disabled={slide === 0}
                aria-label="Slide anterior"
                className="grid h-9 w-9 place-items-center rounded-lg border border-linha text-tinta-2 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="num min-w-28 text-center text-xs font-semibold text-tinta-2" aria-live="polite">
                {nomeSlide} · {slide + 1} de {total}
              </span>
              <button
                type="button"
                onClick={() => setSlide((s) => Math.min(total - 1, s + 1))}
                disabled={slide >= total - 1}
                aria-label="Próximo slide"
                className="grid h-9 w-9 place-items-center rounded-lg border border-linha text-tinta-2 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col md:col-span-6">
          <div className="flex items-center justify-between">
            <p className="sobrelinha">CARROSSEL · {n} OFERTAS</p>
            <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg border border-linha text-tinta-3 hover:text-tinta" aria-label="Fechar">
              <X className="h-4 w-4" />
            </button>
          </div>
          <h2 id="carrossel-titulo" className="mt-2 font-display text-2xl font-bold text-tinta">
            Capa, uma oferta por slide e o convite para a bio.
          </h2>

          <div className="mt-5 space-y-4">
            <label className="block">
              <span className={rotulo}>Título da capa</span>
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={40} className="campo text-sm" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={rotulo}>Tema</span>
                <select value={tema} onChange={(e) => setTema(e.target.value)} className="campo text-sm" disabled={!temas}>
                  {temas?.temas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                      {t.id === temas.padrao ? " (padrão)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={rotulo}>Categoria</span>
                <input value={categoria} onChange={(e) => setCategoria(e.target.value)} maxLength={24} placeholder="Seleção de hoje" className="campo text-sm" />
              </label>
            </div>

            <div>
              <span className={rotulo}>Ordem das ofertas</span>
              <ol className="space-y-1.5">
                {ofertas.map((o, i) => (
                  <li key={o.id} className="flex items-center gap-2 rounded-[10px] border border-linha bg-superficie px-2 py-1.5">
                    <span className="num w-5 text-center text-xs font-bold text-tinta-3">{i + 1}</span>
                    {o.imagem_url ? <img src={o.imagem_url} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" /> : null}
                    <span className="min-w-0 flex-1 truncate text-xs text-tinta">{o.titulo}</span>
                    <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir ${o.titulo}`} className="grid h-7 w-7 place-items-center rounded-md text-tinta-3 hover:text-tinta disabled:opacity-30">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => mover(i, 1)} disabled={i === n - 1} aria-label={`Descer ${o.titulo}`} className="grid h-7 w-7 place-items-center rounded-md text-tinta-3 hover:text-tinta disabled:opacity-30">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => mudar(ofertas.filter((x) => x.id !== o.id))}
                      disabled={n <= 2}
                      aria-label={`Tirar ${o.titulo}`}
                      className="grid h-7 w-7 place-items-center rounded-md text-tinta-3 hover:text-erro disabled:opacity-30"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ol>
              {n === 9 && <p className="mt-1.5 text-xs text-tinta-2">Com 9 ofertas o slide final (CTA) cai: o Instagram aceita até 10 imagens.</p>}
            </div>
          </div>

          <FeedBuffer ids={ids} tema={tema} categoria={usados.categoria} titulo={usados.titulo} />
        </div>
      </div>
    </div>
  );
}
