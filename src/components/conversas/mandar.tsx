"use client";

import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Foto } from "@/components/funil/cartao";
import { nomeLoja, pedir, reais } from "@/components/funil/comum";
import type { opcoesParaMandar } from "@/lib/mandar";
import { Avatar } from "./pecas";

/** Escolhe uma oferta ou um grupo; a mensagem vai pronta para a caixa e a pessoa manda. */
export function Mandar({ id, por, fechar }: { id: string; por: (acao: "preparar" | "link_grupo", corpo: Record<string, unknown>) => Promise<boolean>; fechar: () => void }) {
  const [busca, setBusca] = useState("");
  const [d, setD] = useState<ReturnType<typeof opcoesParaMandar> | null>(null);
  const [indo, setIndo] = useState("");
  const caixa = useRef<HTMLDivElement>(null);
  const link = /^https?:\/\/\S+$|^[\w.-]+\.\w{2,}\/\S+$/i.test(busca.trim());

  useEffect(() => {
    if (link) return;
    let vale = true;
    const t = setTimeout(async () => {
      const r = await pedir(`/api/conversas?${new URLSearchParams({ mandar: "1", id, q: busca.trim() })}`, "GET");
      if (vale && r.ofertas) setD(r as unknown as NonNullable<typeof d>);
    }, busca ? 200 : 0);
    return () => {
      vale = false;
      clearTimeout(t);
    };
  }, [id, busca, link]);
  const sair = useRef(fechar);
  sair.current = fechar;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && sair.current();
    const fora = (e: PointerEvent) => {
      const alvo = e.target as HTMLElement;
      if (!caixa.current?.contains(alvo) && !alvo.closest("[aria-expanded]")) sair.current();
    };
    document.addEventListener("keydown", tecla);
    document.addEventListener("pointerdown", fora);
    return () => {
      document.removeEventListener("keydown", tecla);
      document.removeEventListener("pointerdown", fora);
    };
  }, []);

  async function escolher(chave: string, acao: "preparar" | "link_grupo", corpo: Record<string, unknown>) {
    if (indo) return;
    setIndo(chave);
    if (await por(acao, corpo)) fechar();
    else setIndo("");
  }
  return (
    <div ref={caixa} className="cv-mandar wa-chega" role="dialog" aria-label="Mandar oferta ou link do grupo">
      <label className="flex h-11 items-center gap-2 rounded-full bg-rebaixo px-4 focus-within:shadow-[0_0_0_2px_var(--foco)]">
        <Search className="h-4 w-4 shrink-0" aria-hidden />
        <input
          autoFocus
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (link) escolher("link", "preparar", { link: busca.trim() });
          }}
          placeholder="Procure ou cole o link de um produto"
          aria-label="Procurar oferta ou colar link"
          className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-tinta-2"
        />
      </label>
      {link ? (
        <button type="button" className="fn-bot is-forte mt-3 w-full justify-center" disabled={Boolean(indo)} onClick={() => escolher("link", "preparar", { link: busca.trim() })}>
          {indo ? "Abrindo na loja" : "Montar com a minha tag"}
        </button>
      ) : (
        <div className="rolagem-wa cv-mandar-lista">
          {d && d.grupos.length > 0 && (
            <section>
              <h3 className="cv-h4">Link do grupo</h3>
              <ul className="cv-grupos">
                {d.grupos.map((g) => (
                  <li key={g.id}>
                    <button type="button" disabled={Boolean(indo)} aria-busy={indo === g.id} onClick={() => escolher(g.id, "link_grupo", { grupo: g.id })}>
                      <Avatar nome={g.nome} foto={g.foto} tamanho={34} />
                      <span>{g.nome}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {d && d.ofertas.length > 0 && (
            <section>
              <h3 className="cv-h4">Oferta</h3>
              <ul className="cv-ofertas">
                {d.ofertas.map((o) => (
                  <li key={o.id}>
                    <button type="button" className="cv-oferta" disabled={Boolean(indo)} aria-busy={indo === o.id} onClick={() => escolher(o.id, "preparar", { oferta: o.id })}>
                      <Foto src={o.imagem_url} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[15px] leading-snug">{o.titulo}</span>
                        <span className="num block text-[14.5px] text-tinta-2">
                          <strong className="text-[16.5px] text-tinta">{o.preco > 0 ? reais(o.preco) : "Sem preço"}</strong> {nomeLoja(o.loja)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {d && !d.ofertas.length && !d.grupos.length && <p className="py-8 text-center text-[16px] text-tinta-2">{busca ? "Nada com esse nome." : "Nenhuma oferta passou ainda."}</p>}
        </div>
      )}
    </div>
  );
}
