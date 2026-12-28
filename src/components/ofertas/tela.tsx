"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Layers, Pause, Play, Plus, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { CarrosselModal } from "@/components/carrossel-modal";
import { ConfiguracaoOfertas } from "@/components/configuracao-ofertas";
import { Foto } from "@/components/funil/cartao";
import { ColarOferta } from "@/components/funil/colar";
import { buscarNovas, LOJAS, nomeLoja, pedir, quando, reais } from "@/components/funil/comum";
import { DetalheOferta } from "@/components/funil/detalhe";
import { MarcaCanal } from "@/components/marca-canal";
import { Aviso } from "@/components/ui/aviso";
import { nomeDoCanal, type Canal, type SituacaoNoCanal } from "@/lib/canais";
import { Selo } from "@/components/ofertas/nota";
import type { FiltroEstado, lerOfertas, OfertaNaTela, OrdemOfertas } from "@/lib/ofertas-tela";

type Dados = ReturnType<typeof lerOfertas>;

const PARTES: Array<{ id: FiltroEstado; nome: string }> = [
  { id: "todas", nome: "Chegaram" },
  { id: "espera", nome: "Esperando você" },
  { id: "fila", nome: "Na fila" },
  { id: "saiu", nome: "Já saíram" },
  { id: "fora", nome: "Não combinaram" },
];
const VAZIO: Record<FiltroEstado, string> = {
  todas: "Nada chegou ainda.",
  espera: "Nada esperando você.",
  fila: "Nenhuma oferta na fila.",
  saiu: "Nada saiu ainda.",
  fora: "Nenhuma ficou de fora.",
};

/** A situacao num canal, curta para caber no cartao. */
function comoEsta(s: SituacaoNoCanal, ligado: boolean): string {
  if (!ligado) return "Desligado";
  if (s.estado === "sem") return "Sem destino";
  if (s.estado === "saiu") return s.sairam < s.destinos ? `Saiu em ${s.sairam} de ${s.destinos}` : "Saiu";
  if (s.estado === "fila") return s.sairam ? `Saiu em ${s.sairam}, faltam ${s.na_fila}` : "Na fila";
  return s.motivo || "Não combinou";
}

/** A ultima lista vista: voltar para ca mostra na hora e atualiza em seguida. */
let guardado: Dados | null = null;

