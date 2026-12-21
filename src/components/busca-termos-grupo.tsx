"use client";

import { Fragment, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, Check, ChevronDown, KeyRound, Lock, Plus, RotateCw, SlidersHorizontal, Trash2 } from "lucide-react";
import type { BuscaTermos, DisponibilidadeBusca, EstadoTermo, FiltrosTermo, LojaBusca } from "@/lib/busca-termos";
import { LIMITES_BUSCA, LOJAS_BUSCA, NOMES_LOJAS, filtrosTermosParaSalvar, lerTermosBusca } from "@/lib/termos-busca";

type Busca = BuscaTermos & { estado: EstadoTermo[] };
type Numerico = "desconto_min" | "preco_min" | "preco_max" | "vendas_min" | "avaliacao_min" | "intervalo_horas" | "paginas" | "por_pagina";
type Rascunho = Omit<Busca, Numerico> & Record<Numerico, number | undefined>;
type Resposta = {
  busca: Busca;
  credenciais: Record<LojaBusca, boolean>;
  motivos_lojas?: Partial<Record<LojaBusca, string>>;
  disponibilidade: DisponibilidadeBusca;
  novas?: number;
  consultados?: number;
  falhas?: number;
  erro?: string;
};

export type EstadoFormularioBusca = { pendencias: number; salvando: boolean; pronto: boolean };

const endpoint = "/api/grupos/busca";
const dataCurta = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const horaCurta = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaCurto = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const numeroLocal = new Intl.NumberFormat("pt-BR");
const reais = (n: number) => `R$ ${numeroLocal.format(n)}`;

type CampoTermo = "preco_alvo" | "desconto_min" | "preco_min" | "preco_max" | "vendas_min" | "avaliacao_min";
const SEM_AJUSTE: FiltrosTermo = { lojas: null, desconto_min: null, preco_min: null, preco_max: null, vendas_min: null, avaliacao_min: null, preco_alvo: null };
const CAMPOS_TERMO: Array<{ chave: CampoTermo; rotulo: string; max: number; step: number | "any"; herdado: (v: number) => string }> = [
  { chave: "desconto_min", rotulo: "Desconto mín. (%)", max: 99, step: 1, herdado: (v) => `${v}%` },
  { chave: "preco_min", rotulo: "Preço mín. (R$)", max: 1_000_000, step: "any", herdado: reais },
  { chave: "preco_max", rotulo: "Preço máx. (R$)", max: 1_000_000, step: "any", herdado: reais },
  { chave: "vendas_min", rotulo: "Vendas mín.", max: 10_000_000, step: 1, herdado: (v) => String(v) },
  { chave: "avaliacao_min", rotulo: "Nota mín. (0–5)", max: 5, step: "any", herdado: (v) => String(v) },
];
const quando = (iso: string) => dataCurta.format(new Date(iso));
function proximaEm(iso: string) {
  const data = new Date(iso);
  return diaCurto.format(data) === diaCurto.format(new Date()) ? horaCurta.format(data) : quando(iso);
}

