"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { extrasMensagemOferta, formatarMensagemOferta, NOMES_LOJAS } from "@/lib/mensagem-oferta";
import { aplicarPalavrasBloqueadas } from "@/lib/filtro-oferta";

export interface OfertaEditavel {
  id: string;
  url_original?: string | null;
  texto_original?: string | null;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_afiliado: string;
  imagem_url: string;
  marca_id?: string;
  criado_em?: string;
}

// Mesmo fallback de src/app/api/ofertas/[id]/disparar/route.ts
const TEMPLATE_PADRAO = "🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n\n🛒 {{link}}";

// pt-BR: "1.299,90" -> 1299.9; "1.299" -> 1299; vazio -> null; inválido -> NaN
export function num(v: string): number | null {
  const t = v.trim();
  if (t === "") return null;
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
  return Number(t);
}

export function EditarOfertaModal({
  oferta,
  onClose,
  onSalvo,
}: {
  oferta: OfertaEditavel;
  onClose: () => void;
  /** Chamado após PATCH ok; o pai recarrega a lista e, se pedido, dispara. */
  onSalvo: (id: string, disparar: boolean) => void;
}) {
  const [f, setF] = useState({
    titulo: oferta.titulo,
    loja: oferta.loja,
    preco: String(oferta.preco),
    preco_antigo: oferta.preco_antigo == null ? "" : String(oferta.preco_antigo),
    desconto_pct: oferta.desconto_pct == null ? "" : String(oferta.desconto_pct),
    cupom: oferta.cupom,
    url_afiliado: oferta.url_afiliado,
    imagem_url: oferta.imagem_url,
  });
  const [marca, setMarca] = useState<{ nome: string; template_mensagem: string } | null>(null);
  const [filtro, setFiltro] = useState({ palavras_bloqueadas: "", substituto_palavras: "" });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    fetch("/api/marcas")
      .then((r) => r.json())
      .then((d: { marcas?: Array<{ id: string; nome: string; template_mensagem: string }> }) =>
        setMarca(d.marcas?.find((m) => m.id === oferta.marca_id) ?? null)
      )
      .catch(() => {});
  }, [oferta.marca_id]);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d: { config?: { palavras_bloqueadas?: string; substituto_palavras?: string } }) =>
        setFiltro({
          palavras_bloqueadas: d.config?.palavras_bloqueadas || "",
          substituto_palavras: d.config?.substituto_palavras || "",
        })
      )
      .catch(() => {});
  }, []);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  // Mesmo filtro aplicado no envio, para a previa mostrar o que realmente sai.
  const texto = aplicarPalavrasBloqueadas(formatarMensagemOferta(
    {
      ...f,
      url_original: oferta.url_original,
      texto_original: oferta.texto_original,
      preco: num(f.preco) || 0,
      preco_antigo: num(f.preco_antigo) || null,
      desconto_pct: num(f.desconto_pct) || null,
    },
    marca?.template_mensagem || TEMPLATE_PADRAO,
    extrasMensagemOferta(marca || undefined)
  ), filtro.palavras_bloqueadas, filtro.substituto_palavras);

  async function salvar(disparar: boolean) {
    const preco = num(f.preco);
    const antigo = num(f.preco_antigo);
    const desc = num(f.desconto_pct);
    const invalido =
      preco === null || Number.isNaN(preco)
        ? "Preço inválido."
        : antigo !== null && Number.isNaN(antigo)
          ? "Preço antigo inválido."
          : desc !== null && Number.isNaN(desc)
            ? "Desconto inválido."
            : null;
    if (invalido) return setErro(invalido);
    setSalvando(true);
    setErro(null);
    try {
      const res = await fetch(`/api/ofertas/${oferta.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...f,
          preco,
          preco_antigo: antigo,
          desconto_pct: desc,
        }),
      });
      const data = (await res.json()) as { erro?: string };
      if (!res.ok) {
        setErro(data.erro || "Não foi possível salvar.");
        return;
      }
      onSalvo(oferta.id, disparar);
    } catch {
      setErro("Falha de rede ao salvar.");
    } finally {
      setSalvando(false);
    }
  }

  const criadoEm = oferta.criado_em ? new Date(oferta.criado_em) : null;
  const criadoTxt =
    criadoEm && !isNaN(criadoEm.getTime())
      ? `${criadoEm.toLocaleDateString("pt-BR")} às ${criadoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
      : null;

  const campo = (id: keyof typeof f, label: string, extra?: { inputMode?: "decimal" | "numeric" }) => (
    <div>
      <label htmlFor={`eo-${id}`} className="mb-1 block text-xs font-semibold text-tinta-2">
        {label}
      </label>
      <input id={`eo-${id}`} className="campo" value={f[id]} onChange={set(id)} {...extra} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="eo-titulo"
        className="caixa flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-linha p-5">
          <div>
            <h2 id="eo-titulo" className="font-display text-xl font-bold text-tinta">
              Editar oferta
            </h2>
            {criadoTxt && <p className="mt-0.5 text-xs text-tinta-3">Criada em {criadoTxt}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-linha text-tinta-3 hover:text-tinta"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-5 md:grid-cols-2">
          <div className="space-y-3">
            {campo("titulo", "Título")}
            <div>
              <label htmlFor="eo-loja" className="mb-1 block text-xs font-semibold text-tinta-2">
                Loja
              </label>
              <select id="eo-loja" className="campo" value={f.loja} onChange={set("loja")}>
                {Object.entries(NOMES_LOJAS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {campo("preco", "Preço", { inputMode: "decimal" })}
              {campo("preco_antigo", "Preço antigo", { inputMode: "decimal" })}
              {campo("desconto_pct", "Desconto %", { inputMode: "numeric" })}
            </div>
            {campo("cupom", "Cupom")}
            {campo("url_afiliado", "Link de afiliado")}
            {campo("imagem_url", "URL da imagem")}
          </div>

          <div className="flex flex-col">
            <span className="mb-2 text-[11px] font-bold uppercase tracking-wider text-tinta-3">
              Prévia ao vivo no WhatsApp
            </span>
            <div className="rounded-[14px] border border-linha bg-[#ece5dd] p-3 dark:bg-[#0b141a]">
              <div className="max-w-full rounded-[12px] bg-[#d9fdd3] p-3 text-[13px] leading-relaxed text-[#111b21] shadow-xs dark:bg-[#005c4b] dark:text-[#e9edef]">
                {f.imagem_url && (
                  <img
                    src={f.imagem_url}
                    alt=""
                    className="mb-2 max-h-44 w-full rounded-lg bg-white object-contain"
                  />
                )}
                <pre className="whitespace-pre-wrap break-words font-sans text-[13px]">{texto}</pre>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-linha p-4">
          {erro && (
            <p role="alert" className="mr-auto text-sm font-medium text-erro">
              {erro}
            </p>
          )}
          <button
            type="button"
            disabled={salvando}
            onClick={() => salvar(false)}
            className="inline-flex h-9 items-center rounded-[9px] border border-linha-forte px-4 text-xs font-semibold text-tinta hover:border-fogo disabled:opacity-60"
          >
            {salvando ? "Salvando..." : "Salvar"}
          </button>
          <button
            type="button"
            disabled={salvando}
            onClick={() => salvar(true)}
            className="inline-flex h-9 items-center rounded-[9px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
          >
            {salvando ? "Salvando..." : "Salvar e disparar"}
          </button>
        </div>
      </div>
    </div>
  );
}
