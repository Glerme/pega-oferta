"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  ChevronDown,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { BuscaTermos, DisponibilidadeBusca, DisponibilidadeLoja, EstadoTermo, LojaBusca } from "@/lib/busca-termos";
import { LIMITES_BUSCA, LOJAS_BUSCA, LOJAS_BUSCA_PADRAO, NOMES_LOJAS, lerTermosBusca } from "@/lib/termos-busca";
import {
  centavosParaReais,
  formatarCentavos,
  formatarReais,
  limparSobrescritasTermo,
  reaisParaCentavos,
  resolverFiltrosTermo,
  validarFiltrosGrupoETermos,
  type RegraTermoBusca,
} from "@/lib/busca-termos-regras";

type Busca = BuscaTermos & { estado: EstadoTermo[]; regras: RegraTermoBusca[] };
type Numerico = "desconto_min" | "preco_min" | "preco_max" | "vendas_min" | "avaliacao_min" | "intervalo_horas" | "paginas" | "por_pagina";
type Rascunho = Omit<Busca, Numerico> & Record<Numerico, number | undefined>;
type Resposta = {
  busca: Busca;
  credenciais: Record<LojaBusca, boolean>;
  lojas_disponibilidade?: Record<LojaBusca, DisponibilidadeLoja>;
  disponibilidade: DisponibilidadeBusca;
  novas?: number;
  consultados?: number;
  falhas?: number;
  erro?: string;
};

export type EstadoFormularioBusca = {
  pendencias: number;
  salvando: boolean;
  pronto: boolean;
  errosValidacao: number;
};

const endpoint = "/api/grupos/busca";
const dataCurta = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const horaCurta = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaCurto = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const numeroLocal = new Intl.NumberFormat("pt-BR");
const quando = (iso: string) => dataCurta.format(new Date(iso));
function proximaEm(iso: string) {
  const data = new Date(iso);
  return diaCurto.format(data) === diaCurto.format(new Date()) ? horaCurta.format(data) : quando(iso);
}

function normalizarRegrasLista(termos: string[], regras: RegraTermoBusca[] = []): RegraTermoBusca[] {
  const mapa = new Map(regras.map((r) => [r.termo, r]));
  return termos
    .map((termo) => mapa.get(termo))
    .filter((r): r is RegraTermoBusca => Boolean(r));
}

function resumoCurtoTermo(padrao: {
  lojas: LojaBusca[];
  desconto_min: number;
  preco_min: number;
  preco_max: number;
  vendas_min: number;
  avaliacao_min: number;
}, regra?: RegraTermoBusca) {
  const r = resolverFiltrosTermo(padrao, regra);
  const partes: string[] = [];
  if (!r.preco_alvo_centavos) partes.push("Sem preço-alvo");
  if (r.desconto_min > 0) partes.push(`Desc. ≥ ${r.desconto_min}%`);
  if (r.preco_min > 0 || r.preco_max > 0) {
    partes.push(
      r.preco_max > 0
        ? `R$ ${numeroLocal.format(r.preco_min || 0)}–${numeroLocal.format(r.preco_max)}`
        : `A partir de R$ ${numeroLocal.format(r.preco_min)}`
    );
  }
  if (!r.campos_herdados.lojas) {
    partes.push(r.lojas.map((l) => NOMES_LOJAS[l]).join(", "));
  }
  return partes.join(" · ") || "Usa todos os padrões do grupo";
}

