"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { CupomAberto, type Cupom, type GrupoWa } from "@/components/cupom-aberto";
import { useAssunto } from "@/components/galpao/balcao";
import { Folha } from "@/components/galpao/folha";
import { Aviso } from "@/components/ui/aviso";
import { ESTILOS_LOJA, PADRAO_CUPOM_INICIAL, limparTextoInterno, limparValidadePublica, type PadraoCupomClient } from "@/lib/cupom-arte";

export default function CuponsPage() {
  const [cupons, setCupons] = useState<Cupom[]>([]);
  const [carregou, setCarregou] = useState(false);
  const [escolhido, abrir] = useAssunto();
  const [gruposEspelhados, setGruposEspelhados] = useState(0);
  const [gruposWa, setGruposWa] = useState<GrupoWa[]>([]);
  const [waConectado, setWaConectado] = useState(false);
  const [arroba, setArroba] = useState("@pegaoferta");
  const [logoProjeto, setLogoProjeto] = useState("");

  const [padrao, setPadrao] = useState<PadraoCupomClient>(PADRAO_CUPOM_INICIAL);
  const [linksResolvidos, setLinksResolvidos] = useState<Record<string, string>>({});

  // Form novo cupom
  const [codigo, setCodigo] = useState("");
  const [loja, setLoja] = useState("mercadolivre");
  const [descricao, setDescricao] = useState("");
  const [valorMin, setValorMin] = useState("0");
  const [validade, setValidade] = useState("Até acabar a verba");
  const [aviso, setAviso] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [soLoja, setSoLoja] = useState("");
  const [quantos, setQuantos] = useState(24);

  const carregar = useCallback(async () => {
    const [resCup, resWa] = await Promise.all([fetch("/api/cupons"), fetch("/api/whatsapp/baileys").catch(() => null)]);
    const data = (await resCup.json()) as { cupons: Cupom[] };
    if (resWa?.ok) {
      const w = (await resWa.json()) as { estado?: string; grupos_espelhados?: string[]; grupos?: GrupoWa[] };
      setWaConectado(w.estado === "conectado");
      setGruposEspelhados((w.grupos_espelhados || []).length);
      setGruposWa([...(w.grupos || [])].sort((a, b) => Number(Boolean(b.souAdmin)) - Number(Boolean(a.souAdmin))));
    }
    setCupons(data.cupons || []);
  }, []);

  // A arte e a mensagem padrao so sao lidas na entrada: reler no meio apagaria o que a pessoa esta mudando
  const carregarPadrao = useCallback(async () => {
    const [resCfg, resPad] = await Promise.all([fetch("/api/config").catch(() => null), fetch("/api/cupons/padrao").catch(() => null)]);
    if (resCfg?.ok) {
      const c = (await resCfg.json()) as { config?: { arroba_marca?: string; logo_data_url?: string } };
      if (c.config?.arroba_marca) setArroba(c.config.arroba_marca);
      if (typeof c.config?.logo_data_url === "string") setLogoProjeto(c.config.logo_data_url);
    }
    if (resPad?.ok) {
      const p = (await resPad.json()) as { padrao?: PadraoCupomClient; linksResolvidos?: Record<string, string> };
      if (p.padrao) setPadrao(p.padrao);
      if (p.linksResolvidos) setLinksResolvidos(p.linksResolvidos);
    }
  }, []);

  useEffect(() => {
    Promise.allSettled([carregar(), carregarPadrao()]).then(() => setCarregou(true));
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") carregar().catch(() => {});
    }, 15000);
    return () => window.clearInterval(id);
  }, [carregar, carregarPadrao]);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!codigo.trim()) return;
    await fetch("/api/cupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        codigo,
        loja,
        descricao,
        valor_minimo: Number(valorMin) || 0,
        validade,
      }),
    });
    setCodigo("");
    setDescricao("");
    abrir("");
    setAviso("Cupom salvo.");
    await carregar();
  }

  async function mudarStatus(id: string, status: Cupom["status"]) {
    await fetch("/api/cupons", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    await carregar();
  }

  async function remover(id: string) {
    await fetch(`/api/cupons?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    abrir("");
    await carregar();
  }

  const VALE = { ativo: 0, acabando: 1, expirado: 2 };
  const procura = busca.trim().toLowerCase();
  const lojas = [...new Set(cupons.map((x) => x.loja))];
  const achados = cupons
    .filter((x) => (!soLoja || x.loja === soLoja) && (!procura || `${x.codigo} ${x.descricao} ${ESTILOS_LOJA[x.loja]?.nome ?? ""}`.toLowerCase().includes(procura)))
    .sort((a, b) => VALE[a.status] - VALE[b.status]);
  const c = cupons.find((x) => x.id === escolhido);
  const semEspelho = !(waConectado && gruposEspelhados > 0);

  return (
    <>
      <Aviso texto={aviso} aoFechar={() => setAviso(null)} />
      <div className="tela">
        <div className="tela-topo">
          {cupons.length > 6 && (
            <label className="busca">
              <Search className="h-4 w-4" aria-hidden />
              <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar cupom" aria-label="Procurar cupom" />
            </label>
          )}
          {lojas.length > 1 && (
            <select value={soLoja} onChange={(e) => setSoLoja(e.target.value)} aria-label="Loja" className="campo">
              <option value="">Todas as lojas</option>
              {lojas.map((id) => (
                <option key={id} value={id}>
                  {ESTILOS_LOJA[id]?.nome ?? id}
                </option>
              ))}
            </select>
          )}
          {carregou && semEspelho && (
            <Link href="/fontes#grupos" className="fn-bot">
              Pegar de grupos
            </Link>
          )}
          <button type="button" onClick={() => abrir("novo")} className="fn-bot is-forte">
            <Plus className="h-4 w-4" /> Novo cupom
          </button>
        </div>
        {carregou && achados.length === 0 && <p className="vazio">{cupons.length ? "Nenhum cupom assim." : "Nenhum cupom ainda."}</p>}
        <ul className="cp-parede">
          {achados.slice(0, quantos).map((x) => {
            const l = ESTILOS_LOJA[x.loja] || ESTILOS_LOJA.outra;
            const vale = [limparTextoInterno(x.descricao), x.valor_minimo > 0 && `mínimo de R$ ${x.valor_minimo.toFixed(0)}`].filter(Boolean).join(", ");
            return (
              <li key={x.id}>
                <button type="button" onClick={() => abrir(x.id)} className={`cp ${x.status === "expirado" ? "is-vencido" : ""}`} style={{ "--cp": l.cartao ?? l.bg, "--cp-letra": l.fg } as React.CSSProperties}>
                  <span className="cp-loja">{l.logoUrl ? <img src={l.logoUrl} alt={l.nome} /> : l.nome}</span>
                  <span className="cp-meio">
                    <b>{x.codigo}</b>
                    {vale && <span>{vale}</span>}
                    <em>{x.status === "expirado" ? "Vencido" : x.status === "acabando" ? "Acabando" : limparValidadePublica(x.validade)}</em>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {achados.length > quantos && (
          <div className="botoes">
            <button type="button" className="fn-bot" onClick={() => setQuantos(quantos + 24)}>
              {`Mostrar mais, faltam ${achados.length - quantos}`}
            </button>
          </div>
        )}
      </div>

      {c && carregou && (
        <Folha larga titulo={c.codigo} fechar={() => abrir("")}>
          <CupomAberto
            key={c.id}
            cupom={c}
            grupos={gruposWa}
            arroba={arroba}
            logo={logoProjeto}
            padrao={padrao}
            setPadrao={setPadrao}
            linkInicial={linksResolvidos[c.loja] || padrao.linksPorLoja?.[c.loja] || ""}
            avisar={setAviso}
            mudarStatus={(status) => mudarStatus(c.id, status)}
            remover={() => remover(c.id)}
          />
        </Folha>
      )}
      {escolhido === "novo" && (
        <Folha titulo="Novo cupom" fechar={() => abrir("")}>
          <form onSubmit={adicionar} className="formu">
            <label>
              Código
              <input required value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="MELI20" className="campo uppercase" />
            </label>
            <label>
              Loja
              <select value={loja} onChange={(e) => setLoja(e.target.value)} className="campo">
                {Object.entries(ESTILOS_LOJA).map(([id, v]) => (
                  <option key={id} value={id}>
                    {v.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Desconto
              <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="R$ 20 acima de R$ 150" className="campo" />
            </label>
            <label>
              Compra mínima, em reais
              <input type="number" min={0} value={valorMin} onChange={(e) => setValorMin(e.target.value)} className="num campo" />
            </label>
            <label>
              Até quando vale
              <input value={validade} onChange={(e) => setValidade(e.target.value)} className="campo" />
            </label>
            <button type="submit" className="fn-bot is-forte">
              Salvar cupom
            </button>
          </form>
        </Folha>
      )}
    </>
  );
}
