"use client";

import { useEffect, useMemo, useState } from "react";
import { Chave } from "@/components/ui/chave";
import { REDES, SeloRede, Paginacao, nomeRede, quando, type Acao, type Canal, type Destino, type Estado } from "./comum";

const POR_PAGINA = 20;
const RITMOS = [5, 10, 15, 30, 45, 60, 120, 240];

type FiltroStatus = "todos" | "esteira" | "fora" | "problema";

/** Por que o canal nao pode entrar no funil (vazio = pode). */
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
    if (await acao("ligar_varios", { canal_ids: ids }, `${ids.length === 1 ? "1 canal entrou" : `${ids.length} canais entraram`} no funil, com o automático desligado.`)) {
      setMarcados(new Set());
    }
  }

  if (estado.canais.length === 0) return <p className="balcao-vazio">Nenhuma rede ligada no seu Buffer. Conecte uma em buffer.com e atualize os canais.</p>;

  const { hoje, erros_24h } = estado.resumo;
  return (
    <div className="linhas">
      <dl className="numeros">
        {(
          [
            ["No funil", estado.destinos.length],
            ["No automático", estado.destinos.filter((d) => d.automatico).length],
            [hoje === 1 ? "Post hoje" : "Posts hoje", hoje],
            ["Erros em 24 h", erros_24h],
          ] as const
        ).map(([rotulo, valor]) => (
          <div key={rotulo}>
            <dd className={`num ${rotulo === "Erros em 24 h" && valor ? "is-teto" : ""}`}>{valor}</dd>
            <dt>{rotulo}</dt>
          </div>
        ))}
      </dl>

      <div className="filtros">
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar canal" aria-label="Procurar canal" className="campo" />
        <select value={status} onChange={(e) => setStatus(e.target.value as FiltroStatus)} aria-label="Situação" className="campo">
          {(
            [
              ["todos", "Todos"],
              ["esteira", "No funil"],
              ["fora", "Fora do funil"],
              ["problema", "Indisponíveis"],
            ] as const
          ).map(([id, nome]) => (
            <option key={id} value={id}>{`${nome} (${contaStatus(id)})`}</option>
          ))}
        </select>
        {(porRede.length > 1 || rede !== "todas") && (
          <select value={rede} onChange={(e) => setRede(e.target.value)} aria-label="Rede" className="campo">
            <option value="todas">Todas as redes</option>
            {porRede.map(([id, n]) => (
              <option key={id} value={id}>{`${nomeRede(id)} (${n})`}</option>
            ))}
          </select>
        )}
        {variasContas && (
          <select value={conta} onChange={(e) => setConta(e.target.value)} aria-label="Conta do Buffer" className="campo">
            <option value="todas">Todas as contas</option>
            {estado.contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        )}
      </div>

      {visiveis.length === 0 && <p className="balcao-vazio">Nenhum canal com esses filtros.</p>}
      <ul>
        {visiveis.map((c) => {
          const d = destinoPorCanal.get(c.id);
          const porque = motivo(c);
          const livre = !d && !porque;
          return (
            <li key={c.id}>
              <label className="flex min-w-0 flex-[1_1_240px] items-center gap-3.5">
                {livre && (
                  <input type="checkbox" aria-label={`Marcar ${c.nome}`} className="h-5 w-5 flex-none accent-[#c2410c]" checked={marcados.has(c.id)} onChange={(e) => marcar(c.id, e.target.checked)} />
                )}
                <SeloRede rede={c.rede} avatar={c.avatar} tamanho={46} />
                <span className="min-w-0">
                  <b className="block truncate">{c.nome}</b>
                  <small className="num">
                    {d
                      ? [`${d.hoje} hoje`, d.erros_hoje && `${d.erros_hoje} com erro`, d.fila && `${d.fila} na fila`, d.ultimo && `último ${quando(d.ultimo)}`, variasContas && nomeConta.get(c.conta_id)].filter(Boolean).join(", ")
                      : porque || [REDES[c.rede]?.formato || nomeRede(c.rede), variasContas && nomeConta.get(c.conta_id)].filter(Boolean).join(", ")}
                  </small>
                </span>
              </label>
              {d ? (
                <span className="linhas-fim">
                  <select aria-label={`Ritmo de ${c.nome}`} value={d.intervalo_min} onChange={(e) => ajustarDestino(d, { intervalo_envio_min: Number(e.target.value) })} className="campo is-lista">
                    {[...new Set([...RITMOS, d.intervalo_min])].sort((a, b) => a - b).map((m) => (
                      <option key={m} value={m}>
                        {m < 60 || m % 60 ? `a cada ${m} min` : `a cada ${m / 60} h`}
                      </option>
                    ))}
                  </select>
                  <Chave ligada={d.automatico} rotulo={`Envio automático em ${c.nome}`} disabled={ocupado === `auto${c.id}`} onClick={() => ajustarDestino(d, { modo: d.automatico ? "manual" : "auto" })} />
                  <button type="button" disabled={!!ocupado} className="is-perigo" onClick={() => acao("desligar", { canal_id: c.id }, `${c.nome} saiu do funil.`)}>
                    Tirar
                  </button>
                </span>
              ) : (
                livre && (
                  <button type="button" className="fn-bot" disabled={!!ocupado} onClick={() => acao("ligar", { canal_id: c.id }, `${c.nome} entrou no funil. Ligue o automático quando quiser.`)}>
                    {ocupado === `ligar${c.id}` ? "Ligando" : "Ligar"}
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>
      <Paginacao pagina={pagina} paginas={paginas} onChange={setPagina} total={lista.length} rotulo={lista.length === 1 ? "canal" : "canais"} />

      {marcados.size > 0 && (
        <div className="guardar">
          <span className="num">{marcados.size === 1 ? "1 marcado" : `${marcados.size} marcados`}</span>
          {marcaveis.some((c) => !marcados.has(c.id)) && (
            <button type="button" className="fn-bot" onClick={() => marcaveis.forEach((c) => marcar(c.id, true))}>
              Marcar todos daqui
            </button>
          )}
          <button type="button" className="fn-bot" onClick={() => setMarcados(new Set())}>
            Limpar
          </button>
          <button type="button" className="fn-bot is-forte" disabled={!!ocupado} onClick={ligarMarcados}>
            Ligar no funil
          </button>
        </div>
      )}
    </div>
  );
}
