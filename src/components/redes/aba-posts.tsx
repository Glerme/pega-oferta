"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Paginacao, REDES, SeloRede, Segmentos, Vazio, quando, reais, type Estado } from "./comum";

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

const SELO: Record<Post["status"], [string, string]> = {
  enviado: ["Publicado", "bg-ok-suave text-ok"],
  simulado: ["Simulado", "bg-alerta-suave text-alerta"],
  erro: ["Erro", "bg-erro-suave text-erro"],
  bloqueado: ["Bloqueado", "bg-rebaixo text-tinta-2"],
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
    <div className="space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <span className="sr-only">Buscar oferta</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-3" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pela oferta" className="campo h-10 w-full pl-9 text-sm" />
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-tinta-2">
            Canal
            <select value={canal} onChange={(e) => setCanal(e.target.value)} className="campo h-10 max-w-[220px] py-0 text-sm">
              <option value="">Todos</option>
              {estado.destinos.map((d) => (
                <option key={d.canal_id} value={d.canal_id}>
                  {canais.get(d.canal_id)?.nome || d.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Segmentos
          rotulo="Status"
          valor={status}
          onChange={setStatus}
          opcoes={[
            { id: "", nome: "Todos", n: todos },
            { id: "enviado", nome: "Publicados", n: n("enviado") },
            { id: "simulado", nome: "Simulados", n: n("simulado") },
            { id: "erro", nome: "Erros", n: n("erro") },
          ]}
        />
      </div>

      <div className="caixa overflow-hidden">
        {!dados ? (
          <p className="px-5 py-10 text-center text-sm text-tinta-3">Carregando posts...</p>
        ) : dados.itens.length === 0 ? (
          <Vazio
            titulo={todos === 0 && !buscaFeita && !canal ? "Nenhum post ainda" : "Nada com esses filtros"}
            texto={
              todos === 0 && !buscaFeita && !canal
                ? "Quando a Esteira mandar a primeira oferta para uma rede, ela aparece aqui."
                : "Limpe a busca ou escolha outro status."
            }
          />
        ) : (
          <ul className={`divide-y divide-linha transition-opacity ${carregando ? "opacity-60" : ""}`}>
            {dados.itens.map((p) => {
              const c = canais.get(p.destino.replace(/^buffer:/, ""));
              const [nome, cor] = SELO[p.status] || SELO.bloqueado;
              return (
                <li key={p.id} className="flex items-center gap-4 px-5 py-3">
                  <span className="relative shrink-0">
                    {p.imagem_url ? (
                      <img src={p.imagem_url} alt="" loading="lazy" className="h-12 w-12 rounded-[10px] bg-white object-contain p-1 ring-1 ring-linha" />
                    ) : (
                      <span className="block h-12 w-12 rounded-[10px] bg-rebaixo" />
                    )}
                    <span className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-superficie">
                      <SeloRede rede={c?.rede || "?"} tamanho={20} />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-tinta">{p.titulo || "Oferta apagada"}</span>
                    <span className={`block truncate text-xs ${p.status === "erro" ? "text-erro" : "text-tinta-3"}`}>
                      {[c?.nome || "canal removido", c ? REDES[c.rede]?.nome : "", p.status === "erro" || p.status === "bloqueado" ? p.detalhe : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {p.preco > 0 && <span className="num hidden shrink-0 text-sm text-tinta-2 sm:block">{reais(p.preco)}</span>}
                  <span className="hidden w-20 shrink-0 text-right text-xs text-tinta-3 sm:block" title={new Date(p.criado_em).toLocaleString("pt-BR")}>
                    {quando(p.criado_em)}
                  </span>
                  <span className={`w-[84px] shrink-0 rounded-full px-2 py-1 text-center text-[11px] font-semibold ${cor}`}>{nome}</span>
                </li>
              );
            })}
          </ul>
        )}
        {dados && dados.total > 0 && (
          <div className="border-t border-linha">
            <Paginacao pagina={dados.pagina} paginas={dados.paginas} onChange={setPagina} total={dados.total} rotulo={dados.total === 1 ? "post" : "posts"} />
          </div>
        )}
      </div>
    </div>
  );
}
