"use client";

import { useEffect, useMemo, useState } from "react";
import { Foto } from "@/components/funil/cartao";
import { Paginacao, SeloRede, quando, reais, type Estado } from "./comum";

interface Post {
  id: string;
  destino: string;
  status: "enviado" | "simulado" | "erro" | "bloqueado";
  detalhe: string;
  criado_em: string;
  titulo: string;
  imagem_url: string;
  preco: number;
  loja: string;
}

interface Pagina {
  itens: Post[];
  total: number;
  pagina: number;
  paginas: number;
  por_status: Record<string, number>;
}

type FiltroStatus = "" | "enviado" | "simulado" | "erro" | "bloqueado";

const SITUACAO: Record<Post["status"], [string, string]> = {
  enviado: ["Publicado", "text-ok"],
  simulado: ["Simulado", "text-alerta"],
  erro: ["Erro", "text-erro"],
  bloqueado: ["Bloqueado", "text-tinta-2"],
};

export function AbaPosts({ estado, recarregar }: { estado: Estado; recarregar: number }) {
  const [status, setStatus] = useState<FiltroStatus>("");
  const [canal, setCanal] = useState("");
  const [busca, setBusca] = useState("");
  const [buscaFeita, setBuscaFeita] = useState("");
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Pagina | null>(null);
  const [carregando, setCarregando] = useState(true);
  const canais = useMemo(() => new Map(estado.canais.map((c) => [c.id, c])), [estado.canais]);

  // Busca 350ms depois de parar de digitar
  useEffect(() => {
    const t = setTimeout(() => setBuscaFeita(busca.trim()), 350);
    return () => clearTimeout(t);
  }, [busca]);
  useEffect(() => setPagina(1), [status, canal, buscaFeita]);

  useEffect(() => {
    const ctrl = new AbortController();
    setCarregando(true);
    const q = new URLSearchParams({ pagina: String(pagina) });
    if (status) q.set("status", status);
    if (canal) q.set("canais", canal);
    if (buscaFeita) q.set("busca", buscaFeita);
    fetch(`/api/buffer/posts?${q}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d: Pagina) => setDados(d))
      .catch(() => {})
      .finally(() => setCarregando(false));
    return () => ctrl.abort();
  }, [pagina, status, canal, buscaFeita, recarregar]);

  const n = (s: string) => dados?.por_status[s] || 0;
  const todos = ["enviado", "simulado", "erro", "bloqueado"].reduce((t, s) => t + n(s), 0);

  return (
    <section>
      <div className="tela-topo">
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar pela oferta" aria-label="Procurar pela oferta" className="campo" />
        <select value={status} onChange={(e) => setStatus(e.target.value as FiltroStatus)} aria-label="Situação" className="campo">
          {(
            [
              ["", "Todos", todos],
              ["enviado", "Publicados", n("enviado")],
              ["simulado", "Simulados", n("simulado")],
              ["erro", "Erros", n("erro")],
              ["bloqueado", "Bloqueados", n("bloqueado")],
            ] as const
          ).map(([id, nome, total]) => (
            <option key={id} value={id}>{`${nome} (${total})`}</option>
          ))}
        </select>
        <select value={canal} onChange={(e) => setCanal(e.target.value)} aria-label="Canal" className="campo">
          <option value="">Todos os canais</option>
          {estado.destinos.map((d) => (
            <option key={d.canal_id} value={d.canal_id}>
              {canais.get(d.canal_id)?.nome || d.nome}
            </option>
          ))}
        </select>
      </div>

      {dados?.itens.length === 0 && <p className="vazio">{todos === 0 && !buscaFeita && !canal ? "Nenhum post ainda." : "Nada com esses filtros."}</p>}
      {dados && dados.itens.length > 0 && (
        <>
          <ul className={`rd-mural ${carregando ? "opacity-60" : ""}`}>
            {dados.itens.map((p) => {
              const c = canais.get(p.destino.replace(/^buffer:/, ""));
              const [nome, cor] = SITUACAO[p.status] || SITUACAO.bloqueado;
              const falhou = p.status === "erro" || p.status === "bloqueado";
              return (
                <li key={p.id} className="chapa" title={new Date(p.criado_em).toLocaleString("pt-BR")}>
                  <header>
                    <SeloRede rede={c?.rede || "?"} avatar={c?.avatar} tamanho={34} />
                    <span>
                      <b>{c?.nome || "canal removido"}</b>
                      <small>{quando(p.criado_em)}</small>
                    </span>
                  </header>
                  <Foto src={p.imagem_url} className={falhou ? "is-apagada" : ""} />
                  <div>
                    <strong className="num">{p.preco > 0 ? reais(p.preco) : ""}</strong>
                    <b className={cor}>{nome}</b>
                    <p>{falhou && p.detalhe ? p.detalhe : p.titulo || "Oferta apagada"}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <Paginacao pagina={dados.pagina} paginas={dados.paginas} onChange={setPagina} total={dados.total} rotulo={dados.total === 1 ? "post" : "posts"} />
        </>
      )}
    </section>
  );
}