export function TelaOfertas({
  nichos,
  canais,
  buscaAtivaInicial = true,
  colarInicial,
  ofertaInicial,
}: {
  nichos: Array<{ id: string; nome: string }>;
  canais: Record<Canal, boolean>;
  buscaAtivaInicial?: boolean;
  colarInicial: string;
  ofertaInicial: string;
}) {
  const [dados, setDados] = useState<Dados | null>(guardado);
  const [estado, setEstado] = useState<FiltroEstado>("todas");
  const [dias, setDias] = useState(1);
  const [loja, setLoja] = useState("");
  const [nicho, setNicho] = useState("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<OrdemOfertas>("novas");
  const [quantas, setQuantas] = useState(60);
  const [aberta, setAberta] = useState(ofertaInicial);
  const [colando, setColando] = useState(Boolean(colarInicial));
  const [configAberta, setConfigAberta] = useState(false);
  const [buscaAtiva, setBuscaAtiva] = useState(buscaAtivaInicial);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [carrosselAberto, setCarrosselAberto] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; ok: boolean } | null>(null);
  const pedido = useRef(0);
  const versao = useRef("");

  const avisar = useCallback((texto: string, ok = true) => setAviso({ texto, ok }), []);
  const fecharDetalhe = useCallback(() => setAberta(""), []);
  const fecharColar = useCallback(() => setColando(false), []);

  const carregar = useCallback(async () => {
    const vez = ++pedido.current;
    const q = new URLSearchParams({ estado, dias: String(dias), loja, nicho, q: busca, quantas: String(quantas), ordem });
    const r = await pedir(`/api/ofertas/tela?${q}`, "GET");
    // So vale a resposta do ultimo filtro escolhido
    if (vez !== pedido.current) return;
    if (!r.itens) return avisar(String(r.erro || "Não consegui abrir as ofertas."), false);
    const esta = `${r.versao}|${q}`;
    if (r.versao && versao.current === esta) return;
    versao.current = esta;
    setDados(r as unknown as Dados);
    if (estado === "todas" && dias === 1 && !loja && !nicho && !busca && ordem === "novas") guardado = r as unknown as Dados;
  }, [estado, dias, loja, nicho, busca, quantas, ordem, avisar]);

  useEffect(() => {
    const espera = window.setTimeout(carregar, busca ? 250 : 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && carregar(), 10_000);
    return () => {
      window.clearTimeout(espera);
      window.clearInterval(id);
    };
  }, [carregar, busca]);

  useEffect(() => {
    if (colarInicial || ofertaInicial) window.history.replaceState(null, "", "/ofertas");
  }, [colarInicial, ofertaInicial]);

  async function fazer(chave: string, acao: () => Promise<{ ok: boolean; texto: string } | void>) {
    setOcupado(chave);
    const r = await acao();
    if (r) avisar(r.texto, r.ok);
    await carregar();
    setOcupado("");
  }

  const responder = (o: OfertaNaTela, pode: boolean) =>
    fazer(o.id, async () => {
      const r = await pedir("/api/quebra", "POST", { acao: pode ? "liberar" : "fora", id: o.id });
      if (!r.ok) return { ok: false, texto: String(r.erro || "Não deu certo.") };
    });

  async function alternarBuscaAutomatica() {
    const proximo = !buscaAtiva;
    setBuscaAtiva(proximo);
    const r = await pedir("/api/fontes", "PATCH", { auto_ativo: proximo });
    if (r.erro) {
      setBuscaAtiva(!proximo);
      avisar(String(r.erro), false);
    } else {
      avisar(proximo ? "Busca automática ligada." : "Busca automática pausada. O envio automático dos grupos continua funcionando.");
    }
  }

  function alternarMarcada(id: string) {
    setMarcadas((atuais) => {
      if (atuais.includes(id)) return atuais.filter((x) => x !== id);
      if (atuais.length >= 8) {
        avisar("O carrossel aceita até 8 ofertas por vez.", false);
        return atuais;
      }
      return [...atuais, id];
    });
  }

  const ofertasMarcadas = marcadas
    .map((id) => dados?.itens.find((x) => x.id === id))
    .filter((x): x is OfertaNaTela => Boolean(x))
    .map((o) => ({ id: o.id, titulo: o.titulo, imagem_url: o.imagem_url, preco: o.preco }));

  const total = dados?.total;
  const filtrando = Boolean(loja || nicho || busca);
  return (
    <>
      <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok} aoFechar={() => setAviso(null)} />
      <div className="tela ot">
        <div className="tela-topo">
          <button type="button" onClick={() => setColando(true)} className="fn-bot is-forte">
            <Plus className="h-4 w-4" /> Colar oferta
          </button>
          <button type="button" onClick={() => fazer("buscar", buscarNovas)} disabled={ocupado === "buscar"} className="fn-bot">
            <RefreshCw className={`h-4 w-4 ${ocupado === "buscar" ? "animate-spin" : ""}`} /> {ocupado === "buscar" ? "Buscando" : "Buscar novas"}
          </button>
          <button
            type="button"
            onClick={alternarBuscaAutomatica}
            className={`fn-bot is-largo-mob ${buscaAtiva ? "" : "is-seguro"}`}
            title="Pausar a busca automática para fontes, busca por termos e vigia de preços, sem parar o envio dos grupos."
          >
            {buscaAtiva ? <Play className="h-4 w-4 text-ok" /> : <Pause className="h-4 w-4" />}
            {buscaAtiva ? "Busca automática: Ligada" : "Busca automática: Pausada"}
          </button>
          <button type="button" onClick={() => setConfigAberta(true)} className="fn-bot is-largo-mob">
            <SlidersHorizontal className="h-4 w-4" /> Configuração de ofertas
          </button>
          <label className="fn-busca">
            <span className="sr-only">Buscar produto ou cupom</span>
            <Search className="h-[18px] w-[18px]" />
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Produto ou cupom" />
          </label>
          <select value={loja} onChange={(e) => setLoja(e.target.value)} aria-label="Loja" className="campo">
            <option value="">Todas as lojas</option>
            {Object.entries(LOJAS).map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
          <select value={nicho} onChange={(e) => setNicho(e.target.value)} aria-label="Nicho" className="campo">
            <option value="">Todos os nichos</option>
            {nichos.map((n) => (
              <option key={n.id} value={n.id}>
                {n.nome}
              </option>
            ))}
          </select>
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as OrdemOfertas)} aria-label="Ordem" className="campo">
            <option value="novas">Mais novas</option>
            <option value="nota">Melhor nota</option>
            <option value="ganho">Paga mais</option>
          </select>
          <button type="button" onClick={() => setDias(dias === 1 ? 7 : 1)} className="fn-bot" title={dias === 1 ? "Ver 7 dias" : "Ver só hoje"}>
            {dias === 1 ? "Hoje" : "7 dias"}
          </button>
        </div>

        <div role="radiogroup" aria-label="Quais ofertas" className="ot-partes">
          {PARTES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={estado === p.id}
              onClick={() => {
                setEstado(p.id);
                setQuantas(60);
              }}
            >
              <strong className="num">{total ? total[p.id].toLocaleString("pt-BR") : "–"}</strong>
              {p.nome}
            </button>
          ))}
        </div>

        {estado === "espera" && Boolean(total?.espera) && (
          <div className="ot-espera">
            <p>A loja não deixou conferir o preço, ou ele veio estranho. Essas só saem com o seu ok.</p>
            <button
              type="button"
              className="fn-bot"
              disabled={Boolean(ocupado)}
              onClick={() =>
                fazer("todas", async () => {
                  const r = await pedir("/api/quebra", "POST", { acao: "liberar_nao_conferidas" });
                  const n = Number(r.liberadas) || 0;
                  return { ok: Boolean(r.ok), texto: r.ok ? (n ? `${n} ${n === 1 ? "liberada" : "liberadas"}.` : "As que sobraram têm preço estranho: olhe uma por uma.") : String(r.erro || "Não deu certo.") };
                })
              }
            >
              <Check className="h-4 w-4" /> Liberar as que só não deu para conferir
            </button>
          </div>
        )}

        {!dados ? (
          <div aria-busy className="ot-grade" />
        ) : dados.itens.length === 0 ? (
          <div className="vazio">
            <p>{filtrando ? "Nada com esse filtro." : VAZIO[estado]}</p>
            {!filtrando && estado === "todas" && (
              <Link href="/fontes" className="fn-bot mt-5">
                Escolher fontes
              </Link>
            )}
          </div>
        ) : (
          <ul className="ot-grade">
            {dados.itens.map((o) => {
              const marcada = marcadas.includes(o.id);
              return (
              <li key={o.id} className={`${ocupado === o.id ? "is-ocupado" : ""} relative`}>
                <label
                  className="absolute right-2.5 top-2.5 z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-linha bg-superficie/95 shadow-xs"
                  title={marcada ? "Tirar do carrossel" : "Marcar para carrossel"}
                >
                  <input
                    type="checkbox"
                    checked={marcada}
                    onChange={() => alternarMarcada(o.id)}
                    aria-label={`Selecionar para carrossel: ${o.titulo}`}
                    className="h-4 w-4 accent-fogo"
                  />
                </label>
                <button type="button" className="ot-abre" onClick={() => setAberta(o.id)}>
                  <span className="ot-foto">
                    <Foto src={o.imagem_url} />
                    <Selo nota={o.nota} />
                  </span>
                  <span className="num ot-preco">
                    <strong>{o.preco > 0 ? reais(o.preco) : "Sem preço"}</strong>
                    {o.desconto_pct ? <em>-{o.desconto_pct}%</em> : null}
                  </span>
                  <span className="of-titulo">{o.titulo}</span>
                  <span className="num of-meta">
                    {nomeLoja(o.loja)}, {quando(o.criado_em)}
                    {o.ganho > 0 && <b> você ganha {reais(o.ganho)}</b>}
                  </span>
                </button>
                {o.sala === "espera" ? (
                  <div className="ot-ok">
                    <p>{o.motivo || "Preço não conferido"}</p>
                    <button type="button" className="is-sim" disabled={Boolean(ocupado)} onClick={() => responder(o, true)} aria-label={`Pode mandar: ${o.titulo}`}>
                      Pode mandar
                    </button>
                    <button type="button" disabled={Boolean(ocupado)} onClick={() => responder(o, false)} aria-label={`Não mandar: ${o.titulo}`}>
                      Não
                    </button>
                  </div>
                ) : o.sala ? (
                  <p className="ot-sala">{o.sala === "conferindo" ? "Conferindo o preço" : o.motivo || "Barrada na Sala de quebra"}</p>
                ) : (
                  <ul className="ot-canais">
                    {o.canais.map((s) => {
                      const ligado = canais[s.canal];
                      return (
                        <li key={s.canal} className={ligado ? `is-${s.estado}` : "is-sem"}>
                          <MarcaCanal canal={s.canal} tamanho={24} apagada={!ligado || s.estado === "sem" || s.estado === "fora"} />
                          <span className="sr-only">{nomeDoCanal(s.canal)}: </span>
                          <span>{comoEsta(s, ligado)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
              );
            })}
          </ul>
        )}
        {dados && dados.itens.length < Math.min(300, dados.total[estado]) && dados.itens.length > 0 && (
          <div className="botoes">
            <button type="button" className="fn-bot" onClick={() => setQuantas((n) => n + 60)}>
              Mostrar mais
            </button>
          </div>
        )}
      </div>

      {marcadas.length > 0 && (
        <div className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 flex-wrap items-center gap-3 rounded-full border border-linha-forte bg-superficie px-5 py-2.5 shadow-lg">
          <span className="text-[13.5px] font-semibold text-tinta">
            {marcadas.length === 1 ? "1 oferta marcada (marque ao menos 2)" : `${marcadas.length} ofertas marcadas`}
          </span>
          <button
            type="button"
            disabled={ofertasMarcadas.length < 2}
            onClick={() => setCarrosselAberto(true)}
            className="fn-bot is-forte"
          >
            <Layers className="h-4 w-4" /> Montar carrossel
          </button>
          <button type="button" onClick={() => setMarcadas([])} className="fn-bot">
            Limpar
          </button>
        </div>
      )}

      {aberta && <DetalheOferta id={aberta} canais={canais} aoFechar={fecharDetalhe} aoMudar={carregar} avisar={avisar} />}
      {configAberta && <ConfiguracaoOfertas aberta={configAberta} aoFechar={() => setConfigAberta(false)} />}
      {carrosselAberto && ofertasMarcadas.length >= 2 && (
        <CarrosselModal
          ofertas={ofertasMarcadas}
          onClose={() => setCarrosselAberto(false)}
          onMudar={(ids) => {
            setMarcadas(ids);
            if (ids.length < 2) setCarrosselAberto(false);
          }}
        />
      )}
      {colando && (
        <ColarOferta
          inicial={colarInicial}
          aoFechar={fecharColar}
          avisar={avisar}
          aoSalvar={() => {
            fecharColar();
            carregar();
          }}
        />
      )}
    </>
  );
}
