"use client";

import { ImagePlus, Plus, Star, Trash2 } from "lucide-react";
import { CAMPOS_PALETA, novoIdTema, PALETAS_PRONTAS, type Paleta, type TemaArte, type Temas } from "@/lib/arte-temas";
import { botao, botaoForte } from "./comum";

function Bolinhas({ paleta }: { paleta: Paleta }) {
  return (
    <span className="flex -space-x-1">
      {(["fundo", "destaque", "texto", "cartao"] as const).map((k) => (
        <span key={k} className="h-4 w-4 rounded-full ring-1 ring-linha-forte" style={{ background: paleta[k] }} />
      ))}
    </span>
  );
}

/** Temas do layout Achado: nome, paleta de 5 cores e arte de fundo opcional. Um deles e o padrao. */
export function EditorTemas({
  temas,
  setTemas,
  editando,
  setEditando,
  mudou,
  salvando,
  salvar,
  desfazer,
  avisar,
}: {
  temas: Temas;
  setTemas: (t: Temas) => void;
  editando: string;
  setEditando: (id: string) => void;
  mudou: boolean;
  salvando: boolean;
  salvar: () => void;
  desfazer: () => void;
  avisar: (texto: string) => void;
}) {
  const tema = temas.temas.find((t) => t.id === editando) || temas.temas[0];
  const rotulo = "text-[13px] font-semibold text-tinta";

  function mudarTema(novo: Partial<TemaArte>) {
    setTemas({ ...temas, temas: temas.temas.map((t) => (t.id === tema.id ? { ...t, ...novo } : t)) });
  }

  function criar() {
    const id = novoIdTema();
    setTemas({ ...temas, temas: [...temas.temas, { ...tema, id, nome: `${tema.nome} (cópia)`.slice(0, 40) }] });
    setEditando(id);
  }

  function excluir() {
    const resto = temas.temas.filter((t) => t.id !== tema.id);
    setTemas({ padrao: temas.padrao === tema.id ? resto[0].id : temas.padrao, temas: resto });
    setEditando(resto[0].id);
  }

  async function enviarFundo(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!/^image\/(png|jpeg|webp)$/.test(arquivo.type)) return avisar("Use uma arte em PNG, JPG ou WebP.");
    if (arquivo.size > 8 * 1024 * 1024) return avisar("Arte grande demais (máximo 8 MB).");
    const base64 = await new Promise<string>((ok) => {
      const leitor = new FileReader();
      leitor.onload = () => ok(String(leitor.result || ""));
      leitor.readAsDataURL(arquivo);
    });
    const r = await fetch("/api/arte/fundos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imagem: base64 }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { arquivo?: string; erro?: string } | undefined;
    if (!r?.ok || !d?.arquivo) return avisar(d?.erro || "Não deu para enviar a arte. Confira a conexão e tente de novo.");
    mudarTema({ fundo_arte: d.arquivo });
  }

  return (
    <div className="divide-y divide-linha">
      <div className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={rotulo}>Temas</h3>
          <button type="button" className={botao} onClick={criar} disabled={temas.temas.length >= 30}>
            <Plus className="h-3.5 w-3.5" /> Novo tema
          </button>
        </div>
        <div role="radiogroup" aria-label="Tema em edição" className="mt-3 flex flex-wrap gap-2">
          {temas.temas.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={t.id === tema.id}
              onClick={() => setEditando(t.id)}
              className={`inline-flex h-9 items-center gap-2 rounded-[10px] px-3 text-xs font-semibold transition ${
                t.id === tema.id ? "bg-rebaixo text-tinta ring-2 ring-tinta" : "text-tinta-2 ring-1 ring-linha hover:bg-rebaixo"
              }`}
            >
              <Bolinhas paleta={t.paleta} />
              {t.nome}
              {t.id === temas.padrao && <Star className="h-3.5 w-3.5 fill-current text-fogo" aria-label="padrão" />}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="block">
          <span className={rotulo}>Nome do tema</span>
          <input value={tema.nome} onChange={(e) => mudarTema({ nome: e.target.value })} className="campo mt-1.5 w-full text-sm" maxLength={40} placeholder="Ex.: Black Friday, Marca X" />
        </label>
        <span className="flex gap-2">
          {temas.padrao === tema.id ? (
            <span className="inline-flex h-9 items-center gap-1.5 px-2 text-xs font-semibold text-tinta-2">
              <Star className="h-3.5 w-3.5 fill-current text-fogo" /> Padrão (Buffer e downloads)
            </span>
          ) : (
            <button type="button" className={botao} onClick={() => setTemas({ ...temas, padrao: tema.id })}>
              <Star className="h-3.5 w-3.5" /> Tornar padrão
            </button>
          )}
          <button type="button" className={botao} onClick={excluir} disabled={temas.temas.length <= 1} aria-label={`Excluir o tema ${tema.nome}`}>
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>

      <div className="p-5">
        <h3 className={rotulo}>Paletas prontas</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          {PALETAS_PRONTAS.map((p) => (
            <button
              key={p.nome}
              type="button"
              onClick={() => mudarTema({ paleta: { ...p.paleta } })}
              className="inline-flex h-9 items-center gap-2 rounded-[10px] px-3 text-xs font-semibold text-tinta-2 ring-1 ring-linha transition hover:bg-rebaixo"
            >
              <Bolinhas paleta={p.paleta} /> {p.nome}
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {CAMPOS_PALETA.map(([campo, nome]) => (
            <label key={campo} className="flex items-center gap-2 rounded-[10px] p-1.5 ring-1 ring-linha">
              <input
                type="color"
                value={tema.paleta[campo]}
                onChange={(e) => mudarTema({ paleta: { ...tema.paleta, [campo]: e.target.value } })}
                className="h-8 w-8 shrink-0 cursor-pointer rounded-[8px] border-0 bg-transparent p-0"
                aria-label={`Cor: ${nome}`}
              />
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-semibold text-tinta">{nome}</span>
                <span className="num block text-[11px] text-tinta-3">{tema.paleta[campo]}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className={rotulo}>Arte de fundo</h3>
            <p id="fundo-regra" className="text-xs text-tinta-3">
              Sua arte fica atrás do layout, cortada em 9:16 ou 4:5. PNG, JPG ou WebP, até 8 MB.
            </p>
          </div>
          <span className="flex gap-2">
            <label className={`${botao} cursor-pointer`}>
              <ImagePlus className="h-3.5 w-3.5" /> {tema.fundo_arte ? "Trocar" : "Enviar arte"}
              <input type="file" aria-describedby="fundo-regra" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => {
                  enviarFundo(e.target.files?.[0]);
                  // Zera para o mesmo arquivo poder ser escolhido de novo depois de "Tirar"
                  e.target.value = "";
                }}
              />
            </label>
            {tema.fundo_arte && (
              <button type="button" className={botao} onClick={() => mudarTema({ fundo_arte: "" })}>
                <Trash2 className="h-3.5 w-3.5" /> Tirar
              </button>
            )}
          </span>
        </div>
        {tema.fundo_arte && (
          <img src={`/api/arte/fundos/${tema.fundo_arte}`} alt="Arte de fundo do tema" className="mt-3 h-28 w-16 rounded-[8px] object-cover ring-1 ring-linha" />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 p-5">
        <span className="text-xs text-tinta-3">{mudou ? "Temas ainda não salvos." : "Temas salvos."}</span>
        <span className="flex gap-2">
          {mudou && (
            <button type="button" className={botao} onClick={desfazer}>
              Desfazer
            </button>
          )}
          <button type="button" className={botaoForte} disabled={salvando || !mudou} onClick={salvar}>
            {salvando ? "Salvando..." : mudou ? "Salvar temas" : "Temas salvos"}
          </button>
        </span>
      </div>
    </div>
  );
}
