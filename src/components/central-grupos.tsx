"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Link2, Megaphone, Plus, ShieldCheck } from "lucide-react";
import { Avatar, TextoWhatsapp } from "@/components/conversas/pecas";
import { Convites } from "@/components/convites";
import { Balcao, useAssunto } from "@/components/galpao/balcao";
import { Opcoes } from "@/components/ui/opcoes";
import { Aviso } from "@/components/ui/aviso";
import { Chave } from "@/components/ui/chave";
import { BuscaTermosGrupo, type EstadoFormularioBusca } from "@/components/busca-termos-grupo";
import { EditarOfertaModal, type OfertaEditavel } from "@/components/editar-oferta-modal";
import { TravasEnvio } from "@/components/funil/travas";
import { ehCanalDoZap } from "@/lib/canais";
import { motivoPedeNovoLink } from "@/lib/motivos-link";

// Os grupos na lista e um aberto do lado: as ofertas dele como mensagens (as que ja foram e as proximas a sair),
// o que ele aceita, busca por termos e o que nao combinou.

export type ModoGrupo = "manual" | "auto";

export interface CategoriaPersonalizada {
  id: string;
  nome: string;
  palavras: string[];
}

export interface DominioCurto {
  host: string;
  ativo: boolean;
}

export interface GrupoCadastrado {
  jid: string;
  nome: string;
  instancia: string;
  nichos: string[];
  palavras_incluir?: string[];
  palavras_excluir?: string[];
  categorias_ids?: string[];
  dominio_links?: string;
  modo: ModoGrupo;
  desconto_min: number;
  por_ciclo: number;
  intervalo_envio_min: number;
  lojas: string[];
  preco_min: number;
  preco_max: number;
  ativo: boolean;
  postadas_hoje: number;
  na_fila: number;
  /** Foto do grupo no WhatsApp. */
  foto?: string;
}

export interface GrupoWhatsapp {
  jid: string;
  nome: string;
  participantes: number;
  souAdmin?: boolean;
  instancia?: string;
  instancia_nome?: string;
}

export interface NumeroWhatsapp {
  id: string;
  nome: string;
  numero: string | null;
}

function rotuloNumero(n?: NumeroWhatsapp | null) {
  if (!n) return "WhatsApp";
  return n.numero ? `${n.nome} (final ${n.numero.slice(-4)})` : n.nome;
}

interface ItemEsteira {
  oferta_id: string;
  motivo: string;
  atualizado_em: string;
  titulo: string;
  loja: string;
  preco: number;
  desconto_pct: number | null;
  imagem_url: string;
  url_afiliado: string;
  mensagem: string;
}

interface Esteira {
  fila: ItemEsteira[];
  enviadas: ItemEsteira[];
  descartadas: ItemEsteira[];
  total: { fila: number; enviadas: number; descartadas: number };
}

const LOJAS = [
  { id: "amazon", nome: "Amazon" },
  { id: "mercadolivre", nome: "Mercado Livre" },
  { id: "shopee", nome: "Shopee" },
  { id: "aliexpress", nome: "AliExpress" },
];

