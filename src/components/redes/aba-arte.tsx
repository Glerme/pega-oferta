"use client";

import { useEffect, useRef, useState } from "react";
import { AlignCenter, AlignLeft, AlignRight, ChevronLeft, ChevronRight, Heart, ImagePlus, Send, Trash2 } from "lucide-react";
import { botao, botaoForte, reais, type Acao, type Estado, type Layout, type Modelo } from "./comum";
import { EditorTemas } from "./temas-arte";
import type { Temas } from "@/lib/arte-temas";

const CORES = ["#b45309", "#e11d48", "#db2777", "#7c3aed", "#2563eb", "#0891b2", "#059669", "#0f0f0f"];

/** Miniatura de cada modelo de arte, desenhada com a cor escolhida. */
function Miniatura({ layout, cor, escuro }: { layout: Layout; cor: string; escuro: boolean }) {
  const fundo = escuro ? "#141210" : "#f7f5f0";
  const texto = escuro ? "#f5f1ea" : "#181614";
  const linha = (w: string, c = texto, h = 3) => <span className="block rounded-full" style={{ width: w, height: h, background: c, opacity: 0.85 }} />;
  if (layout === "vitrine") {
    return (
      <span className="flex h-full w-full flex-col bg-white">
        <span className="flex flex-1 items-center justify-center">
          <span className="h-9 w-9 rounded-[6px] bg-[#d9d4cc]" />
        </span>
        <span className="flex flex-col gap-1 rounded-t-[8px] px-2 pb-2 pt-2" style={{ background: escuro ? "#141210" : cor }}>
          {linha("70%", "#ffffff", 2)}
          {linha("55%", escuro ? cor : "#ffffff", 5)}
          <span className="mt-0.5 block h-2.5 rounded-full bg-white" />
        </span>
      </span>
    );
  }
  if (layout === "achado") {
    return (
      <span className="flex h-full w-full flex-col gap-1 bg-[#0d0e12] px-2 py-3">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[#e5242b]" />
          {linha("40%", "#ffffff", 2)}
        </span>
        {linha("50%", "#e5242b", 2)}
        {linha("80%", "#ffffff", 3)}
        <span className="flex flex-1 items-center justify-center rounded-[5px] bg-white">
          <span className="h-6 w-6 rounded-[4px] bg-[#d9d4cc]" />
        </span>
        <span className="mx-auto block h-2 w-[70%] rounded-full bg-[#e5242b]" />
        {linha("60%", "#ffffff", 5)}
      </span>
    );
  }
  if (layout === "etiqueta") {
    return (
      <span className="flex h-full w-full flex-col items-center gap-1.5 px-2 py-3" style={{ background: fundo }}>
        <span className="h-10 w-10 rounded-full bg-white" style={{ border: `2px solid ${cor}` }} />
        {linha("70%", texto, 2)}
        <span className="my-auto block h-4 w-[70%] -rotate-6 rounded-[3px]" style={{ background: cor }} />
        {linha("60%", texto, 3)}
      </span>
    );
  }
  return (
    <span className="flex h-full w-full flex-col gap-1 px-2 py-3" style={{ background: fundo }}>
      <span className="flex flex-1 items-center justify-center rounded-[5px] bg-white">
        <span className="h-7 w-7 rounded-[4px] bg-[#d9d4cc]" />
      </span>
      {linha("80%", texto, 2)}
      {linha("55%", cor, 5)}
      <span className="block h-3 rounded-[3px]" style={{ background: escuro ? cor : "#1c1917" }} />
    </span>
  );
}

export function AbaArte({
  estado,
  modelo,
  setModelo,
  acao,
  ocupado,
  avisar,
}: {
  estado: Estado;
  modelo: Modelo;
  setModelo: (m: Modelo) => void;
  acao: Acao;
  ocupado: string;
  avisar: (texto: string) => void;
}) {
  const [indice, setIndice] = useState(0);
  const [previa, setPrevia] = useState("");
  const [gerando, setGerando] = useState(false);
  const [barras, setBarras] = useState(true);
  const [formato, setFormato] = useState<"story" | "feed">("story");
  // Qual story a previa mostra: automatico, com a area do adesivo de link ou o fixo do grupo
  const [tipo, setTipo] = useState<"auto" | "sticker" | "grupo">("auto");
  const canaisInstagram = estado.canais.filter((c) => c.rede === "instagram" && !c.bloqueado);
  const [canalGrupo, setCanalGrupo] = useState("");
  const [temas, setTemas] = useState<Temas | null>(null);
  const [temasSalvos, setTemasSalvos] = useState<Temas | null>(null);
  const [editando, setEditando] = useState("");
  const [salvandoTemas, setSalvandoTemas] = useState(false);
  const achado = modelo.layout === "achado";
  const temaEditado = temas?.temas.find((t) => t.id === editando) || temas?.temas[0];
  const urlAtual = useRef("");
  const exemplo = estado.exemplos[indice];
  const salvo = JSON.stringify(modelo) === JSON.stringify(estado.modelo);
  const instagram = estado.canais.find((c) => c.rede === "instagram");
  const perfil = (modelo.arroba || instagram?.nome || "seuperfil").replace(/^@/, "");

  function mudar<K extends keyof Modelo>(campo: K, valor: Modelo[K]) {
    setModelo({ ...modelo, [campo]: valor });
  }

  useEffect(() => {
    fetch("/api/arte/temas")
      .then((r) => r.json())
      .then((d: Temas) => {
        const t = { padrao: d.padrao, temas: d.temas };
        setTemas(t);
        setTemasSalvos(t);
        setEditando(t.padrao);
      })
      .catch(() => avisar("Não deu para carregar os temas."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function salvarTemas() {
    if (!temas) return;
    setSalvandoTemas(true);
    try {
      const r = await fetch("/api/arte/temas", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(temas) });
      const d = (await r.json().catch(() => ({}))) as Temas & { erro?: string };
      if (!r.ok) return avisar(d.erro || "Não deu para salvar os temas.");
      setTemas(d);
      setTemasSalvos(d);
    } finally {
      setSalvandoTemas(false);
    }
  }

  // Previa ao vivo: refaz 500ms depois da ultima mudanca (modelo, tema, formato ou oferta)
  useEffect(() => {
    const t = setTimeout(async () => {
      setGerando(true);
      try {
        const r = await fetch("/api/buffer/previa", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            modelo,
            oferta_id: exemplo?.id,
            sticker: tipo === "sticker",
            grupo: tipo === "grupo",
            ...(achado && temaEditado ? { tema: temaEditado, formato: tipo === "auto" ? formato : "story" } : {}),
          }),
        });
        if (!r.ok) return;
        const url = URL.createObjectURL(await r.blob());
        if (urlAtual.current) URL.revokeObjectURL(urlAtual.current);
        urlAtual.current = url;
        setPrevia(url);
      } finally {
        setGerando(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [modelo, exemplo?.id, achado, temaEditado, formato, tipo]);

  function escolherLogo(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(arquivo.type)) return avisar("Use um logo em PNG, JPG, WebP ou SVG.");
    if (arquivo.size > 512 * 1024) return avisar("Logo grande demais (máximo 512 KB).");
    const leitor = new FileReader();
    leitor.onload = () => mudar("logo", String(leitor.result || ""));
    leitor.readAsDataURL(arquivo);
  }

  const rotulo = "text-[13px] font-semibold text-tinta";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* CONTROLES */}
      <div className="caixa divide-y divide-linha">
        <div className="p-5">
          <h3 className={rotulo}>Modelo</h3>
          <div role="radiogroup" aria-label="Modelo da arte" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["achado", "Achado", "Perfil, ACHADO 0N, foto no cartão e preço grande, nas cores do tema"],
                ["cartao", "Cartão", "Foto num cartão, preço e chamada embaixo"],
                ["vitrine", "Vitrine", "Foto grande e faixa colorida com o preço"],
                ["etiqueta", "Etiqueta", "Preço numa etiqueta de loja inclinada"],
              ] as const
            ).map(([id, nome, desc]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={modelo.layout === id}
                title={desc}
                onClick={() => mudar("layout", id)}
                className={`group flex flex-col items-center gap-2 rounded-[14px] p-2 text-left transition ${
                  modelo.layout === id ? "bg-rebaixo ring-2 ring-tinta" : "hover:bg-rebaixo"
                }`}
              >
                <span className="block aspect-[9/16] w-full max-w-[96px] overflow-hidden rounded-[10px] ring-1 ring-linha transition group-hover:-translate-y-0.5">
                  <Miniatura layout={id} cor={modelo.cor} escuro={modelo.tema === "escuro"} />
                </span>
                <span className="text-xs font-semibold text-tinta">{nome}</span>
              </button>
            ))}
          </div>
        </div>

        {achado ? (
          temas && (
            <EditorTemas
              temas={temas}
              setTemas={setTemas}
              editando={temaEditado?.id || ""}
              setEditando={setEditando}
              mudou={JSON.stringify(temas) !== JSON.stringify(temasSalvos)}
              salvando={salvandoTemas}
              salvar={salvarTemas}
              desfazer={() => setTemas(temasSalvos)}
              avisar={avisar}
            />
          )
        ) : (
        <div className="grid gap-5 p-5 sm:grid-cols-[auto_1fr]">
          <div>
            <h3 className={rotulo}>Tema</h3>
            <div role="radiogroup" aria-label="Tema da arte" className="mt-2 inline-flex gap-1 rounded-[12px] bg-rebaixo p-1">
              {(["claro", "escuro"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={modelo.tema === t}
                  onClick={() => mudar("tema", t)}
                  className={`inline-flex h-9 items-center gap-2 rounded-[9px] px-3 text-xs font-semibold transition ${
                    modelo.tema === t ? "bg-superficie text-tinta shadow-sm" : "text-tinta-3 hover:text-tinta"
                  }`}
                >
                  <span className={`h-4 w-3 rounded-[3px] ring-1 ring-linha-forte ${t === "claro" ? "bg-[#f7f5f0]" : "bg-[#141210]"}`} />
                  {t === "claro" ? "Claro" : "Escuro"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 className={rotulo}>Cor de destaque</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {CORES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Cor ${c}`}
                  aria-pressed={modelo.cor === c}
                  onClick={() => mudar("cor", c)}
                  className={`h-8 w-8 rounded-full transition hover:scale-110 ${modelo.cor === c ? "ring-2 ring-tinta ring-offset-2 ring-offset-superficie" : ""}`}
                  style={{ background: c }}
                />
              ))}
              <label
                className={`relative h-8 w-8 cursor-pointer overflow-hidden rounded-full ring-1 ring-linha-forte ${
                  CORES.includes(modelo.cor) ? "" : "ring-2 ring-tinta ring-offset-2 ring-offset-superficie"
                }`}
                title="Outra cor"
                style={CORES.includes(modelo.cor) ? undefined : { background: modelo.cor }}
              >
                <input type="color" value={modelo.cor} onChange={(e) => mudar("cor", e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label="Outra cor" />
                {CORES.includes(modelo.cor) && <span className="grid h-full w-full place-items-center text-sm text-tinta-3">+</span>}
              </label>
              <span className="num ml-1 text-xs text-tinta-3">{modelo.cor}</span>
            </div>
          </div>
        </div>
        )}

        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className={rotulo}>Logo</h3>
              <p id="logo-regra" className="text-xs text-tinta-3">
                PNG, JPG, WebP ou SVG, até 512 KB
              </p>
            </div>
            <span className="flex gap-2">
              <label className={`${botao} cursor-pointer`}>
                <ImagePlus className="h-3.5 w-3.5" /> {modelo.logo ? "Trocar" : "Enviar logo"}
                <input
                  type="file"
                  aria-describedby="logo-regra"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={(e) => escolherLogo(e.target.files?.[0])}
                />
              </label>
              {modelo.logo && (
                <button type="button" className={botao} onClick={() => mudar("logo", "")}>
                  <Trash2 className="h-3.5 w-3.5" /> Tirar
                </button>
              )}
            </span>
          </div>
          {modelo.logo && (
            <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr_1fr] sm:items-center">
              <span className="grid h-16 w-24 place-items-center rounded-[10px] bg-rebaixo p-2">
                <img src={modelo.logo} alt="Seu logo" className="max-h-full max-w-full object-contain" />
              </span>
              <div role="radiogroup" aria-label="Posição do logo" className="inline-flex gap-1 rounded-[12px] bg-rebaixo p-1">
                {(
                  [
                    ["esquerda", AlignLeft, "Esquerda"],
                    ["centro", AlignCenter, "Centro"],
                    ["direita", AlignRight, "Direita"],
                  ] as const
                ).map(([p, Icone, nome]) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={modelo.logo_posicao === p}
                    aria-label={nome}
                    title={nome}
                    onClick={() => mudar("logo_posicao", p)}
                    className={`grid h-9 flex-1 place-items-center rounded-[9px] transition ${
                      modelo.logo_posicao === p ? "bg-superficie text-tinta shadow-sm" : "text-tinta-3 hover:text-tinta"
                    }`}
                  >
                    <Icone className="h-4 w-4" />
                  </button>
                ))}
              </div>
              <label className="block">
                <span className="flex justify-between text-xs font-semibold text-tinta-2">
                  Tamanho <span className="num font-normal text-tinta-3">{`${modelo.logo_altura}px`}</span>
                </span>
                <input
                  type="range"
                  min={50}
                  max={200}
                  step={5}
                  value={modelo.logo_altura}
                  onChange={(e) => mudar("logo_altura", Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--sec-redes-fg)]"
                />
              </label>
            </div>
          )}
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-3">
          {achado && (
            <label className="block sm:col-span-3">
              <span className={rotulo}>Nome do perfil</span>
              <input value={modelo.nome_perfil} onChange={(e) => mudar("nome_perfil", e.target.value)} placeholder="Ex.: Promo Ninja" className="campo mt-1.5 w-full text-sm" maxLength={40} />
            </label>
          )}
          <label className="block">
            <span className={rotulo}>@ do perfil</span>
            <input value={modelo.arroba} onChange={(e) => mudar("arroba", e.target.value)} placeholder="@seuperfil" className="campo mt-1.5 w-full text-sm" maxLength={31} />
          </label>
          <label className="block">
            <span className={rotulo}>Chamada</span>
            <input value={modelo.chamada} onChange={(e) => mudar("chamada", e.target.value)} className="campo mt-1.5 w-full text-sm" maxLength={28} />
          </label>
          <label className="block">
            <span className={rotulo}>Linha de baixo</span>
            <input value={modelo.subchamada} onChange={(e) => mudar("subchamada", e.target.value)} className="campo mt-1.5 w-full text-sm" maxLength={40} />
          </label>
          <p className="text-xs leading-relaxed text-tinta-3 sm:col-span-3">
            O Instagram não deixa nenhuma API pôr o adesivo de link no story. No envio automático a arte chama para o seu grupo e o link fica na bio.
            No envio “com link sticker” a arte deixa a área do adesivo livre e o Buffer avisa no seu celular para você colar o link.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <span className="text-xs text-tinta-3">{salvo ? "Os próximos stories saem assim." : "Mudanças ainda não salvas."}</span>
          <span className="flex gap-2">
            {!salvo && (
              <button type="button" className={botao} onClick={() => setModelo(estado.modelo)}>
                Desfazer
              </button>
            )}
            <button
              type="button"
              className={botaoForte}
              disabled={!!ocupado || salvo}
              onClick={() => acao("salvar_modelo", { modelo }, "Modelo salvo. Os próximos stories saem assim.")}
            >
              {salvo ? "Modelo salvo" : ocupado === "salvar_modelo" ? "Salvando..." : "Salvar modelo"}
            </button>
          </span>
        </div>
      </div>

      {/* CELULAR */}
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="mx-auto w-full max-w-[300px]">
          <div className="relative aspect-[9/19.5] overflow-hidden rounded-[46px] bg-[#0f0f0f] p-[9px] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.55)]">
            <div className="relative h-full w-full overflow-hidden rounded-[38px] bg-[#1c1917]">
              {previa ? (
                <img
                  src={previa}
                  alt="Prévia do story"
                  className={`absolute inset-x-0 top-1/2 w-full -translate-y-1/2 transition-opacity duration-300 ${gerando ? "opacity-70" : "opacity-100"}`}
                />
              ) : (
                <span className="grid h-full place-items-center text-xs text-white/60">Gerando prévia...</span>
              )}
              {barras && previa && (
                <>
                  <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/40 to-transparent px-3.5 pb-8 pt-9">
                    <div className="flex gap-1">
                      <span className="h-[2px] flex-1 rounded-full bg-white" />
                      <span className="h-[2px] flex-1 rounded-full bg-white/40" />
                      <span className="h-[2px] flex-1 rounded-full bg-white/40" />
                    </div>
                    <div className="mt-2.5 flex items-center gap-2 text-[11px] font-semibold text-white">
                      <span className="grid h-7 w-7 place-items-center overflow-hidden rounded-full bg-white/20 text-[10px] ring-2 ring-[#d62976]">
                        {instagram?.avatar ? <img src={instagram.avatar} alt="" className="h-full w-full object-cover" /> : perfil.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="truncate">{perfil}</span>
                      <span className="font-normal text-white/70">agora</span>
                    </div>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-center gap-2.5 bg-gradient-to-t from-black/40 to-transparent px-3.5 pb-6 pt-10">
                    <span className="flex-1 rounded-full border border-white/70 px-3 py-2 text-[11px] text-white">Enviar mensagem</span>
                    <Heart className="h-5 w-5 text-white" />
                    <Send className="h-5 w-5 text-white" />
                  </div>
                </>
              )}
              <span className="absolute left-1/2 top-2.5 h-[22px] w-[84px] -translate-x-1/2 rounded-full bg-black" />
            </div>
          </div>

          {/* Troca a oferta da previa */}
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              className={`${botao} w-9 shrink-0 px-0`}
              disabled={indice <= 0}
              onClick={() => setIndice((i) => i - 1)}
              aria-label="Oferta anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1 text-center">
              {exemplo ? (
                <>
                  <span className="block truncate text-xs font-semibold text-tinta">{exemplo.titulo}</span>
                  <span className="num block text-[11px] text-tinta-3">
                    {`${reais(exemplo.preco)} · oferta ${indice + 1} de ${estado.exemplos.length}`}
                  </span>
                </>
              ) : (
                <span className="text-xs text-tinta-3">Oferta de exemplo</span>
              )}
            </div>
            <button
              type="button"
              className={`${botao} w-9 shrink-0 px-0`}
              disabled={indice >= estado.exemplos.length - 1}
              onClick={() => setIndice((i) => i + 1)}
              aria-label="Próxima oferta"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div role="radiogroup" aria-label="Story da prévia" className="mt-3 flex justify-center gap-1 rounded-[12px] bg-rebaixo p-1">
            {(
              [
                ["auto", "Automático"],
                ["sticker", "Link sticker"],
                ["grupo", "Grupo"],
              ] as const
            ).map(([t, nome]) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={tipo === t}
                onClick={() => setTipo(t)}
                className={`h-8 flex-1 rounded-[9px] text-xs font-semibold transition ${tipo === t ? "bg-superficie text-tinta shadow-sm" : "text-tinta-3 hover:text-tinta"}`}
              >
                {nome}
              </button>
            ))}
          </div>
          {achado && tipo === "auto" && (
            <div role="radiogroup" aria-label="Formato da prévia" className="mt-3 flex justify-center gap-1 rounded-[12px] bg-rebaixo p-1">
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
                  className={`h-8 flex-1 rounded-[9px] text-xs font-semibold transition ${formato === f ? "bg-superficie text-tinta shadow-sm" : "text-tinta-3 hover:text-tinta"}`}
                >
                  {nome}
                </button>
              ))}
            </div>
          )}
          {tipo === "grupo" && (
            <div className="mt-3 rounded-[12px] border border-linha p-3">
              <p className="text-xs text-tinta-2">
                Story “Entrar no grupo grátis” no tema padrão. Vai como lembrete, com o link do grupo (Ofertas → Configuração de ofertas) no texto para colar no adesivo.
              </p>
              {canaisInstagram.length > 1 && (
                <select
                  value={canalGrupo || canaisInstagram[0].id}
                  onChange={(e) => setCanalGrupo(e.target.value)}
                  className="campo mt-2 w-full text-sm"
                  aria-label="Canal do Instagram"
                >
                  {canaisInstagram.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className={`${botaoForte} mt-2 w-full`}
                disabled={!!ocupado || canaisInstagram.length === 0}
                onClick={() =>
                  acao(
                    "story_grupo",
                    { canal_id: canalGrupo || canaisInstagram[0]?.id },
                    "Story do grupo enviado: o Buffer vai avisar no seu celular para você colar o link no adesivo."
                  )
                }
              >
                {ocupado.startsWith("story_grupo") ? "Mandando..." : canaisInstagram.length ? "Mandar ao Buffer" : "Conecte um Instagram no Buffer"}
              </button>
            </div>
          )}
          <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 text-xs text-tinta-3">
            <input type="checkbox" checked={barras} onChange={(e) => setBarras(e.target.checked)} className="accent-[var(--sec-redes-fg)]" />
            Mostrar as barras do Instagram
          </label>
        </div>
      </div>
    </div>
  );
}
