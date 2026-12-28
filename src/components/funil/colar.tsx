"use client";

import { useState } from "react";
import { Gaveta } from "@/components/ui/gaveta";
import { Foto } from "./cartao";
import { nomeLoja, pedir, type Avisar } from "./comum";
import { ComCaminho } from "@/components/ui/com-caminho";

interface Previa {
  loja: string;
  imagem_url: string;
  convertido: boolean;
  preview_mensagem: string;
}

/** Cola um link ou uma mensagem de grupo e ela vira oferta com foto, preco e a sua tag. */
export function ColarOferta({ inicial, aoFechar, aoSalvar, avisar }: { inicial: string; aoFechar: () => void; aoSalvar: () => void; avisar: Avisar }) {
  const [texto, setTexto] = useState(inicial);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [repetida, setRepetida] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState("");

  async function ver() {
    setOcupado("ver");
    setErro("");
    const r = await pedir("/api/parser", "POST", { texto });
    setOcupado("");
    if (!r.parseada) return setErro(String(r.erro || "Não consegui ler essa oferta."));
    setPrevia(r.parseada as Previa);
    setRepetida(Boolean(r.duplicada));
  }

  async function salvar() {
    setOcupado("salvar");
    setErro("");
    const r = await pedir("/api/ofertas", "POST", { texto, aprovar: true, forcar_duplicada: repetida });
    setOcupado("");
    if (r.duplicada) return setRepetida(true);
    if (!r.oferta) return setErro(String(r.erro || "Não consegui salvar essa oferta."));
    avisar("Oferta salva.");
    aoSalvar();
  }

  const travado = Boolean(ocupado) || !texto.trim();
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo="Colar oferta">
      <div className="space-y-4">
        <textarea
          rows={6}
          autoFocus
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setPrevia(null);
            setRepetida(false);
          }}
          aria-label="Link ou mensagem da oferta"
          placeholder="Cole o link da loja ou a mensagem inteira do grupo"
          className="campo resize-none"
        />
        {erro && <p role="alert" className="text-center text-[14px] font-semibold text-erro"><ComCaminho texto={erro} /></p>}
        {repetida && <p role="status" className="text-center text-[14px] font-semibold text-alerta">Essa oferta já chegou antes.</p>}
        <div className="flex gap-2">
          <button type="button" disabled={travado} onClick={ver} className="btn-secundario flex-1 disabled:opacity-50">
            {ocupado === "ver" ? "Lendo..." : "Ver como fica"}
          </button>
          <button type="button" disabled={travado} onClick={salvar} className="btn-primario flex-1">
            {ocupado === "salvar" ? "Salvando..." : repetida ? "Salvar mesmo assim" : "Salvar"}
          </button>
        </div>
        {previa && (
          <div className="rounded-[16px] border border-linha bg-fundo p-4">
            <Foto src={previa.imagem_url} className="mb-3 block h-44 w-full rounded-[12px]" />
            <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-tinta">{previa.preview_mensagem}</p>
            <p className={`mt-3 text-[13px] font-bold ${previa.convertido ? "text-ok" : "text-alerta"}`}>
              {nomeLoja(previa.loja)}: {previa.convertido ? "com a sua tag" : "sem a sua tag"}
            </p>
          </div>
        )}
      </div>
    </Gaveta>
  );
}