function horaCurta(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hoje = new Date();
  const mesmoDia = d.toDateString() === hoje.toDateString();
  return mesmoDia
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function moeda(v: number) {
  return v > 0 ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "";
}

async function api(metodo: "POST" | "PATCH" | "DELETE", corpo?: Record<string, unknown>, query = "") {
  const res = await fetch(`/api/grupos${query}`, {
    method: metodo,
    headers: { "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  return res.json().catch(() => ({}));
}

export function ConversaDoGrupo(props: {
  grupo: GrupoCadastrado;
  nome: string;
  nichos: Array<{ id: string; nome: string }>;
  categorias?: CategoriaPersonalizada[];
  dominios?: DominioCurto[];
  numerosDoGrupo: NumeroWhatsapp[];
  conectado: boolean;
  modoTeste: boolean;
  aoTirar?: () => Promise<void>;
  aoMudar: () => Promise<void>;
  aoAvisar: (texto: string, tipo?: "ok" | "alerta") => void;
}) {
  const { grupo: g, nome, aoMudar, aoAvisar } = props;
  const [esteira, setEsteira] = useState<Esteira | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [parte, setParte] = useState<"ofertas" | "aceita" | "busca" | "fora">("ofertas");
  const [editando, setEditando] = useState<OfertaEditavel | null>(null);
  const [estadoBusca, setEstadoBusca] = useState<EstadoFormularioBusca>({
    pendencias: 0,
    salvando: false,
    pronto: false,
    errosValidacao: 0,
  });
  const formBuscaId = `busca-termos-${g.jid.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const fimRef = useRef<HTMLDivElement>(null);
  const primeiraCarga = useRef(true);

  async function abrirEdicao(item: ItemEsteira) {
    try {
      const r = await fetch(`/api/ofertas/${encodeURIComponent(item.oferta_id)}`);
      const d = (await r.json().catch(() => ({}))) as { oferta?: OfertaEditavel };
      if (r.ok && d.oferta) {
        setEditando(d.oferta);
        return;
      }
    } catch {
      /* fallback abaixo */
    }
    setEditando({
      id: item.oferta_id,
      titulo: item.titulo,
      loja: item.loja,
      preco: item.preco,
      preco_antigo: null,
      desconto_pct: item.desconto_pct,
      cupom: "",
      url_afiliado: item.url_afiliado,
      imagem_url: item.imagem_url,
    });
  }

  const carregar = useCallback(async () => {
    const res = await fetch(`/api/grupos?esteira=${encodeURIComponent(g.jid)}`);
    if (res.ok) setEsteira((await res.json()) as Esteira);
  }, [g.jid]);

  useEffect(() => {
    carregar();
    const id = window.setInterval(() => document.visibilityState === "visible" && carregar().catch(() => {}), 8_000);
    return () => window.clearInterval(id);
  }, [carregar]);

  // Como no WhatsApp: abre no fim da conversa
  useEffect(() => {
    if (esteira && primeiraCarga.current) {
      primeiraCarga.current = false;
      const rola = fimRef.current?.parentElement;
      if (rola) rola.scrollTop = rola.scrollHeight;
    }
  }, [esteira]);

  const enviadas = useMemo(() => [...(esteira?.enviadas || [])].reverse(), [esteira]);
  const proximas = esteira?.fila || [];

  async function trocarAutomatico() {
    const ligar = g.modo !== "auto";
    if (ligar && !props.conectado && !props.modoTeste) {
      aoAvisar("Conecte o WhatsApp primeiro. Depois é só ligar.", "alerta");
      return;
    }
    await api("PATCH", { jid: g.jid, modo: ligar ? "auto" : "manual" });
    aoAvisar(
      ligar
        ? `Automático ligado: ${g.por_ciclo === 1 ? "1 oferta" : `${g.por_ciclo} ofertas`} a cada ${g.intervalo_envio_min} min.`
        : "Automático desligado: só sai o que você mandar."
    );
    await aoMudar();
  }

  async function enviar(ids: string[]) {
    if (!ids.length) return;
    setEnviando(true);
    let ok = 0;
    let ultimoErro = "";
    for (const id of ids) {
      const r = (await api("POST", { acao: "enviar", jid: g.jid, oferta_id: id })) as { enviadas?: number; detalhe?: string };
      if (r.enviadas) ok++;
      else {
        ultimoErro = r.detalhe || "Não deu para enviar.";
        break;
      }
    }
    setEnviando(false);
    setMarcadas([]);
    if (ok) aoAvisar(`${ok === 1 ? "Oferta enviada" : `${ok} ofertas enviadas`} para ${nome}.`);
    if (ultimoErro) aoAvisar(ultimoErro, "alerta");
    await Promise.all([carregar(), aoMudar()]);
    fimRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }

  async function pular(ids: string[]) {
    setEsteira((e) => (e ? { ...e, fila: e.fila.filter((i) => !ids.includes(i.oferta_id)) } : e));
    setMarcadas([]);
    for (const id of ids) await api("POST", { acao: "descartar", jid: g.jid, oferta_id: id });
    await Promise.all([carregar(), aoMudar()]);
  }

  async function devolver(id: string) {
    await api("POST", { acao: "voltar", jid: g.jid, oferta_id: id });
    await Promise.all([carregar(), aoMudar()]);
  }

  function marcar(id: string) {
    setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  }

  return (
    <>
      <div className="grupo-barra">
        <div role="radiogroup" aria-label="Partes do grupo" className="troca">
          {(
            [
              ["ofertas", "Ofertas"],
              ["aceita", "O que aceita"],
              ["busca", "Busca por termos"],
              ["fora", `Não combinaram (${esteira?.total.descartadas ?? 0})`],
            ] as const
          ).map(([id, rotulo]) => (
            <button key={id} type="button" role="radio" aria-checked={parte === id} onClick={() => { primeiraCarga.current = true; setParte(id); }}>
              {rotulo}
            </button>
          ))}
        </div>
        <label>
          Envio automático
          <Chave ligada={g.modo === "auto"} rotulo="Envio automático" onClick={trocarAutomatico} />
        </label>
      </div>

      {parte === "aceita" ? (
        <div className="balcao-corpo">
          <Configurar
            grupo={g}
            nichos={props.nichos}
            categorias={props.categorias || []}
            dominios={props.dominios || []}
            numerosDoGrupo={props.numerosDoGrupo}
            aoTirar={props.aoTirar}
            aoSalvar={async (campos) => {
              const r = (await api("PATCH", { jid: g.jid, ...campos })) as { ok?: boolean; erro?: string };
              if (r.ok === false) {
                aoAvisar(r.erro || "Não foi possível salvar.", "alerta");
                return;
              }
              aoAvisar("Salvo.");
              await Promise.all([carregar(), aoMudar()]);
            }}
          />
        </div>
      ) : parte === "busca" ? (
        <div className="balcao-corpo space-y-4">
          <BuscaTermosGrupo
            jid={g.jid}
            grupoAtivo={g.ativo}
            formulario={formBuscaId}
            aoMudarEstado={setEstadoBusca}
            aoBuscar={() => void Promise.all([carregar(), aoMudar()])}
          />
          {estadoBusca.pronto && (
            <div className="botoes">
              <button
                type="submit"
                form={formBuscaId}
                disabled={estadoBusca.salvando || estadoBusca.errosValidacao > 0}
                className="fn-bot is-forte"
              >
                {estadoBusca.salvando
                  ? "Salvando..."
                  : estadoBusca.pendencias > 0
                    ? "Salvar busca por termos"
                    : "Busca salva"}
              </button>
            </div>
          )}
        </div>
      ) : parte === "fora" ? (
        <div className="balcao-corpo">
          {(esteira?.descartadas || []).some((i) => /lista|perfil/i.test(i.motivo || "")) && (
            <div className="risco mb-4">
              <p>
                Listas sociais do Mercado Livre só entram na fila se forem do perfil salvo na sua tag. Para liberar ou trocar o link, edite a oferta ou confira sua tag em{" "}
                <Link href="/marcas" className="underline font-semibold">Afiliado</Link>.
              </p>
            </div>
          )}
          {(esteira?.descartadas || []).length === 0 && <p className="balcao-vazio">Nenhuma por enquanto.</p>}
          <ul className="space-y-3">
            {(esteira?.descartadas || []).map((i) => {
              const pedeLink = motivoPedeNovoLink(i.motivo);
              return (
                <li
                  key={i.oferta_id}
                  className={`flex flex-col gap-3 rounded-[14px] border p-3.5 sm:flex-row sm:items-start ${
                    pedeLink
                      ? "border-fogo/35 border-l-4 border-l-fogo bg-fogo-suave/25"
                      : "border-linha bg-superficie"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="foto h-14 w-14 shrink-0">{i.imagem_url && <img src={i.imagem_url} alt="" loading="lazy" />}</span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            pedeLink
                              ? "bg-fogo-suave text-fogo"
                              : "bg-rebaixo text-tinta-2"
                          }`}
                        >
                          {pedeLink ? "Precisa trocar o link" : "Filtro do grupo"}
                        </span>
                        {i.preco > 0 && <span className="num text-[13.5px] font-bold text-tinta">{moeda(i.preco)}</span>}
                      </div>
                      <b className="block text-[15px] leading-snug text-tinta">{i.titulo}</b>
                      <p className="whitespace-normal break-words text-[14px] leading-relaxed text-tinta-2">
                        {i.motivo || "Não combinou com as regras do grupo."}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:self-center">
                    {pedeLink ? (
                      <button type="button" onClick={() => abrirEdicao(i)} className="fn-bot is-forte">
                        Trocar link
                      </button>
                    ) : (
                      <>
                        <button type="button" onClick={() => devolver(i.oferta_id)} className="fn-bot">
                          Pôr na fila
                        </button>
                        <button type="button" onClick={() => abrirEdicao(i)} className="fn-bot">
                          Editar oferta
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {editando && (
            <EditarOfertaModal
              oferta={editando}
              onClose={() => setEditando(null)}
              onSalvo={async () => {
                setEditando(null);
                aoAvisar("Oferta atualizada.");
                await Promise.all([carregar(), aoMudar()]);
              }}
            />
          )}
        </div>
      ) : (
        <>
      {/* A conversa */}
      <div className="rolagem-wa min-h-0 flex-1 overflow-y-auto bg-[var(--wa-fundo)] px-3 py-4 sm:px-6">
        {props.modoTeste && (
          <p className="mx-auto mb-3 w-fit rounded-[8px] bg-[var(--wa-aviso)] px-3 py-1.5 text-center text-[13px] font-semibold text-[var(--wa-aviso-texto)]">
            Modo teste: nada sai de verdade
          </p>
        )}

        {esteira === null ? (
          <p className="py-10 text-center text-[15px] text-tinta-3">Carregando...</p>
        ) : (
          <>
            {esteira.total.enviadas > enviadas.length && (
              <p className="mx-auto mb-3 w-fit rounded-[8px] bg-[var(--wa-selo)] px-3 py-1 text-[13px] text-[var(--wa-selo-texto)]">
                Mostrando as últimas {enviadas.length} de {esteira.total.enviadas} enviadas
              </p>
            )}
            {enviadas.length === 0 && (
              <p className="mx-auto mb-4 w-fit max-w-sm rounded-[8px] bg-[var(--wa-selo)] px-3 py-2 text-center text-[15px] text-[var(--wa-selo-texto)]">
                Nada saiu aqui ainda.
              </p>
            )}

            {/* Mensagens ja enviadas */}
            <div className="space-y-2">
              {enviadas.map((i) => (
                <div key={i.oferta_id} className="flex justify-end">
                  <div className="max-w-[min(420px,88%)] rounded-[10px] rounded-tr-none bg-[var(--wa-enviada)] p-1.5 text-[14.5px] leading-snug text-[var(--wa-enviada-texto)] shadow-sm">
                    {i.imagem_url && (
                      <img src={i.imagem_url} alt="" loading="lazy" className="mb-1.5 h-36 w-full rounded-[7px] bg-white object-contain" />
                    )}
                    <div className="whitespace-pre-wrap break-words px-1.5">
                      <TextoWhatsapp texto={i.mensagem || i.titulo} />
                    </div>
                    <p className="mt-0.5 flex items-center justify-end gap-1 px-1.5 text-[13px] text-[var(--wa-enviada-meta)]">
                      {horaCurta(i.atualizado_em)}
                      <Check className="h-3.5 w-3.5 text-[var(--wa-check)]" />
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Proximas a sair */}
            <div className="mt-6">
              <p className="mx-auto mb-3 w-fit rounded-[8px] bg-[var(--wa-selo)] px-3 py-1 text-[13px] font-bold text-[var(--wa-selo-texto)]">
                {proximas.length
                  ? `Próximas a sair (${esteira.total.fila})${g.modo === "auto" ? `, ${g.por_ciclo} a cada ${g.intervalo_envio_min} min` : ""}`
                  : "Nenhuma oferta esperando agora"}
              </p>
              {proximas.length === 0 && (
                <p className="mx-auto w-fit max-w-sm text-center text-[15px] text-[var(--wa-selo-texto)]">
                  Quando chegar oferta que combina, ela aparece aqui.
                </p>
              )}
              <div className="space-y-2">
                {proximas.map((i) => {
                  const marcada = marcadas.includes(i.oferta_id);
                  return (
                    <div key={i.oferta_id} className="flex items-start justify-end gap-2">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={marcada}
                        aria-label={`Marcar ${i.titulo}`}
                        title={marcada ? "Desmarcar" : "Marcar para enviar junto"}
                        onClick={() => marcar(i.oferta_id)}
                        className={`mt-3 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition ${
                          marcada
                            ? "border-[var(--wa-verde)] bg-[var(--wa-verde)] text-[var(--wa-verde-texto)]"
                            : "border-[var(--wa-proxima-borda)] bg-[var(--wa-proxima)] hover:border-[var(--wa-verde)]"
                        }`}
                      >
                        {marcada && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </button>
                      <div
                        className={`max-w-[min(420px,85%)] rounded-[10px] border-2 border-dashed p-1.5 text-[14.5px] leading-snug text-[var(--wa-enviada-texto)] ${
                          marcada
                            ? "border-[var(--wa-verde)] bg-[var(--wa-proxima)]"
                            : "border-[var(--wa-proxima-borda)] bg-[var(--wa-proxima)]"
                        }`}
                      >
                        {i.imagem_url && (
                          <img src={i.imagem_url} alt="" loading="lazy" className="mb-1.5 h-36 w-full rounded-[7px] bg-white object-contain" />
                        )}
                        <div className="line-clamp-6 whitespace-pre-wrap break-words px-1.5">
                          <TextoWhatsapp texto={i.mensagem || i.titulo} />
                        </div>
                        <div className="mt-2 flex gap-2 px-1.5 pb-0.5">
                          <button
                            type="button"
                            disabled={enviando}
                            onClick={() => enviar([i.oferta_id])}
                            className="h-9 flex-1 rounded-full bg-[var(--wa-verde)] text-[15px] font-bold text-[var(--wa-verde-texto)] hover:brightness-95 disabled:opacity-50"
                          >
                            Enviar agora
                          </button>
                          <button
                            type="button"
                            disabled={enviando}
                            onClick={() => pular([i.oferta_id])}
                            className="h-9 rounded-full border border-[var(--wa-proxima-borda)] px-4 text-[15px] font-semibold text-[var(--wa-selo-texto)] hover:bg-black/5"
                          >
                            Não enviar
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div ref={fimRef} />
          </>
        )}
      </div>

      {/* Rodape, como a barra de digitar do WhatsApp */}
      <footer className="flex flex-wrap items-center justify-center gap-3 border-t border-linha px-3 py-3 empty:hidden">
        {marcadas.length > 0 ? (
          <>
            <span className="text-[15px] font-semibold text-tinta">
              {marcadas.length} marcada{marcadas.length > 1 ? "s" : ""}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMarcadas([])}
                className="h-10 rounded-full px-4 text-[15px] font-semibold text-tinta-2 hover:bg-rebaixo"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviando}
                onClick={() => pular(marcadas)}
                className="h-10 rounded-full border border-linha-forte px-4 text-[15px] font-semibold text-tinta hover:bg-rebaixo disabled:opacity-50"
              >
                Não enviar
              </button>
              <button
                type="button"
                disabled={enviando}
                onClick={() => enviar(marcadas)}
                className="h-10 rounded-full bg-[var(--wa-verde)] px-5 text-[15px] font-bold text-[var(--wa-verde-texto)] hover:brightness-95 disabled:opacity-50"
              >
                {enviando ? "Enviando..." : `Enviar ${marcadas.length}`}
              </button>
            </div>
          </>
        ) : (
          <>
            {proximas.length > 0 && (
              <button
                type="button"
                disabled={enviando}
                onClick={() => enviar(proximas.slice(0, g.por_ciclo).map((i) => i.oferta_id))}
                className="h-10 rounded-full bg-[var(--wa-verde)] px-5 text-[15px] font-bold text-[var(--wa-verde-texto)] hover:brightness-95 disabled:opacity-50"
              >
                {enviando ? "Enviando..." : g.por_ciclo === 1 ? "Enviar a próxima agora" : `Enviar as próximas ${g.por_ciclo} agora`}
              </button>
            )}
          </>
        )}
      </footer>

        </>
      )}
    </>
  );
}

// =====================================================================

function Configurar(props: {
  grupo: GrupoCadastrado;
  nichos: Array<{ id: string; nome: string }>;
  categorias: CategoriaPersonalizada[];
  dominios: DominioCurto[];
  numerosDoGrupo: NumeroWhatsapp[];
  aoTirar?: () => Promise<void>;
  aoSalvar: (campos: Record<string, unknown>) => Promise<void>;
}) {
  const { nichos, categorias, dominios } = props;
  const [f, setF] = useState(props.grupo);
  const [palavrasIncluir, setPalavrasIncluir] = useState((props.grupo.palavras_incluir || []).join(", "));
  const [palavrasExcluir, setPalavrasExcluir] = useState((props.grupo.palavras_excluir || []).join(", "));
  const [categoriasIds, setCategoriasIds] = useState<string[]>(props.grupo.categorias_ids || []);
  const [dominioLinks, setDominioLinks] = useState(props.grupo.dominio_links || "");
  const [abrindoCat, setAbrindoCat] = useState(false);
  const [novaCatNome, setNovaCatNome] = useState("");
  const [novaCatPalavras, setNovaCatPalavras] = useState("");
  const [tirando, setTirando] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const lojasMarcadas = f.lojas.length ? f.lojas : LOJAS.map((l) => l.id);
  const trocarLoja = (id: string) => {
    const novas = lojasMarcadas.includes(id) ? lojasMarcadas.filter((x) => x !== id) : [...lojasMarcadas, id];
    if (novas.length) setF({ ...f, lojas: novas.length === LOJAS.length ? [] : novas });
  };
  const dominiosAtivos = dominios.filter((d) => d.ativo || d.host === dominioLinks);
  const numero = (campo: "desconto_min" | "preco_min" | "preco_max" | "por_ciclo" | "intervalo_envio_min", rotulo: string, vazio = "") => (
    <li>
      <span>{rotulo}</span>
      <input type="number" min={0} inputMode="numeric" aria-label={rotulo} value={f[campo] || ""} placeholder={vazio} onChange={(e) => setF({ ...f, [campo]: Math.max(0, Number(e.target.value) || 0) })} className="num campo" />
    </li>
  );

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        const payload: Record<string, unknown> = {
          nichos: f.nichos,
          categorias_ids: categoriasIds,
          palavras_incluir: palavrasIncluir,
          palavras_excluir: palavrasExcluir,
          dominio_links: dominioLinks,
          desconto_min: f.desconto_min,
          preco_min: f.preco_min,
          preco_max: f.preco_max,
          lojas: f.lojas,
          por_ciclo: Math.max(1, f.por_ciclo),
          intervalo_envio_min: Math.max(1, f.intervalo_envio_min),
          instancia: f.instancia,
        };
        if (abrindoCat && novaCatNome.trim() && novaCatPalavras.trim()) {
          payload.nova_categoria = { nome: novaCatNome.trim(), palavras: novaCatPalavras.trim() };
        }
        await props.aoSalvar(payload);
        if (payload.nova_categoria) {
          setNovaCatNome("");
          setNovaCatPalavras("");
          setAbrindoCat(false);
        }
        setSalvando(false);
      }}
    >
      <h3>Tipo de oferta</h3>
      <Opcoes
        rotulo="Tipo de oferta"
        opcoes={[{ id: "", nome: "Todos" }, ...nichos]}
        ligada={(id) => (id ? f.nichos.includes(id) : f.nichos.length === 0)}
        trocar={(id) => setF({ ...f, nichos: !id ? [] : f.nichos.includes(id) ? f.nichos.filter((x) => x !== id) : [...f.nichos, id] })}
      />

      <div className="mt-6 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3>Categorias personalizadas</h3>
          <button type="button" onClick={() => setAbrindoCat((v) => !v)} className="fn-bot">
            {abrindoCat ? "Cancelar" : "Criar categoria"}
          </button>
        </div>
        {categorias.length > 0 ? (
          <Opcoes
            rotulo="Categorias personalizadas"
            opcoes={categorias.map((c) => ({ id: c.id, nome: c.nome }))}
            ligada={(id) => categoriasIds.includes(id)}
            trocar={(id) =>
              setCategoriasIds((atuais) =>
                atuais.includes(id) ? atuais.filter((x) => x !== id) : [...atuais, id]
              )
            }
          />
        ) : (
          <p className="dica mt-1">Nenhuma categoria personalizada criada ainda.</p>
        )}
        {abrindoCat && (
          <div className="formu mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
            <label>
              Nome da categoria
              <input
                value={novaCatNome}
                onChange={(e) => setNovaCatNome(e.target.value)}
                placeholder="Ex.: Cafeteiras e cozinha"
                className="campo"
              />
            </label>
            <label>
              Palavras da categoria (separadas por vírgula)
              <input
                value={novaCatPalavras}
                onChange={(e) => setNovaCatPalavras(e.target.value)}
                placeholder="cafeteira, airfryer, liquidificador"
                className="campo"
              />
            </label>
          </div>
        )}
      </div>

      <div className="formu mt-6">
        <h3>Filtro por palavras</h3>
        <label>
          Palavras para incluir
          <input
            value={palavrasIncluir}
            onChange={(e) => setPalavrasIncluir(e.target.value)}
            placeholder="fone, teclado, monitor"
            className="campo"
          />
        </label>
        <label>
          Palavras para excluir
          <input
            value={palavrasExcluir}
            onChange={(e) => setPalavrasExcluir(e.target.value)}
            placeholder="capa, película, usado"
            className="campo"
          />
        </label>
        <p className="dica">Separe por vírgula. Exclusão vence inclusão.</p>
      </div>

      <h3 className="mt-6">Lojas</h3>
      <Opcoes rotulo="Lojas" opcoes={LOJAS} ligada={(id) => lojasMarcadas.includes(id)} trocar={trocarLoja} />

      <div className="formu mt-6 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-left">Domínio dos links curtos</h3>
          <Link href="/configuracoes/dominios" className="text-[13px] font-semibold text-fogo underline">
            Gerenciar domínios
          </Link>
        </div>
        <select
          value={dominioLinks}
          onChange={(e) => setDominioLinks(e.target.value)}
          aria-label="Domínio dos links curtos"
          className="campo w-full min-w-0 max-w-full"
        >
          <option value="">Domínio padrão do servidor</option>
          {dominiosAtivos.map((d) => (
            <option key={d.host} value={d.host}>
              {d.host}
            </option>
          ))}
        </select>
        {dominioLinks && (
          <p className="dica min-w-0 max-w-full">
            Prévia do link curto:{" "}
            <code className="[overflow-wrap:anywhere]">{`https://${dominioLinks}/l/Ab3k8Np`}</code>
          </p>
        )}
        <p className="dica min-w-0 max-w-full">
          Amazon sai sempre com link direto no WhatsApp. Nos posts do Buffer e na vitrine continua com /ir.
        </p>
      </div>

      <div className="linhas mt-7">
        <ul>
          {numero("desconto_min", "Desconto mínimo, em %", "0")}
          {numero("preco_min", "Preço mínimo, em reais", "0")}
          {numero("preco_max", "Preço máximo, em reais", "livre")}
          {numero("por_ciclo", "Ofertas por vez")}
          {numero("intervalo_envio_min", "De quantos em quantos minutos")}
          {props.numerosDoGrupo.length > 1 && (
            <li>
              <span>Sai pelo número</span>
              <select value={f.instancia} onChange={(e) => setF({ ...f, instancia: e.target.value })} aria-label="Sai pelo número" className="campo is-lista">
                {props.numerosDoGrupo.map((n) => (
                  <option key={n.id} value={n.id}>
                    {rotuloNumero(n)}
                  </option>
                ))}
              </select>
            </li>
          )}
        </ul>
      </div>
      <div className="botoes">
        <button type="submit" disabled={salvando} className="fn-bot is-forte">
          {salvando ? "Salvando" : "Salvar"}
        </button>
        {props.aoTirar && (
          <button type="button" className="fn-bot is-perigo" onClick={() => (tirando ? props.aoTirar!() : setTirando(true))}>
            {tirando ? "Tirar mesmo?" : "Tirar daqui"}
          </button>
        )}
      </div>
    </form>
  );
}

// =====================================================================
// A tela

/** Os ultimos grupos vistos: voltar para ca mostra na hora e atualiza em seguida. */
let guardado: {
  grupos: GrupoCadastrado[];
  nichos: Array<{ id: string; nome: string }>;
  categorias: CategoriaPersonalizada[];
  dominios: DominioCurto[];
} = { grupos: [], nichos: [], categorias: [], dominios: [] };

/** Canal nao tem a mesma cara de grupo: megafone no lugar da letra. */
const FiguraCanal = () => (
  <span aria-hidden className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-[#1f7a4d] text-white">
    <Megaphone className="h-5 w-5" />
  </span>
);

export function TelaGrupos() {
  const [escolhido, abrir] = useAssunto();
  const [busca, setBusca] = useState("");
  const [carregou, setCarregou] = useState(guardado.grupos.length > 0);
  const [grupos, setGrupos] = useState<GrupoCadastrado[]>(guardado.grupos);
  const [nichos, setNichos] = useState<Array<{ id: string; nome: string }>>(guardado.nichos);
  const [categorias, setCategorias] = useState<CategoriaPersonalizada[]>(guardado.categorias);
  const [dominios, setDominios] = useState<DominioCurto[]>(guardado.dominios);
  const [gruposWa, setGruposWa] = useState<GrupoWhatsapp[]>([]);
  const [waConectado, setWaConectado] = useState(false);
  const [instancia, setInstancia] = useState("principal");
  const [numeros, setNumeros] = useState<NumeroWhatsapp[]>([]);
  const [modoTeste, setModoTeste] = useState(false);
  const [travas, setTravas] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tipo: "ok" | "alerta" } | null>(null);

  const carregar = useCallback(async () => {
    const [rg, rw, rf, rd] = await Promise.all([
      fetch("/api/grupos?canal=whatsapp"),
      fetch("/api/whatsapp/baileys").catch(() => null),
      fetch("/api/config").catch(() => null),
      fetch("/api/dominios").catch(() => null),
    ]);
    const g = (await rg.json()) as {
      grupos: GrupoCadastrado[];
      nichos: Array<{ id: string; nome: string }>;
      categorias_personalizadas?: CategoriaPersonalizada[];
    };
    let doms: DominioCurto[] = guardado.dominios;
    if (rd && rd.ok) {
      const d = (await rd.json().catch(() => ({}))) as { dominios?: DominioCurto[] };
      doms = d.dominios || [];
    }
    guardado = {
      grupos: g.grupos || [],
      nichos: g.nichos || [],
      categorias: g.categorias_personalizadas || [],
      dominios: doms,
    };
    setGrupos(guardado.grupos);
    setNichos(guardado.nichos);
    setCategorias(guardado.categorias);
    setDominios(guardado.dominios);
    if (rw && rw.ok) {
      const w = (await rw.json()) as {
        estado?: string;
        instancias?: Array<{ id: string; nome: string; estado: string; numero: string | null }>;
        grupos?: GrupoWhatsapp[];
      };
      const conectadas = (w.instancias || []).filter((i) => i.estado === "conectado");
      setWaConectado(w.estado === "conectado" || conectadas.length > 0);
      if (conectadas[0]) setInstancia(conectadas[0].id);
      setNumeros(conectadas.map((i) => ({ id: i.id, nome: i.nome, numero: i.numero })));
      setGruposWa(w.grupos || []);
    }
    if (rf && rf.ok) {
      const f = (await rf.json()) as { config?: { modo_teste?: boolean } };
      setModoTeste(Boolean(f.config?.modo_teste));
    }
    setCarregou(true);
  }, []);

  useEffect(() => {
    carregar();
    const id = window.setInterval(() => document.visibilityState === "visible" && carregar().catch(() => {}), 15_000);
    return () => window.clearInterval(id);
  }, [carregar]);

  const infoWa = useMemo(() => new Map(gruposWa.map((g) => [g.jid, g])), [gruposWa]);
  const nomeDe = (g: GrupoCadastrado) => g.nome || infoWa.get(g.jid)?.nome || "Grupo";
  const varios = numeros.length > 1;
  const numeroDe = (id?: string) => numeros.find((n) => n.id === id) || null;
  const atual = grupos.find((g) => g.jid === escolhido) ?? grupos[0];
  const aberto = escolhido === "novo" || escolhido === "convites" ? escolhido : (atual?.jid ?? "novo");
  const paraAdicionar = gruposWa
    .filter((g) => !grupos.some((x) => x.jid === g.jid) && g.nome.toLowerCase().includes(busca.trim().toLowerCase()))
    // o mesmo grupo em 2 numeros aparece uma vez so
    .filter((g, i, todos) => todos.findIndex((x) => x.jid === g.jid) === i);

  async function adicionar(g: GrupoWhatsapp) {
    await api("POST", { jid: g.jid, nome: g.nome, instancia: g.instancia || instancia });
    setBusca("");
    await carregar();
    abrir(g.jid);
  }

  return (
    <>
      <Aviso texto={aviso?.texto ?? null} ok={aviso?.tipo !== "alerta"} aoFechar={() => setAviso(null)} />
      <Balcao
        nome="Grupos e canais"
        assuntos={grupos.map((g) => ({
          id: g.jid,
          nome: nomeDe(g),
          agora: (
            <>
              {g.modo === "auto" ? <span className="text-ok">Automático</span> : "Manual"}
              {`, ${g.postadas_hoje} hoje`}
              {ehCanalDoZap(g.jid) && ", canal"}
              {varios && numeroDe(g.instancia) ? `, ${rotuloNumero(numeroDe(g.instancia))}` : ""}
            </>
          ),
          figura: ehCanalDoZap(g.jid) ? <FiguraCanal /> : <Avatar nome={nomeDe(g)} foto={g.foto} tamanho={46} />,
          conta: g.na_fila,
        }))}
        aberto={aberto}
        escolhido={escolhido}
        abrir={abrir}
        titulo={aberto === "convites" ? "Um link para vários grupos" : aberto === "novo" ? "Adicionar grupo ou canal" : undefined}
        vazio={carregou && "Nenhum grupo ou canal ainda."}
        solto={aberto !== "novo" && aberto !== "convites"}
        topo={
          <>
            <button type="button" onClick={() => abrir("novo")} className="fn-bot is-forte flex-1 justify-center">
              <Plus className="h-4 w-4" /> Adicionar
            </button>
            <button type="button" onClick={() => abrir("convites")} className="fn-bot flex-1 justify-center">
              <Link2 className="h-4 w-4" /> Link de convite
            </button>
            <button type="button" onClick={() => setTravas(true)} className="fn-bot w-full justify-center">
              <ShieldCheck className="h-4 w-4" /> Horário e limites
            </button>
          </>
        }
      >
        {!carregou ? null : aberto === "convites" ? (
          <Convites gruposWa={gruposWa.filter((g) => !ehCanalDoZap(g.jid))} conectado={waConectado} avisar={(texto, ok = true) => setAviso({ texto, tipo: ok ? "ok" : "alerta" })} />
        ) : aberto === "novo" ? (
          !waConectado ? (
            <div className="balcao-vazio">
              <p>Conecte o WhatsApp para escolher os grupos e canais que vão receber oferta.</p>
              <Link href="/conexoes" className="fn-bot is-forte mt-5">
                Conectar WhatsApp
              </Link>
            </div>
          ) : (
            <div className="linhas">
              <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar grupo ou canal" aria-label="Procurar grupo ou canal" className="campo is-inteiro" />
              <ul className="mt-2">
                {paraAdicionar.map((g) => (
                  <li key={g.jid} className="is-junto">
                    <span className="flex min-w-0 items-center gap-3.5">
                      {ehCanalDoZap(g.jid) ? <FiguraCanal /> : <Avatar nome={g.nome} tamanho={46} />}
                      <span className="min-w-0">
                        <b className="block truncate">{g.nome}</b>
                        <small className="num">{[ehCanalDoZap(g.jid) && "Canal", `${g.participantes} ${ehCanalDoZap(g.jid) ? "seguidores" : "pessoas"}`, g.souAdmin && "você é admin", varios && rotuloNumero(numeroDe(g.instancia))].filter(Boolean).join(", ")}</small>
                      </span>
                    </span>
                    <button type="button" onClick={() => adicionar(g)} className="fn-bot">
                      Adicionar
                    </button>
                  </li>
                ))}
              </ul>
              {paraAdicionar.length === 0 && <p className="balcao-vazio">{busca ? "Nada com esse nome." : "Todos os seus grupos e canais já estão aqui."}</p>}
            </div>
          )
        ) : (
          atual && (
            <ConversaDoGrupo
              key={atual.jid}
              grupo={atual}
              nome={nomeDe(atual)}
              nichos={nichos}
              categorias={categorias}
              dominios={dominios}
              numerosDoGrupo={numeros.filter((n) => gruposWa.some((w) => w.jid === atual.jid && w.instancia === n.id))}
              conectado={waConectado}
              modoTeste={modoTeste}
              aoMudar={carregar}
              aoAvisar={(texto, tipo = "ok") => setAviso({ texto, tipo })}
              aoTirar={async () => {
                await api("DELETE", undefined, `?jid=${encodeURIComponent(atual.jid)}`);
                abrir("");
                await carregar();
              }}
            />
          )
        )}
      </Balcao>
      {travas && (
        <TravasEnvio
          aoFechar={() => setTravas(false)}
          aoSalvar={() => {
            setTravas(false);
            carregar();
          }}
          avisar={(texto, ok = true) => setAviso({ texto, tipo: ok ? "ok" : "alerta" })}
        />
      )}
    </>
  );
}