export function BuscaTermosGrupo({
  jid,
  grupoAtivo,
  formulario,
  aoMudarEstado,
  aoBuscar,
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
  const [expandido, setExpandido] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [avisoTermo, setAvisoTermo] = useState("");
  const [mensagem, setMensagem] = useState<{ erro?: boolean; texto: string } | null>(null);

  const salvos = dados?.busca.termos;
  const padraoAtual = rascunho
    ? {
        lojas: rascunho.lojas,
        desconto_min: Number(rascunho.desconto_min ?? 0),
        preco_min: Number(rascunho.preco_min ?? 0),
        preco_max: Number(rascunho.preco_max ?? 0),
        vendas_min: Number(rascunho.vendas_min ?? 0),
        avaliacao_min: Number(rascunho.avaliacao_min ?? 0),
      }
    : null;

  const validacao = padraoAtual && rascunho
    ? validarFiltrosGrupoETermos(padraoAtual, rascunho.regras || [])
    : { valido: true, erros: [], avisos: [] };
  const errosValidacao = validacao.erros.length;

  const pendencias =
    dados && rascunho
      ? Object.keys(rascunho).filter(
          (chave) =>
            chave !== "estado" &&
            JSON.stringify(rascunho[chave as keyof Busca]) !== JSON.stringify(dados.busca[chave as keyof Busca])
        ).length + Number(Boolean(entrada.trim()))
      : 0;
  const pronto = Boolean(rascunho);

  useEffect(() => {
    aoMudarEstado({ pendencias, salvando, pronto, errosValidacao });
  }, [aoMudarEstado, pendencias, salvando, pronto, errosValidacao]);

  useEffect(() => {
    if (salvando || buscando) return;
    const controller = new AbortController();
    async function consultar() {
      try {
        const r = await fetch(`${endpoint}?jid=${encodeURIComponent(jid)}`, { signal: controller.signal });
        const d = (await r.json()) as Resposta;
        if (!r.ok) throw new Error(d.erro || "Não deu para carregar a busca por termos.");
        if (controller.signal.aborted) return;
        const buscaNormalizada: Busca = { ...d.busca, regras: d.busca.regras || [] };
        const respNorm: Resposta = { ...d, busca: buscaNormalizada };
        setDados(respNorm);
        setRascunho((atual) => atual ?? buscaNormalizada);
      } catch (e) {
        if (!controller.signal.aborted) {
          setMensagem({ erro: true, texto: e instanceof Error ? e.message : "Não deu para carregar a busca por termos." });
        }
      }
    }
    void consultar();
    const timer = window.setInterval(consultar, 10_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [jid, salvando, buscando]);

  if (!dados || !rascunho || !padraoAtual) {
    return (
      <p role={mensagem?.erro ? "alert" : "status"} className="text-sm text-tinta-2">
        {mensagem?.texto || "Carregando busca por termos..."}
      </p>
    );
  }

  const b = rascunho;
  const { busca, credenciais, disponibilidade } = dados;
  const lojasDisp = dados.lojas_disponibilidade;
  const estadoDe = new Map(busca.estado.map((e) => [e.termo, e]));
  const regraDe = new Map((b.regras || []).map((r) => [r.termo, r]));
  const estados = busca.termos.flatMap((termo) => estadoDe.get(termo) ?? []);
  const ultima = estados.reduce<EstadoTermo | undefined>(
    (maisRecente, e) => (e.ultima_busca && (!maisRecente || e.ultima_busca > maisRecente.ultima_busca) ? e : maisRecente),
    undefined
  );
  const podeAgendar = b.ativa && busca.ativa && grupoAtivo && b.lojas.some((loja) => credenciais[loja]);
  const proxima =
    podeAgendar && busca.termos.length && busca.termos.every((termo) => estadoDe.get(termo)?.proxima_busca)
      ? estados.map((e) => e.proxima_busca).filter(Boolean).sort()[0]
      : "";
  const lojasSelecionaveis = LOJAS_BUSCA.filter(
    (loja) => LOJAS_BUSCA_PADRAO.includes(loja) || credenciais[loja] || b.lojas.includes(loja)
  );
  const lojasIndisponiveis = LOJAS_BUSCA.filter((loja) => !lojasSelecionaveis.includes(loja));
  const lojasSemChave = b.lojas.filter((loja) => !credenciais[loja]);
  const emAndamento = buscando || disponibilidade.estado === "buscando";
  const espera =
    disponibilidade.estado === "espera" ? Math.max(1, Math.ceil((disponibilidade.ate - Date.now()) / 60_000)) : 0;
  const precisaSalvar = pendencias > 0;
  const bloqueio = precisaSalvar
    ? "Salve as alterações antes de buscar."
    : !b.ativa
      ? "Ligue a busca automática para buscar."
      : disponibilidade.estado === "bloqueada"
        ? disponibilidade.motivo
        : "";

  function atualizarRegra(termo: string, patch: Partial<RegraTermoBusca>) {
    const atual = regraDe.get(termo) ?? { termo };
    const proximaRegra: RegraTermoBusca = { ...atual, ...patch, termo };
    const temOverride =
      (proximaRegra.preco_alvo_centavos !== undefined && proximaRegra.preco_alvo_centavos !== null) ||
      (proximaRegra.lojas !== undefined && proximaRegra.lojas !== null) ||
      (proximaRegra.desconto_min !== undefined && proximaRegra.desconto_min !== null) ||
      (proximaRegra.preco_min !== undefined && proximaRegra.preco_min !== null) ||
      (proximaRegra.preco_max !== undefined && proximaRegra.preco_max !== null) ||
      (proximaRegra.vendas_min !== undefined && proximaRegra.vendas_min !== null) ||
      (proximaRegra.avaliacao_min !== undefined && proximaRegra.avaliacao_min !== null);
    const outras = (b.regras || []).filter((r) => r.termo !== termo);
    setRascunho({
      ...b,
      regras: normalizarRegrasLista(b.termos, temOverride ? [...outras, proximaRegra] : outras),
    });
  }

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
    if (salvando || errosValidacao > 0) return;
    const termos = entrada.trim() ? adicionarTermo() : b.termos;
    if (!termos) return;
    const regrasAtuais = normalizarRegrasLista(termos, b.regras);
    setRascunho({ ...b, termos, regras: regrasAtuais });
    setSalvando(true);
    setMensagem(null);
    try {
      const r = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...b,
          estado: undefined,
          jid,
          termos: termos.join("\n"),
          regras: regrasAtuais,
        }),
      });
      const d = (await r.json()) as Resposta;
      if (!r.ok) throw new Error(d.erro || "Não deu para salvar a busca.");
      const buscaNorm: Busca = { ...d.busca, regras: d.busca.regras || [] };
      setDados({ ...d, busca: buscaNorm });
      setRascunho(buscaNorm);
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
      if (d.busca) setDados({ ...d, busca: { ...d.busca, regras: d.busca.regras || [] } });
      if (!r.ok) {
        if (r.status === 409 || r.status === 429) return;
        throw new Error(d.erro || "Não deu para concluir a busca.");
      }
      if (d.novas) aoBuscar();
      setMensagem({
        texto: `Busca concluída · +${d.novas ?? 0} novas ofertas${d.falhas ? ` · ${d.falhas} termo(s) com falha` : ""}.`,
      });
    } catch (e) {
      setMensagem({ erro: true, texto: e instanceof Error ? e.message : "Não deu para concluir a busca." });
    } finally {
      setBuscando(false);
    }
  }

  const errosDoGrupo = validacao.erros.filter((e) => e.escopo === "grupo");

  function campoGrupo(chave: Numerico, rotulo: string, max: number, min = 0, step: number | "any" = 1) {
    const comErro = errosDoGrupo.some(
      (e) => e.campo === chave || (chave === "preco_max" && e.campo === "preco_min" && b.preco_min && b.preco_max && b.preco_min > b.preco_max)
    );
    return (
      <label className="min-w-0 text-xs font-semibold text-tinta-2">
        {rotulo}
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          inputMode={step === 1 ? "numeric" : "decimal"}
          value={b[chave] || ""}
          placeholder={min ? undefined : "0"}
          aria-invalid={comErro || undefined}
          className={`campo mt-1 !h-11 w-full px-2 text-sm md:!h-10 ${comErro ? "!border-erro" : ""}`}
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
    <form
      id={formulario}
      onSubmit={salvar}
      onInvalidCapture={(e) => {
        const avancado = e.target instanceof HTMLElement ? e.target.closest("details") : null;
        if (avancado) avancado.open = true;
      }}
    >
      <fieldset disabled={salvando} className="space-y-3">
        <legend className="sr-only">Configuração da busca por termos</legend>
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
          <span>
            <span className="block text-[15px] font-bold text-tinta">
              Busca automática {b.ativa ? "ligada" : "desligada"}
            </span>
            <span className="block text-xs text-tinta-2">Os achados passam pelos filtros do grupo.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label="Busca automática"
            className="peer sr-only"
            checked={b.ativa}
            onChange={(e) => setRascunho({ ...b, ativa: e.target.checked })}
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-tinta-3 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white peer-checked:bg-[var(--wa-verde)] peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-foco"
          />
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
                  <span
                    key={loja}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                      !credenciais[loja]
                        ? "bg-alerta-suave text-alerta"
                        : erro
                          ? "bg-erro-suave text-erro"
                          : ok
                            ? "bg-ok-suave text-ok"
                            : "bg-rebaixo text-tinta-2"
                    }`}
                  >
                    {Icone && <Icone size={12} aria-hidden="true" />}
                    {NOMES_LOJAS[loja]} · {status}
                  </span>
                );
              })}
              {!b.lojas.length && <span className="text-xs text-tinta-2">Nenhuma loja selecionada</span>}
            </div>
            {(ultima || proxima) && (
              <div className="text-xs text-tinta-2 md:col-span-2 md:row-start-2 md:flex md:flex-wrap md:justify-between md:gap-x-2">
                {ultima && (
                  <span>
                    Última busca <strong>{quando(ultima.ultima_busca)} · +{ultima.novas} novas</strong>
                  </span>
                )}
                {proxima && (
                  <span>
                    {ultima && <span className="md:hidden"> · </span>}Próxima a partir de{" "}
                    <strong>{proximaEm(proxima)}</strong>
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={buscarAgora}
              disabled={emAndamento || !!bloqueio || disponibilidade.estado !== "pronta"}
              aria-busy={emAndamento}
              className="btn-secundario !min-h-10 w-full gap-2 !rounded-full !px-3 text-sm disabled:opacity-55 md:col-start-2 md:row-start-1 md:!min-h-8 md:w-auto"
            >
              <RotateCw size={14} className={emAndamento ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
              {emAndamento ? "Buscando..." : espera && !bloqueio ? `Buscar em ${espera} min` : "Buscar agora"}
            </button>
          </div>
          <p className={`mt-2 text-xs text-tinta-2 ${bloqueio || espera ? "" : "hidden md:block"}`}>
            {bloqueio || "Consulta os termos liberados nas lojas com chave, respeitando os intervalos e a cota das APIs."}
          </p>
          <div aria-live="polite" role="status">
            {emAndamento && (
              <p className="mt-2 rounded-lg bg-info-suave p-2 text-xs font-semibold text-fogo-forte">
                Busca em andamento. O botão será liberado ao concluir.
              </p>
            )}
          </div>
        </section>

        {lojasSemChave.length > 0 && (
          <p className="rounded-[12px] border border-alerta/30 bg-alerta-suave p-3 text-xs text-fogo-forte">
            <strong>{lojasSemChave.map((loja) => NOMES_LOJAS[loja]).join(" e ")} sem chave da API.</strong>{" "}
            <Link href="/marcas" className="font-semibold underline">
              Configurar em Afiliados
            </Link>
          </p>
        )}

        <section aria-labelledby={`${formulario}-termos`}>
          <div className="flex items-center justify-between gap-2">
            <label id={`${formulario}-termos`} htmlFor={`${formulario}-novo`} className="text-sm font-bold">
              Termos de busca ({b.termos.length})
            </label>
            <span className="hidden text-xs text-tinta-2 md:inline">Cada termo herda do grupo ou personaliza</span>
          </div>
          <div className="mt-2 flex gap-2">
            <input
              id={`${formulario}-novo`}
              value={entrada}
              maxLength={LIMITES_BUSCA.tamanhoTermo}
              className="campo !h-11 min-w-0 flex-1 px-3 text-sm md:!h-10"
              placeholder="Ex.: cafeteira inox, fone bluetooth"
              onChange={(e) => {
                setEntrada(e.target.value);
                setAvisoTermo("");
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                const termos = adicionarTermo();
                if (termos) setRascunho({ ...b, termos });
              }}
            />
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] bg-rebaixo px-3 text-sm font-bold hover:bg-acao-suave md:min-h-10"
              onClick={() => {
                const termos = adicionarTermo();
                if (termos) setRascunho({ ...b, termos });
              }}
            >
              <Plus size={16} aria-hidden="true" />
              Adicionar
            </button>
          </div>
          <p role="status" className={avisoTermo ? "mt-2 text-xs text-tinta-2" : "sr-only"}>
            {avisoTermo}
          </p>

          <ul className="mt-2 space-y-2">
            {b.termos.map((termo) => {
              const e = estadoDe.get(termo);
              const regra = regraDe.get(termo);
              const resolvido = resolverFiltrosTermo(padraoAtual, regra);
              const aberto = expandido === termo;
              const novo = !salvos?.includes(termo);
              const errosLoja = LOJAS_BUSCA.filter((loja) => e?.erros_lojas?.[loja]);
              const errosTermo = validacao.erros.filter((err) => err.escopo === "termo" && err.termo === termo);
              const avisosTermo = validacao.avisos.filter((av) => av.escopo === "termo" && av.termo === termo);
              const mostrarProxima = podeAgendar && e?.proxima_busca;
              const alvoReais = centavosParaReais(regra?.preco_alvo_centavos);

              return (
                <li
                  key={termo}
                  className={`rounded-[12px] border px-3 py-2 ${
                    errosTermo.length
                      ? "border-erro bg-superficie"
                      : novo
                        ? "border-dashed border-fogo bg-fogo-suave"
                        : "border-linha-forte bg-superficie"
                  }`}
                >
                  <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="break-words text-sm font-bold text-tinta">{termo}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            resolvido.personalizado ? "bg-fogo-suave text-fogo" : "bg-rebaixo text-tinta-2"
                          }`}
                        >
                          {resolvido.personalizado ? "Personalizado" : "Herda do grupo"}
                        </span>
                        {resolvido.preco_alvo_centavos !== null && (
                          <span className="rounded-full bg-ok-suave px-2 py-0.5 text-[11px] font-bold text-ok">
                            Alvo ≤ {formatarCentavos(resolvido.preco_alvo_centavos)}
                          </span>
                        )}
                        {novo && (
                          <span className="rounded-full bg-alerta-suave px-2 py-0.5 text-[11px] font-bold text-alerta">
                            Não salvo
                          </span>
                        )}
                        {!novo && e?.lojas_ok?.length && !e.erro ? (
                          <span className="rounded-full bg-ok-suave px-2 py-0.5 text-[11px] font-bold text-ok">Ok</span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-tinta-2">
                        {resumoCurtoTermo(padraoAtual, regra)}
                        {!novo && (
                          <>
                            {" · "}
                            {e?.ultima_busca ? `Última ${quando(e.ultima_busca)} · +${e.novas} novas` : "Ainda não buscado"}
                          </>
                        )}
                      </p>
                      {e?.retidos_sem_preco ? (
                        <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-alerta-suave px-2 py-0.5 text-[11px] font-semibold text-alerta">
                          {e.retidos_sem_preco} item(ns) com preço desconhecido retido(s) fora da fila automática
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-expanded={aberto}
                        onClick={() => setExpandido(aberto ? null : termo)}
                        className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-linha-forte bg-fundo px-2.5 text-xs font-bold text-tinta hover:bg-rebaixo md:min-h-8"
                      >
                        <SlidersHorizontal size={12} aria-hidden="true" />
                        {aberto ? "Fechar" : "Filtros"}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remover termo ${termo}`}
                        className="grid min-h-11 min-w-11 place-items-center rounded-lg text-tinta-2 hover:bg-erro-suave hover:text-erro md:min-h-9 md:min-w-9"
                        onClick={() => {
                          setRascunho({
                            ...b,
                            termos: b.termos.filter((t) => t !== termo),
                            regras: (b.regras || []).filter((r) => r.termo !== termo),
                          });
                          if (aberto) setExpandido(null);
                          setAvisoTermo(`${termo} removido.`);
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {aberto && (
                    <div className="mt-3 space-y-3 border-t border-linha pt-3">
                      {/* Preco-alvo opcional (teto inclusivo em reais -> centavos) */}
                      <div
                        className={`rounded-[10px] border p-2.5 ${
                          errosTermo.some((err) => err.campo === "preco_alvo_centavos")
                            ? "border-erro bg-erro-suave/40"
                            : resolvido.preco_alvo_centavos
                              ? "border-ok bg-ok-suave/40"
                              : "border-linha-forte bg-fundo"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor={`${formulario}-alvo-${termo}`} className="text-xs font-bold text-tinta">
                            Preço-alvo (opcional · teto inclusivo)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-tinta-2">Até R$</span>
                            <input
                              id={`${formulario}-alvo-${termo}`}
                              type="number"
                              min={0}
                              max={1_000_000}
                              step="0.01"
                              inputMode="decimal"
                              placeholder="sem alvo"
                              value={alvoReais ?? ""}
                              onChange={(ev) => {
                                const txt = ev.target.value;
                                if (txt === "") {
                                  atualizarRegra(termo, { preco_alvo_centavos: null });
                                  return;
                                }
                                const num = Number(txt);
                                atualizarRegra(termo, {
                                  preco_alvo_centavos: Number.isFinite(num) ? Math.round(num * 100) : reaisParaCentavos(num),
                                });
                              }}
                              className="campo !h-10 !w-28 bg-superficie px-2 text-right text-sm font-semibold md:!h-9"
                            />
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] text-tinta-2">
                          Itens com preço ≤ alvo sobem para prioridade máxima; preço desconhecido nunca entra com teto ativo.
                        </p>
                      </div>

                      {/* Desconto e faixa de preco com indicacao visual de heranca */}
                      <div className="grid grid-cols-3 gap-2">
                        <label className="min-w-0 text-[11px] font-semibold text-tinta-2">
                          Desc. mín. (%)
                          <input
                            type="number"
                            min={0}
                            max={99}
                            inputMode="numeric"
                            placeholder={`${padraoAtual.desconto_min}% · grupo`}
                            value={regra?.desconto_min ?? ""}
                            onChange={(ev) =>
                              atualizarRegra(termo, {
                                desconto_min: ev.target.value === "" ? null : Number(ev.target.value),
                              })
                            }
                            className={`campo mt-1 !h-10 w-full px-2 text-sm md:!h-9 ${
                              resolvido.campos_herdados.desconto_min
                                ? "!border-dashed !bg-fundo"
                                : "!bg-superficie"
                            }`}
                          />
                        </label>
                        <label className="min-w-0 text-[11px] font-semibold text-tinta-2">
                          Preço mín. (R$)
                          <input
                            type="number"
                            min={0}
                            max={1_000_000}
                            step="any"
                            inputMode="decimal"
                            placeholder={`${padraoAtual.preco_min || 0} · grupo`}
                            value={regra?.preco_min ?? ""}
                            onChange={(ev) =>
                              atualizarRegra(termo, {
                                preco_min: ev.target.value === "" ? null : Number(ev.target.value),
                              })
                            }
                            className={`campo mt-1 !h-10 w-full px-2 text-sm md:!h-9 ${
                              errosTermo.some((err) => err.campo === "preco_min")
                                ? "!border-erro"
                                : resolvido.campos_herdados.preco_min
                                  ? "!border-dashed !bg-fundo"
                                  : "!bg-superficie"
                            }`}
                          />
                        </label>
                        <label className="min-w-0 text-[11px] font-semibold text-tinta-2">
                          Preço máx. (R$)
                          <input
                            type="number"
                            min={0}
                            max={1_000_000}
                            step="any"
                            inputMode="decimal"
                            placeholder={padraoAtual.preco_max ? `${padraoAtual.preco_max} · grupo` : "sem teto · grupo"}
                            value={regra?.preco_max ?? ""}
                            onChange={(ev) =>
                              atualizarRegra(termo, {
                                preco_max: ev.target.value === "" ? null : Number(ev.target.value),
                              })
                            }
                            className={`campo mt-1 !h-10 w-full px-2 text-sm md:!h-9 ${
                              errosTermo.some((err) => err.campo === "preco_min" || err.campo === "preco_max")
                                ? "!border-erro"
                                : resolvido.campos_herdados.preco_max
                                  ? "!border-dashed !bg-fundo"
                                  : "!bg-superficie"
                            }`}
                          />
                        </label>
                      </div>

                      {/* Vendas e nota por termo */}
                      <div className="grid grid-cols-2 gap-2">
                        <label className="min-w-0 text-[11px] font-semibold text-tinta-2">
                          Vendas mín.
                          <input
                            type="number"
                            min={0}
                            max={10_000_000}
                            inputMode="numeric"
                            placeholder={`${padraoAtual.vendas_min} · grupo`}
                            value={regra?.vendas_min ?? ""}
                            onChange={(ev) =>
                              atualizarRegra(termo, {
                                vendas_min: ev.target.value === "" ? null : Number(ev.target.value),
                              })
                            }
                            className={`campo mt-1 !h-10 w-full px-2 text-sm md:!h-9 ${
                              resolvido.campos_herdados.vendas_min ? "!border-dashed !bg-fundo" : "!bg-superficie"
                            }`}
                          />
                        </label>
                        <label className="min-w-0 text-[11px] font-semibold text-tinta-2">
                          Nota mín. (0–5)
                          <input
                            type="number"
                            min={0}
                            max={5}
                            step="0.1"
                            inputMode="decimal"
                            placeholder={`${numeroLocal.format(padraoAtual.avaliacao_min)} · grupo`}
                            value={regra?.avaliacao_min ?? ""}
                            onChange={(ev) =>
                              atualizarRegra(termo, {
                                avaliacao_min: ev.target.value === "" ? null : Number(ev.target.value),
                              })
                            }
                            className={`campo mt-1 !h-10 w-full px-2 text-sm md:!h-9 ${
                              resolvido.campos_herdados.avaliacao_min ? "!border-dashed !bg-fundo" : "!bg-superficie"
                            }`}
                          />
                        </label>
                      </div>

                      {/* Lojas por termo (herda ou sobrescreve) */}
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-tinta-2">
                            Lojas deste termo ({resolvido.campos_herdados.lojas ? "herdadas do grupo" : "personalizadas"})
                          </span>
                          {!resolvido.campos_herdados.lojas && (
                            <button
                              type="button"
                              onClick={() => atualizarRegra(termo, { lojas: null })}
                              className="text-[11px] font-semibold text-fogo hover:underline"
                            >
                              Herdar lojas do grupo
                            </button>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {lojasSelecionaveis.map((loja) => {
                            const marcada = resolvido.lojas.includes(loja);
                            return (
                              <button
                                key={loja}
                                type="button"
                                aria-pressed={marcada}
                                onClick={() => {
                                  const proximas = marcada
                                    ? resolvido.lojas.filter((l) => l !== loja)
                                    : [...resolvido.lojas, loja];
                                  atualizarRegra(termo, { lojas: proximas });
                                }}
                                className={`min-h-8 rounded-full border px-2.5 text-xs font-semibold ${
                                  marcada
                                    ? "border-tinta bg-tinta text-superficie"
                                    : "border-dashed border-linha-forte bg-fundo text-tinta-2"
                                }`}
                              >
                                {NOMES_LOJAS[loja]}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {errosTermo.map((err, idx) => (
                        <p key={idx} role="alert" className="rounded-lg bg-erro-suave px-2.5 py-1.5 text-xs font-semibold text-erro">
                          {err.mensagem}
                        </p>
                      ))}
                      {avisosTermo.map((av, idx) => (
                        <p key={idx} className="rounded-lg bg-alerta-suave px-2.5 py-1.5 text-xs font-semibold text-alerta">
                          {av.mensagem}
                        </p>
                      ))}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-tinta-3">
                          Campos tracejados herdam automaticamente do grupo.
                        </span>
                        {resolvido.personalizado && (
                          <button
                            type="button"
                            onClick={() => atualizarRegra(termo, limparSobrescritasTermo({ termo }))}
                            className="inline-flex min-h-8 items-center gap-1 text-xs font-bold text-fogo hover:underline"
                          >
                            <RotateCcw size={12} aria-hidden="true" />
                            Voltar ao padrão do grupo
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {!aberto && errosTermo.length > 0 && (
                    <p role="alert" className="mt-1.5 rounded-lg bg-erro-suave px-2 py-1 text-xs font-semibold text-erro">
                      {errosTermo[0].mensagem}
                    </p>
                  )}

                  {errosLoja
                    .filter((loja) => resolvido.lojas.includes(loja))
                    .map((loja) => (
                      <p key={loja} className="mt-1.5 rounded-lg bg-erro-suave px-2 py-1.5 text-xs text-erro">
                        <strong>{NOMES_LOJAS[loja]}</strong> · {e?.erros_lojas[loja]}
                        {mostrarProxima && (
                          <>
                            {" "}
                            Próxima tentativa a partir de <strong>{proximaEm(mostrarProxima)}.</strong>
                          </>
                        )}
                      </p>
                    ))}
                  {e?.erro && !errosLoja.length && (
                    <p className="mt-1.5 rounded-lg bg-erro-suave px-2 py-1.5 text-xs text-erro">{e.erro}</p>
                  )}
                  {mostrarProxima && !errosLoja.some((loja) => resolvido.lojas.includes(loja)) && (
                    <p className="mt-1 text-xs text-tinta-2">Próxima a partir de {proximaEm(mostrarProxima)}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Padrao do grupo: Lojas ativas + Lojas indisponiveis independentes */}
        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-tinta-2">Padrão do grupo · Lojas</p>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">Lojas de busca</legend>
            {lojasSelecionaveis.map((loja) => {
              const marcada = b.lojas.includes(loja);
              return (
                <label
                  key={loja}
                  className={`flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[10px] border p-2 text-sm font-bold md:min-h-10 ${
                    marcada ? "border-tinta" : "border-linha-forte"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={marcada}
                    className="size-4 accent-[var(--wa-verde)]"
                    onChange={() =>
                      setRascunho({
                        ...b,
                        lojas: LOJAS_BUSCA.filter((l) => (l === loja ? !marcada : b.lojas.includes(l))),
                      })
                    }
                  />
                  {NOMES_LOJAS[loja]}
                  <span className={`ml-auto text-[11px] ${credenciais[loja] ? "text-ok" : "text-alerta"}`}>
                    {credenciais[loja] ? "Chave ok" : "Sem chave"}
                  </span>
                </label>
              );
            })}
          </fieldset>

          {lojasIndisponiveis.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {lojasIndisponiveis.map((loja) => {
                const info = lojasDisp?.[loja];
                return (
                  <div
                    key={loja}
                    className="rounded-[10px] border border-dashed border-linha-forte bg-fundo p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-tinta">{NOMES_LOJAS[loja]}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-rebaixo px-2 py-0.5 text-[11px] font-bold text-tinta-2">
                        <Lock size={11} aria-hidden="true" />
                        Indisponível
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-snug text-tinta-2">
                      {info?.requisito || "Integração oficial não configurada."}
                    </p>
                    <Link href="/marcas" className="mt-1.5 inline-block text-[11px] font-semibold text-fogo underline">
                      Configurar em Afiliados
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2">
            {campoGrupo("desconto_min", "Desconto mín. (%)", 99)}
            {campoGrupo("preco_min", "Preço mín. (R$)", 1_000_000, 0, "any")}
            {campoGrupo("preco_max", "Preço máx. (R$)", 1_000_000, 0, "any")}
          </div>
          {errosDoGrupo.map((err, idx) => (
            <p key={idx} role="alert" className="rounded-lg bg-erro-suave px-2.5 py-1.5 text-xs font-semibold text-erro">
              {err.mensagem}
            </p>
          ))}
        </div>

        <details className="group rounded-[14px] border border-linha-forte bg-fundo">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
            <span>
              <strong className="block text-sm">Avançado</strong>
              <span className="block text-xs text-tinta-2 group-open:hidden">
                Vendas ≥ {b.vendas_min} · Nota ≥ {numeroLocal.format(b.avaliacao_min ?? 0)} · A cada{" "}
                {b.intervalo_horas ?? "–"}h · {b.paginas ?? "–"} pág. × {b.por_pagina ?? "–"}
              </span>
            </span>
            <ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-2 border-t border-linha-forte p-3">
            <div className="grid grid-cols-2 gap-2">
              {campoGrupo("vendas_min", "Vendas mínimas", 10_000_000)}
              {campoGrupo("avaliacao_min", "Nota mínima (0–5)", 5, 0, "any")}
            </div>
            <p className="text-xs text-tinta-2">Vendas e nota só filtram quando a loja informa esses dados.</p>
            <div className="grid grid-cols-3 gap-2">
              {campoGrupo("intervalo_horas", "Intervalo (1–48 h)", LIMITES_BUSCA.intervaloMaxHoras, LIMITES_BUSCA.intervaloMinHoras, "any")}
              {campoGrupo("paginas", "Páginas (1–3)", LIMITES_BUSCA.paginas, 1)}
              {campoGrupo("por_pagina", "Por pág. (1–50)", LIMITES_BUSCA.porPagina, 1)}
            </div>
            <p className="text-xs text-tinta-2">
              Cada termo aguarda o intervalo escolhido mais até 1 h de margem, com até 3 páginas de 50 produtos (Amazon: até 10/página).
            </p>
          </div>
        </details>

        <p role={mensagem?.erro ? "alert" : "status"} className={mensagem ? `text-sm ${mensagem.erro ? "text-erro" : "text-ok"}` : "sr-only"}>
          {mensagem?.texto}
        </p>
      </fieldset>
    </form>
  );
}