export function BuscaTermosGrupo({
  jid, grupoAtivo, formulario, aoMudarEstado, aoBuscar,
}: {
  jid: string;
  grupoAtivo: boolean;
  formulario: string;
  aoMudarEstado: (estado: EstadoFormularioBusca) => void;
  aoBuscar: () => void;
}) {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [entrada, setEntrada] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [avisoTermo, setAvisoTermo] = useState("");
  const [mensagem, setMensagem] = useState<{ erro?: boolean; texto: string } | null>(null);
  const [abertos, setAbertos] = useState<string[]>([]);
  const salvos = dados?.busca.termos;
  const pendencias = dados && rascunho
    ? Object.keys(rascunho).filter((chave) =>
      chave !== "estado" && JSON.stringify(rascunho[chave as keyof Busca]) !== JSON.stringify(dados.busca[chave as keyof Busca]),
    ).length + Number(Boolean(entrada.trim()))
    : 0;
  const pronto = Boolean(rascunho);

  useEffect(() => {
    aoMudarEstado({ pendencias, salvando, pronto });
  }, [aoMudarEstado, pendencias, salvando, pronto]);

  useEffect(() => {
    if (salvando || buscando) return;
    const controller = new AbortController();
    async function consultar() {
      try {
        const r = await fetch(`${endpoint}?jid=${encodeURIComponent(jid)}`, { signal: controller.signal });
        const d = (await r.json()) as Resposta;
        if (!r.ok) throw new Error(d.erro || "Não deu para carregar a busca por termos.");
        if (controller.signal.aborted) return;
        setDados(d);
        setRascunho((atual) => atual ?? d.busca);
      } catch (e) {
        if (!controller.signal.aborted) setMensagem({ erro: true, texto: e instanceof Error ? e.message : "Não deu para carregar a busca por termos." });
      }
    }
    void consultar();
    const timer = window.setInterval(consultar, 10_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [jid, salvando, buscando]);

  if (!dados || !rascunho) return <p role={mensagem?.erro ? "alert" : "status"} className="text-sm text-tinta-2">{mensagem?.texto || "Carregando busca por termos..."}</p>;

  const b = rascunho;
  const { busca, credenciais, disponibilidade, motivos_lojas } = dados;
  const conflito = (f: { preco_min: number | null | undefined; preco_max: number | null | undefined }) =>
    Boolean(f.preco_min && f.preco_max && f.preco_min > f.preco_max);
  const grupoEmConflito = conflito(b);
  const estadoDe = new Map(busca.estado.map((e) => [e.termo, e]));
  const estados = busca.termos.flatMap((termo) => estadoDe.get(termo) ?? []);
  const ultima = estados.reduce<EstadoTermo | undefined>((maisRecente, e) =>
    e.ultima_busca && (!maisRecente || e.ultima_busca > maisRecente.ultima_busca) ? e : maisRecente, undefined);
  const podeAgendar = b.ativa && busca.ativa && grupoAtivo && b.lojas.some((loja) => credenciais[loja]);
  const proxima = podeAgendar && busca.termos.length && busca.termos.every((termo) => estadoDe.get(termo)?.proxima_busca)
    ? estados.map((e) => e.proxima_busca).filter(Boolean).sort()[0] : "";
  const lojasSemChave = b.lojas.filter((loja) => !credenciais[loja]);
  const emAndamento = buscando || disponibilidade.estado === "buscando";
  const espera = disponibilidade.estado === "espera" ? Math.max(1, Math.ceil((disponibilidade.ate - Date.now()) / 60_000)) : 0;
  const precisaSalvar = pendencias > 0;
  const bloqueio = precisaSalvar ? "Salve as alterações antes de buscar."
    : !b.ativa ? "Ligue a busca automática para buscar."
    : disponibilidade.estado === "bloqueada" ? disponibilidade.motivo : "";

  function adicionarTermo() {
    const candidatos = lerTermosBusca(entrada);
    const novos = candidatos.filter((termo) => !b.termos.includes(termo));
    if (!candidatos.length) {
      setAvisoTermo("Digite um termo para adicionar.");
      return null;
    }
    if (!novos.length) {
      setAvisoTermo("Esse termo já está na lista.");
      return null;
    }
    if (b.termos.length + novos.length > LIMITES_BUSCA.termos) {
      setAvisoTermo(`O limite é de ${LIMITES_BUSCA.termos} termos.`);
      return null;
    }
    setEntrada("");
    setAvisoTermo(novos.length === 1 ? `${novos[0]} adicionado.` : `${novos.length} termos adicionados.`);
    return [...b.termos, ...novos];
  }

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (salvando) return;
    const termos = entrada.trim() ? adicionarTermo() : b.termos;
    if (!termos) return;
    setRascunho({ ...b, termos });
    setSalvando(true);
    setMensagem(null);
    try {
      const r = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...b, estado: undefined, jid, termos: termos.join("\n"), filtros_termos: filtrosTermosParaSalvar(dados?.busca.filtros_termos ?? {}, b.filtros_termos) }),
      });
      const d = (await r.json()) as Resposta;
      if (!r.ok) throw new Error(d.erro || "Não deu para salvar a busca.");
      setDados(d);
      setRascunho(d.busca);
      setMensagem({ texto: "Busca por termos salva." });
    } catch (e) {
      setMensagem({ erro: true, texto: e instanceof Error ? e.message : "Não deu para salvar a busca." });
    } finally {
      setSalvando(false);
    }
  }

  async function buscarAgora() {
    if (emAndamento || bloqueio || disponibilidade.estado !== "pronta") return;
    setBuscando(true);
    setMensagem(null);
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jid }),
      });
      const d = (await r.json()) as Resposta;
      if (d.busca) setDados(d);
      if (!r.ok) {
        if (r.status === 409 || r.status === 429) return;
        throw new Error(d.erro || "Não deu para concluir a busca.");
      }
      if (d.novas) aoBuscar();
      setMensagem({ texto: `Busca concluída · +${d.novas ?? 0} novas ofertas${d.falhas ? ` · ${d.falhas} termo(s) com falha` : ""}.` });
    } catch (e) {
      setMensagem({ erro: true, texto: e instanceof Error ? e.message : "Não deu para concluir a busca." });
    } finally {
      setBuscando(false);
    }
  }

  function ajustarTermo(termo: string, mudanca: Partial<FiltrosTermo>) {
    const proximo = { ...(b.filtros_termos[termo] ?? SEM_AJUSTE), ...mudanca };
    const { [termo]: _antigo, ...resto } = b.filtros_termos;
    setRascunho({ ...b, filtros_termos: Object.values(proximo).every((v) => v === null) ? resto : { ...resto, [termo]: proximo } });
  }

  function campoDoTermo(termo: string, chave: CampoTermo, rotulo: string, max: number, step: number | "any", herdado: (v: number) => string) {
    const proprio = b.filtros_termos[termo]?.[chave] ?? null;
    const doGrupo = (chave === "preco_alvo" ? b.preco_alvo : b[chave]) || 0;
    const desligado = proprio === 0;
    const rotuloFixo = chave === "preco_alvo" ? "Sem alvo neste termo" : "Desligado neste termo";
    return (
      <div className="min-w-0 text-xs font-semibold text-tinta-2">
        <label htmlFor={`${formulario}-${termo}-${chave}`}>{rotulo}</label>
        {desligado ? (
          <p id={`${formulario}-${termo}-${chave}`} className="campo mt-1 flex !h-11 w-full items-center bg-rebaixo px-2 text-xs text-tinta-2 md:!h-10">{rotuloFixo}</p>
        ) : (
          <input id={`${formulario}-${termo}-${chave}`} type="number" min={0} max={max} step={step} inputMode={step === 1 ? "numeric" : "decimal"}
            value={proprio ?? ""}
            placeholder={proprio === null ? (doGrupo > 0 ? `Herdado: ${herdado(doGrupo)}` : "Herdado: —") : undefined}
            className={`campo mt-1 !h-11 w-full px-2 text-sm md:!h-10 ${proprio === null ? "border-dashed border-linha-forte bg-fundo" : chave === "preco_alvo" ? "border-ok" : ""}`}
            onChange={(e) => ajustarTermo(termo, { [chave]: e.target.value === "" ? null : Number(e.target.value) })} />
        )}
        <span className="mt-1 flex flex-wrap items-center gap-x-2">
          <span className={proprio === null ? "" : desligado ? "text-tinta-2" : "text-fogo"}>{proprio === null ? "Herdado" : desligado ? "Desligado" : "Próprio"}</span>
          {proprio === null && doGrupo > 0 && <button type="button" className="font-semibold underline" onClick={() => ajustarTermo(termo, { [chave]: 0 })}>Desligar aqui</button>}
          {proprio !== null && <button type="button" className="font-semibold underline" onClick={() => ajustarTermo(termo, { [chave]: null })}>Herdar</button>}
          {desligado && <button type="button" className="font-semibold underline" onClick={() => ajustarTermo(termo, { [chave]: doGrupo || 1 })}>Definir valor</button>}
        </span>
      </div>
    );
  }

  function ajustesDoTermo(termo: string) {
    const f = b.filtros_termos[termo] ?? SEM_AJUSTE;
    const disponiveis = LOJAS_BUSCA.filter((loja) => credenciais[loja]);
    const emConflito = conflito({ preco_min: f.preco_min ?? b.preco_min, preco_max: f.preco_max ?? b.preco_max });
    return (
      <div className="mt-1 space-y-3 border-t border-linha-forte pt-3">
        {campoDoTermo(termo, "preco_alvo", "Preço-alvo (R$)", 1_000_000, "any", reais)}
        <div className="grid grid-cols-2 gap-2">
          {CAMPOS_TERMO.slice(0, 3).map((c) => <Fragment key={c.chave}>{campoDoTermo(termo, c.chave, c.rotulo, c.max, c.step, c.herdado)}</Fragment>)}
        </div>
        <details className="rounded-[10px] bg-fundo">
          <summary className="min-h-10 cursor-pointer px-3 py-2 text-xs font-bold">Vendas e nota</summary>
          <div className="grid grid-cols-2 gap-2 px-3 pb-3">
            {CAMPOS_TERMO.slice(3).map((c) => <Fragment key={c.chave}>{campoDoTermo(termo, c.chave, c.rotulo, c.max, c.step, c.herdado)}</Fragment>)}
          </div>
        </details>
        <div className="text-xs font-semibold text-tinta-2">
          <p>Lojas neste termo</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" aria-pressed={f.lojas === null} className={`min-h-10 rounded-full border px-3 ${f.lojas === null ? "border-tinta text-tinta" : "border-linha-forte"}`}
              onClick={() => ajustarTermo(termo, { lojas: null })}>Herdar do grupo</button>
            <button type="button" aria-pressed={f.lojas !== null} disabled={!disponiveis.length}
              className={`min-h-10 rounded-full border px-3 disabled:opacity-55 ${f.lojas !== null ? "border-tinta text-tinta" : "border-linha-forte"}`}
              onClick={() => ajustarTermo(termo, { lojas: b.lojas.filter((l) => credenciais[l]).length ? b.lojas.filter((l) => credenciais[l]) : disponiveis })}>Escolher neste termo</button>
          </div>
          {f.lojas !== null && (
            <div className="mt-2 flex flex-wrap gap-3">
              {disponiveis.map((loja) => (
                <label key={loja} className="flex min-h-10 items-center gap-2 font-bold text-tinta">
                  <input type="checkbox" className="size-4 accent-[var(--wa-verde)]" checked={f.lojas!.includes(loja)}
                    onChange={() => {
                      const novas = LOJAS_BUSCA.filter((l) => (l === loja ? !f.lojas!.includes(l) : f.lojas!.includes(l)));
                      ajustarTermo(termo, { lojas: novas.length ? novas : f.lojas });
                    }} />
                  {NOMES_LOJAS[loja]}
                </label>
              ))}
            </div>
          )}
        </div>
        {emConflito && <p role="alert" className="rounded-[8px] bg-erro-suave px-2.5 py-1.5 text-xs text-erro">O preço mínimo não pode passar do máximo neste termo.</p>}
        {b.filtros_termos[termo] && (
          <button type="button" className="text-xs font-semibold underline" onClick={() => {
            const { [termo]: _antigo, ...resto } = b.filtros_termos;
            setRascunho({ ...b, filtros_termos: resto });
          }}>Voltar ao padrão do grupo</button>
        )}
      </div>
    );
  }

  function campo(chave: Numerico, rotulo: string, max: number, min = 0, step: number | "any" = 1) {
    return (
      <label className="min-w-0 text-xs font-semibold text-tinta-2">
        {rotulo}
        <input type="number" min={min} max={max} step={step} inputMode={step === 1 ? "numeric" : "decimal"}
          value={b[chave] || ""} placeholder={min ? undefined : "0"} className="campo mt-1 !h-11 w-full px-2 text-sm md:!h-10"
          onChange={(e) => {
            const valor = e.target.value;
            setRascunho({ ...b, [chave]: valor === "" && min ? undefined : Number(valor) });
          }}
          required={min > 0}
        />
      </label>
    );
  }

  return (
    <form id={formulario} onSubmit={salvar} onInvalidCapture={(e) => {
      const avancado = e.target instanceof HTMLElement ? e.target.closest("details") : null;
      if (avancado) avancado.open = true;
    }}>
      <fieldset disabled={salvando} className="space-y-3">
        <legend className="sr-only">Configuração da busca por termos</legend>
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
          <span>
            <span className="block text-[15px] font-bold text-tinta">Busca automática {b.ativa ? "ligada" : "desligada"}</span>
            <span className="block text-xs text-tinta-2">Os achados passam pelos filtros do grupo.</span>
          </span>
          <input type="checkbox" role="switch" aria-label="Busca automática" className="peer sr-only" checked={b.ativa}
            onChange={(e) => setRascunho({ ...b, ativa: e.target.checked })} />
          <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full bg-tinta-3 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white peer-checked:bg-[var(--wa-verde)] peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-foco" />
        </label>

        <section aria-label="Status da busca" className="rounded-[14px] border border-linha-forte bg-fundo p-3">
          <div className="grid items-center gap-2 md:grid-cols-[1fr_auto]">
            <div className="flex flex-wrap gap-1.5">
              {b.lojas.map((loja) => {
                const erro = estados.some((e) => e.erros_lojas?.[loja]);
                const ok = estados.some((e) => e.lojas_ok?.includes(loja));
                const status = !credenciais[loja] ? "Sem chave" : erro ? "Erro" : ok ? "Ok" : "Sem registro";
                const Icone = !credenciais[loja] ? KeyRound : erro ? AlertCircle : ok ? Check : null;
                return (
                  <span key={loja} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                    !credenciais[loja] ? "bg-alerta-suave text-alerta" : erro ? "bg-erro-suave text-erro" : ok ? "bg-ok-suave text-ok" : "bg-rebaixo text-tinta-2"
                  }`}>
                    {Icone && <Icone size={12} aria-hidden="true" />}{NOMES_LOJAS[loja]} · {status}
                  </span>
                );
              })}
              {!b.lojas.length && <span className="text-xs text-tinta-2">Nenhuma loja selecionada</span>}
            </div>
            {(ultima || proxima) && (
              <div className="text-xs text-tinta-2 md:col-span-2 md:row-start-2 md:flex md:flex-wrap md:justify-between md:gap-x-2">
                {ultima && <span>Última busca <strong>{quando(ultima.ultima_busca)} · +{ultima.novas} novas</strong></span>}
                {proxima && <span>{ultima && <span className="md:hidden"> · </span>}Próxima a partir de <strong>{proximaEm(proxima)}</strong></span>}
              </div>
            )}
            <button type="button" onClick={buscarAgora}
              disabled={emAndamento || !!bloqueio || disponibilidade.estado !== "pronta"}
              aria-busy={emAndamento}
              className="btn-secundario !min-h-10 w-full gap-2 !rounded-full !px-3 text-sm disabled:opacity-55 md:col-start-2 md:row-start-1 md:!min-h-8 md:w-auto">
              <RotateCw size={14} className={emAndamento ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
              {emAndamento ? "Buscando..." : espera && !bloqueio ? `Buscar em ${espera} min` : "Buscar agora"}
            </button>
          </div>
          <p className={`mt-2 text-xs text-tinta-2 ${bloqueio || espera ? "" : "hidden md:block"}`}>
            {bloqueio || "Consulta os termos liberados nas lojas com chave, respeitando os intervalos e a cota das APIs."}
          </p>
          <div aria-live="polite" role="status">
            {emAndamento && <p className="mt-2 rounded-lg bg-info-suave p-2 text-xs font-semibold text-fogo-forte">Busca em andamento. O botão será liberado ao concluir.</p>}
          </div>
        </section>

        {lojasSemChave.length > 0 && (
          <p className="rounded-[12px] border border-alerta/30 bg-alerta-suave p-3 text-xs text-fogo-forte">
            <strong>{lojasSemChave.map((loja) => NOMES_LOJAS[loja]).join(" e ")} sem chave da API.</strong>{" "}
            <Link href="/marcas" className="font-semibold underline">Configurar em Afiliados</Link>
          </p>
        )}

        <section aria-labelledby={`${formulario}-termos`}>
          <div className="flex items-center justify-between gap-2">
            <label id={`${formulario}-termos`} htmlFor={`${formulario}-novo`} className="text-sm font-bold">Termos de busca ({b.termos.length})</label>
            <span className="hidden text-xs text-tinta-2 md:inline">Pressione Enter para adicionar</span>
          </div>
          <div className="mt-2 flex gap-2">
            <input id={`${formulario}-novo`} value={entrada} maxLength={LIMITES_BUSCA.tamanhoTermo}
              className="campo !h-11 min-w-0 flex-1 px-3 text-sm md:!h-10" placeholder="Ex.: pikachu pelúcia"
              onChange={(e) => { setEntrada(e.target.value); setAvisoTermo(""); }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                const termos = adicionarTermo();
                if (termos) setRascunho({ ...b, termos });
              }} />
            <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] bg-rebaixo px-3 text-sm font-bold hover:bg-acao-suave md:min-h-10"
              onClick={() => { const termos = adicionarTermo(); if (termos) setRascunho({ ...b, termos }); }}>
              <Plus size={16} aria-hidden="true" />Adicionar
            </button>
          </div>
          <p role="status" className={avisoTermo ? "mt-2 text-xs text-tinta-2" : "sr-only"}>{avisoTermo}</p>
          <ul className="mt-2 space-y-2">
            {b.termos.map((termo) => {
              const e = estadoDe.get(termo);
              const novo = !salvos?.includes(termo);
              const erros = LOJAS_BUSCA.filter((loja) => e?.erros_lojas?.[loja]);
              const mostrarProxima = podeAgendar && e?.proxima_busca;
              return (
                <li key={termo} className={`rounded-[12px] border px-3 pb-2 ${
                  novo ? "border-dashed border-fogo bg-fogo-suave" : abertos.includes(termo) ? "border-[1.5px] border-fogo" : "border-linha-forte"
                }`}>
                  <div className="flex min-h-11 items-center justify-between gap-2 md:min-h-9">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold">{termo}</p>
                      <p className="mt-0.5 flex flex-wrap gap-1 text-xs font-bold">
                        {b.filtros_termos[termo]
                          ? <span className="rounded-full bg-fogo-suave px-2 py-0.5 text-fogo">Personalizado</span>
                          : <span className="rounded-full bg-rebaixo px-2 py-0.5 text-tinta-2">Herda do grupo</span>}
                        {b.filtros_termos[termo]?.preco_alvo ? <span className="rounded-full bg-ok-suave px-2 py-0.5 text-ok">Alvo ≤ {reais(b.filtros_termos[termo]!.preco_alvo!)}</span> : null}
                        {b.filtros_termos[termo]?.preco_alvo === 0 ? <span className="rounded-full bg-rebaixo px-2 py-0.5 text-tinta-2">Sem alvo</span> : null}
                      </p>
                      {!novo && <p className="text-xs text-tinta-2">{e?.ultima_busca ? `Última ${quando(e.ultima_busca)} · +${e.novas} novas` : "Ainda não buscado"}</p>}
                    </div>
                    <div className="flex shrink-0 items-center">
                      {novo && <span className="rounded-full bg-alerta-suave px-2 py-0.5 text-xs font-bold text-alerta">Não salvo</span>}
                      {!novo && e?.lojas_ok?.length && !e.erro ? <span className="rounded-full bg-ok-suave px-2 py-0.5 text-xs font-bold text-ok">Ok</span> : null}
                      <button type="button" aria-expanded={abertos.includes(termo)} aria-controls={`${formulario}-${termo}-ajustes`}
                        className="ml-1 inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-bold text-tinta-2 hover:bg-rebaixo md:min-h-[34px]"
                        onClick={() => setAbertos(abertos.includes(termo) ? abertos.filter((t) => t !== termo) : [...abertos, termo])}>
                        <SlidersHorizontal size={14} aria-hidden="true" />Filtros
                      </button>
                      <button type="button" aria-label={`Remover termo ${termo}`}
                        className="grid min-h-11 min-w-11 place-items-center rounded-lg text-tinta-2 hover:bg-erro-suave hover:text-erro md:min-h-9 md:min-w-9"
                        onClick={() => {
                          setRascunho({ ...b, termos: b.termos.filter((t) => t !== termo) });
                          setAvisoTermo(`${termo} removido.`);
                        }}>
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {abertos.includes(termo) && <div id={`${formulario}-${termo}-ajustes`}>{ajustesDoTermo(termo)}</div>}
                  {erros.filter((loja) => b.lojas.includes(loja)).map((loja) => (
                    <p key={loja} className="mt-1 rounded-lg bg-erro-suave px-2 py-1.5 text-xs text-erro">
                      <strong>{NOMES_LOJAS[loja]}</strong> · {e?.erros_lojas[loja]}
                      {mostrarProxima && <> Próxima tentativa a partir de <strong>{proximaEm(mostrarProxima)}.</strong></>}
                    </p>
                  ))}
                  {e?.erro && !erros.length && <p className="mt-1 rounded-lg bg-erro-suave px-2 py-1.5 text-xs text-erro">{e.erro}</p>}
                  {mostrarProxima && !erros.some((loja) => b.lojas.includes(loja)) && (
                    <p className="text-xs text-tinta-2">Próxima a partir de {proximaEm(mostrarProxima)}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="sr-only">Lojas de busca</legend>
          {LOJAS_BUSCA.map((loja) => {
            const marcada = b.lojas.includes(loja);
            const indisponivel = !credenciais[loja];
            return (
              <label key={loja} className={`flex min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[10px] border p-2 text-sm font-bold md:min-h-10 ${
                indisponivel && !marcada ? "cursor-not-allowed border-dashed border-linha-forte bg-fundo" : `cursor-pointer ${marcada ? "border-tinta" : "border-linha-forte"}`
              }`}>
                {indisponivel && !marcada
                  ? <Lock size={14} aria-hidden="true" className="text-tinta-2" />
                  : <input type="checkbox" checked={marcada} className="size-4 accent-[var(--wa-verde)]"
                    onChange={() => setRascunho({ ...b, lojas: LOJAS_BUSCA.filter((l) => l === loja ? !marcada : b.lojas.includes(l)) })} />}
                {NOMES_LOJAS[loja]}
                <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] ${indisponivel ? "bg-rebaixo text-tinta-2" : "bg-ok-suave text-ok"}`}>{indisponivel ? "Indisponível" : "Ok"}</span>
                {indisponivel && <span className="basis-full text-xs font-normal leading-snug text-tinta-2">
                  {motivos_lojas?.[loja] || "Sem chave da API."}{" "}
                  <Link href="/marcas" className="font-semibold underline">Configurar em Afiliados</Link>
                </span>}
              </label>
            );
          })}
        </fieldset>

        <div className="flex flex-col gap-2 rounded-[10px] bg-fundo p-2.5 md:flex-row md:items-center md:justify-between md:gap-3">
          <label htmlFor={`${formulario}-alvo`} className="min-w-0 text-xs font-semibold text-tinta-2">
            <span className="block text-sm font-bold text-tinta">Preço-alvo do grupo (opcional · teto inclusivo)</span>
            Ofertas nesse valor ou abaixo vão para a frente da fila. Vazio = sem alvo.
          </label>
          <span className="flex items-center gap-1 text-sm font-bold text-tinta-2">R$
            <input id={`${formulario}-alvo`} type="number" min={0} max={1_000_000} step="any" inputMode="decimal" placeholder="Sem alvo"
              value={b.preco_alvo ?? ""} className={`campo !h-11 w-full px-2 text-sm md:!h-10 md:w-[120px] ${b.preco_alvo ? "border-ok" : ""}`}
              onChange={(e) => setRascunho({ ...b, preco_alvo: e.target.value === "" ? null : Number(e.target.value) })} />
          </span>
        </div>
        {grupoEmConflito && <p role="alert" className="rounded-[8px] bg-erro-suave px-2.5 py-1.5 text-xs text-erro">O preço mínimo não pode passar do máximo.</p>}
        <div className="grid grid-cols-3 gap-2">
          {campo("desconto_min", "Desconto mín. (%)", 99)}
          {campo("preco_min", "Preço mín. (R$)", 1_000_000, 0, "any")}
          {campo("preco_max", "Preço máx. (R$)", 1_000_000, 0, "any")}
        </div>

        <details className="group rounded-[14px] border border-linha-forte bg-fundo">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
            <span>
              <strong className="block text-sm">Avançado</strong>
              <span className="block text-xs text-tinta-2 group-open:hidden">
                Vendas ≥ {b.vendas_min} · Nota ≥ {numeroLocal.format(b.avaliacao_min ?? 0)} · A cada {b.intervalo_horas ?? "–"}h · {b.paginas ?? "–"} pág. × {b.por_pagina ?? "–"}
              </span>
            </span>
            <ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-2 border-t border-linha-forte p-3">
            <div className="grid grid-cols-2 gap-2">
              {campo("vendas_min", "Vendas mínimas", 10_000_000)}
              {campo("avaliacao_min", "Nota mínima (0–5)", 5, 0, "any")}
            </div>
            <p className="text-xs text-tinta-2">Vendas e nota só filtram quando a loja informa esses dados.</p>
            <div className="grid grid-cols-3 gap-2">
              {campo("intervalo_horas", "Intervalo (1–48 h)", LIMITES_BUSCA.intervaloMaxHoras, LIMITES_BUSCA.intervaloMinHoras, "any")}
              {campo("paginas", "Páginas (1–3)", LIMITES_BUSCA.paginas, 1)}
              {campo("por_pagina", "Por pág. (1–50)", LIMITES_BUSCA.porPagina, 1)}
            </div>
            <p className="text-xs text-tinta-2">Cada termo aguarda o intervalo escolhido mais até 1 h de margem, com até 3 páginas de 50 produtos.</p>
          </div>
        </details>
        <p role={mensagem?.erro ? "alert" : "status"} className={mensagem ? `text-sm ${mensagem.erro ? "text-erro" : "text-ok"}` : "sr-only"}>{mensagem?.texto}</p>
      </fieldset>
    </form>
  );
}
