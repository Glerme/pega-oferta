"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  REDES,
  SeloRede,
  Interruptor,
  Paginacao,
  Segmentos,
  Vazio,
  botao,
  botaoForte,
  nomeRede,
  quando,
  seletorPequeno,
  type Acao,
  type Canal,
  type Destino,
  type Estado,
} from "./comum";

const POR_PAGINA = 20;
const RITMOS = [5, 10, 15, 30, 45, 60, 120, 240];

type FiltroStatus = "todos" | "esteira" | "fora" | "problema";

/** Por que o canal nao pode entrar na Esteira (vazio = pode). */
function motivo(c: Canal) {
  if (!c.suportado) return "Rede sem publicação pelo pega";
  if (c.so_lembrete) return "Instagram pessoal: mude para Profissional";
  if (c.bloqueado) return "Desconectado: reconecte no Buffer";
  return "";
}

export function AbaCanais({
  estado,
  acao,
  ocupado,
  ajustarDestino,
}: {
  estado: Estado;
  acao: Acao;
  ocupado: string;
  ajustarDestino: (d: Destino, campos: Record<string, unknown>) => Promise<void>;
}) {
  const [busca, setBusca] = useState("");
  const [rede, setRede] = useState("todas");
  const [conta, setConta] = useState("todas");
  const [status, setStatus] = useState<FiltroStatus>("todos");
  const [pagina, setPagina] = useState(1);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());

  const destinoPorCanal = useMemo(() => new Map(estado.destinos.map((d) => [d.canal_id, d])), [estado.destinos]);
  const nomeConta = useMemo(() => new Map(estado.contas.map((c) => [c.id, c.nome])), [estado.contas]);
  const variasContas = estado.contas.length > 1;

  const situacao = (c: Canal): FiltroStatus => (destinoPorCanal.has(c.id) ? "esteira" : motivo(c) ? "problema" : "fora");

  // Contagens dos filtros, antes do proprio filtro (cada filtro conta com os outros aplicados)
  const base = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return estado.canais.filter((c) => (!t || c.nome.toLowerCase().includes(t)) && (conta === "todas" || c.conta_id === conta));
  }, [estado.canais, busca, conta]);
  const porRede = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of base.filter((c) => status === "todos" || situacao(c) === status)) m.set(c.rede, (m.get(c.rede) || 0) + 1);
    return Array.from(m).sort((a, b) => b[1] - a[1]);
  }, [base, status, destinoPorCanal]);
  const naRede = base.filter((c) => rede === "todas" || c.rede === rede);
  const contaStatus = (s: FiltroStatus) => (s === "todos" ? naRede.length : naRede.filter((c) => situacao(c) === s).length);
  const lista = naRede
    .filter((c) => status === "todos" || situacao(c) === status)
    .sort((a, b) => {
      const ordem = { esteira: 0, fora: 1, problema: 2, todos: 3 };
      return ordem[situacao(a)] - ordem[situacao(b)] || a.nome.localeCompare(b.nome);
    });
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const visiveis = lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const marcaveis = visiveis.filter((c) => situacao(c) === "fora");

  useEffect(() => setPagina(1), [busca, rede, conta, status]);
  useEffect(() => {
    if (pagina > paginas) setPagina(paginas);
  }, [pagina, paginas]);

  function marcar(id: string, sim: boolean) {
    setMarcados((m) => {
      const n = new Set(m);
      if (sim) n.add(id);
      else n.delete(id);
      return n;
    });
  }

  async function ligarMarcados() {
    const ids = Array.from(marcados);
    if (await acao("ligar_varios", { canal_ids: ids }, `${ids.length} canal(is) entraram na Esteira, com envio automático desligado.`)) {
      setMarcados(new Set());
    }
  }

  if (estado.canais.length === 0) {
    return (
      <div className="caixa">
        <Vazio
          titulo="Nenhuma rede nas suas contas do Buffer"
          texto="Conecte o Instagram, X, Threads ou outra rede em buffer.com e toque em Atualizar canais."
        />
      </div>
    );
  }

  const colunas = variasContas
    ? "lg:grid-cols-[28px_minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(130px,1fr)_130px_56px_72px_96px]"
    : "lg:grid-cols-[28px_minmax(0,1.8fr)_minmax(130px,1fr)_130px_56px_72px_96px]";

  return (
    <div className="space-y-4">
      {/* FILTROS */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <span className="sr-only">Buscar canal</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-3" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar canal" className="campo h-10 w-full pl-9 text-sm" />
          </label>
          {variasContas && (
            <label className="flex items-center gap-2 text-xs font-semibold text-tinta-2">
              Conta
              <select value={conta} onChange={(e) => setConta(e.target.value)} className="campo h-10 py-0 text-sm">
                <option value="todas">Todas</option>
                {estado.contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <Segmentos
          rotulo="Situação"
          valor={status}
          onChange={setStatus}
          opcoes={[
            { id: "todos", nome: "Todos", n: contaStatus("todos") },
            { id: "esteira", nome: "Na Esteira", n: contaStatus("esteira") },
            { id: "fora", nome: "Fora", n: contaStatus("fora") },
            { id: "problema", nome: "Indisponíveis", n: contaStatus("problema") },
          ]}
        />
      </div>

      {porRede.length > 1 && (
        <div role="radiogroup" aria-label="Rede" className="flex flex-wrap gap-2">
          {[["todas", porRede.reduce((t, [, n]) => t + n, 0)] as const, ...porRede].map(([id, n]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={rede === id}
              onClick={() => setRede(id)}
              className={`inline-flex h-9 items-center gap-2 rounded-full border pl-1.5 pr-3 text-xs font-semibold transition ${
                rede === id ? "border-tinta bg-tinta text-superficie" : "border-linha-forte bg-superficie text-tinta-2 hover:bg-rebaixo"
              } ${id === "todas" ? "pl-3" : ""}`}
            >
              {id !== "todas" && <SeloRede rede={id} tamanho={24} />}
              {id === "todas" ? "Todas as redes" : nomeRede(id)}
              <span className="num opacity-60">{n}</span>
            </button>
          ))}
        </div>
      )}

      {/* LISTA */}
      <div className="caixa overflow-hidden">
        <div
          className={`hidden items-center gap-4 border-b border-linha px-5 py-2.5 text-[11px] font-semibold text-tinta-3 lg:grid ${colunas}`}
          aria-hidden
        >
          <span>
            {marcaveis.length > 0 && (
              <input
                type="checkbox"
                aria-label="Marcar todos desta página"
                className="h-4 w-4 accent-[var(--sec-redes-fg)]"
                checked={marcaveis.every((c) => marcados.has(c.id))}
                onChange={(e) => marcaveis.forEach((c) => marcar(c.id, e.target.checked))}
              />
            )}
          </span>
          <span>Canal</span>
          {variasContas && <span>Conta</span>}
          <span>Esteira</span>
          <span>Ritmo</span>
          <span className="text-right">Hoje</span>
          <span className="text-right">Último</span>
          <span />
        </div>

        {visiveis.length === 0 ? (
          <Vazio titulo="Nenhum canal com esses filtros" texto="Limpe a busca ou escolha outra situação." />
        ) : (
          <ul className="divide-y divide-linha">
            {visiveis.map((c) => {
              const d = destinoPorCanal.get(c.id);
              const porque = motivo(c);
              const livre = !d && !porque;
              return (
                <li
                  key={c.id}
                  className={`grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 transition-colors hover:bg-rebaixo/50 ${colunas}`}
                >
                  <span>
                    {livre && (
                      <input
                        type="checkbox"
                        aria-label={`Marcar ${c.nome}`}
                        className="h-4 w-4 accent-[var(--sec-redes-fg)]"
                        checked={marcados.has(c.id)}
                        onChange={(e) => marcar(c.id, e.target.checked)}
                      />
                    )}
                  </span>

                  <span className="flex min-w-0 items-center gap-3">
                    <SeloRede rede={c.rede} avatar={c.avatar} tamanho={36} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-tinta">{c.nome}</span>
                      <span className="block truncate text-xs text-tinta-3">
                        {nomeRede(c.rede)}
                        {REDES[c.rede] ? ` · ${REDES[c.rede].formato}` : ""}
                      </span>
                    </span>
                  </span>

                  {variasContas && <span className="hidden truncate text-xs text-tinta-2 lg:block">{nomeConta.get(c.conta_id) || "—"}</span>}

                  {/* Esteira: automatico ou o motivo */}
                  <span className="col-span-3 col-start-2 flex min-w-0 items-center gap-2 lg:col-span-1 lg:col-start-auto">
                    {d ? (
                      <>
                        <Interruptor
                          ligado={d.automatico}
                          rotulo={`Envio automático em ${c.nome}`}
                          desativado={ocupado === `auto${c.id}`}
                          onChange={(v) => ajustarDestino(d, { modo: v ? "auto" : "manual" })}
                        />
                        <span className="min-w-0 leading-tight">
                          <span className={`block text-xs font-semibold ${d.automatico ? "text-ok" : "text-tinta-2"}`}>
                            {d.automatico ? "Automático" : "Manual"}
                          </span>
                          {d.fila > 0 && <span className="num block text-[11px] text-tinta-3">{`${d.fila} na fila`}</span>}
                        </span>
                      </>
                    ) : porque ? (
                      <span className="truncate text-xs text-tinta-3">{porque}</span>
                    ) : (
                      <span className="text-xs text-tinta-3">Fora da Esteira</span>
                    )}
                  </span>

                  <span className="hidden lg:block">
                    {d ? (
                      <select
                        aria-label={`Ritmo de ${c.nome}`}
                        value={RITMOS.includes(d.intervalo_min) ? d.intervalo_min : ""}
                        onChange={(e) => ajustarDestino(d, { intervalo_envio_min: Number(e.target.value) })}
                        className={seletorPequeno}
                      >
                        {!RITMOS.includes(d.intervalo_min) && <option value="">{`${d.intervalo_min} min`}</option>}
                        {RITMOS.map((m) => (
                          <option key={m} value={m}>
                            {m < 60 ? `a cada ${m} min` : `a cada ${m / 60} h`}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-tinta-3">—</span>
                    )}
                  </span>

                  <span className={`num hidden text-right text-sm lg:block ${d?.erros_hoje ? "text-erro" : "text-tinta"}`}>
                    {d ? d.hoje : "—"}
                    {d?.erros_hoje ? <span className="block text-[11px]">{`${d.erros_hoje} erro(s)`}</span> : null}
                  </span>
                  <span className="hidden text-right text-xs text-tinta-3 lg:block">{d ? quando(d.ultimo) : "—"}</span>

                  <span className="col-start-3 row-start-1 flex justify-end gap-2 lg:col-start-auto lg:row-start-auto">
                    {d ? (
                      <>
                        <span className="hidden xl:block">
                          <Link href="/fila" className={botao}>
                            Fila
                          </Link>
                        </span>
                        <button
                          type="button"
                          className={botao}
                          disabled={!!ocupado}
                          onClick={() => acao("desligar", { canal_id: c.id }, `${c.nome} saiu da Esteira.`)}
                        >
                          Tirar
                        </button>
                      </>
                    ) : livre ? (
                      <button
                        type="button"
                        className={botaoForte}
                        disabled={!!ocupado}
                        onClick={() => acao("ligar", { canal_id: c.id }, `${c.nome} entrou na Esteira, a cada 30 min. Ligue o automático quando quiser.`)}
                      >
                        {ocupado === `ligar${c.id}` ? "Ligando..." : "Ligar"}
                      </button>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-t border-linha">
          <Paginacao pagina={pagina} paginas={paginas} onChange={setPagina} total={lista.length} rotulo={lista.length === 1 ? "canal" : "canais"} />
        </div>
      </div>

      {/* BARRA DE SELECAO */}
      {marcados.size > 0 && (
        <div className="sticky bottom-4 z-20 mx-auto flex w-fit items-center gap-3 rounded-full bg-tinta py-2 pl-5 pr-2 text-sm text-superficie shadow-[0_12px_32px_-12px_rgba(0,0,0,0.5)]">
          <span className="num font-semibold">{`${marcados.size} marcado(s)`}</span>
          <button type="button" className="text-xs font-semibold opacity-70 hover:opacity-100" onClick={() => setMarcados(new Set())}>
            Limpar
          </button>
          <button
            type="button"
            className="inline-flex h-9 items-center rounded-full bg-superficie px-4 text-xs font-bold text-tinta transition hover:opacity-90 disabled:opacity-50"
            disabled={!!ocupado}
            onClick={ligarMarcados}
          >
            Ligar na Esteira
          </button>
        </div>
      )}
    </div>
  );
}
