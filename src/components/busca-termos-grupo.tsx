"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { BuscaTermos, EstadoTermo, LojaBusca } from "@/lib/busca-termos";

type Busca = BuscaTermos & { estado: EstadoTermo[] };

interface Resposta {
  busca?: Busca;
  credenciais?: Record<LojaBusca, boolean>;
  erro?: string;
}

const LOJAS: Array<{ id: LojaBusca; nome: string }> = [
  { id: "aliexpress", nome: "AliExpress" },
  { id: "shopee", nome: "Shopee" },
];

function quando(iso: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Busca ativa nas lojas pelos termos do grupo. Salva separado do resto da configuracao. */
export function BuscaTermosGrupo({ jid, grupoAtivo }: { jid: string; grupoAtivo: boolean }) {
  const [b, setB] = useState<Busca | null>(null);
  const [termos, setTermos] = useState("");
  const [cred, setCred] = useState<Record<LojaBusca, boolean>>({ aliexpress: false, shopee: false });
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  function aplicar(d: Resposta) {
    if (d.busca) {
      setB(d.busca);
      setTermos(d.busca.termos.join("\n"));
    }
    if (d.credenciais) setCred(d.credenciais);
  }

  useEffect(() => {
    fetch(`/api/grupos/busca?jid=${encodeURIComponent(jid)}`)
      .then((r) => r.json())
      .then(aplicar)
      .catch(() => setMsg({ ok: false, texto: "Não deu para carregar a busca por termos." }));
  }, [jid]);

  if (!b) return <p className="py-4 text-sm text-tinta-3">{msg?.texto || "Carregando busca por termos..."}</p>;

  const numero = (v: string) => (v === "" ? 0 : Math.max(0, Number(v) || 0));
  const estadoDe = new Map(b.estado.map((e) => [e.termo, e]));
  const lojasSemChave = b.lojas.filter((l) => !cred[l]);

  async function salvar() {
    if (!b) return;
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/grupos/busca", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...b, estado: undefined, jid, termos }),
      });
      const d = (await r.json()) as Resposta;
      if (!r.ok) throw new Error(d.erro || "Não deu para salvar a busca.");
      aplicar(d);
      setMsg({ ok: true, texto: "Busca salva. Cada termo novo é procurado no próximo minuto livre." });
    } catch (e) {
      setMsg({ ok: false, texto: e instanceof Error ? e.message : "Não deu para salvar a busca." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <fieldset className="space-y-4 border-t border-linha pt-5">
      <legend className="sr-only">Buscar nas lojas por termos</legend>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-base font-bold text-tinta">Buscar nas lojas por termos</p>
          <p className="mt-1 text-sm text-tinta-2">
            Além das fontes, o sistema procura estes termos direto no AliExpress e na Shopee. O que achar entra na fila deste
            grupo e passa pelos filtros acima.
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm font-semibold text-tinta">
          <input
            type="checkbox"
            checked={b.ativa}
            onChange={() => setB({ ...b, ativa: !b.ativa })}
            className="h-5 w-5 accent-[var(--wa-verde)]"
          />
          Ligada
        </label>
      </div>

      <label className="block text-sm font-medium text-tinta">
        Termos de busca (um por linha)
        <textarea
          rows={5}
          className="campo mt-1 !h-auto w-full py-2"
          placeholder={"pokemon pelucia\npokemon funko\npikachu"}
          value={termos}
          onChange={(e) => setTermos(e.target.value)}
        />
      </label>

      {b.termos.length > 0 && (
        <ul className="space-y-1 text-xs text-tinta-3">
          {b.termos.map((t) => {
            const e = estadoDe.get(t);
            return (
              <li key={t} className="flex flex-wrap gap-x-2">
                <span className="font-semibold text-tinta-2">{t}</span>
                {e?.ultima_busca ? (
                  <span>
                    Última busca em {quando(e.ultima_busca)} · +{e.novas}
                  </span>
                ) : (
                  <span>ainda não buscado</span>
                )}
                {e?.erro && !Object.keys(e.erros_lojas ?? {}).length && <span className="w-full text-fogo">{e.erro}</span>}
                {LOJAS.map(({ id, nome }) => {
                  const erro = e?.erros_lojas?.[id];
                  return erro && b.lojas.includes(id) && (
                    <span key={id} className="w-full text-fogo"><strong>{nome}</strong> · {erro}</span>
                  );
                })}
                {b.ativa && grupoAtivo && b.lojas.length > 0 && e?.proxima_busca && (
                  <span className="w-full">Próxima tentativa a partir de {quando(e.proxima_busca)}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div>
        <p className="text-[15px] text-tinta">Procurar em:</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {LOJAS.map((l) => {
            const on = b.lojas.includes(l.id);
            return (
              <label
                key={l.id}
                className={`flex h-11 cursor-pointer items-center gap-2 rounded-[10px] border px-3 text-[15px] ${
                  on ? "border-tinta" : "border-linha-forte"
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => setB({ ...b, lojas: on ? b.lojas.filter((x) => x !== l.id) : [...b.lojas, l.id] })}
                  className="h-5 w-5 accent-[var(--wa-verde)]"
                />
                {l.nome}
              </label>
            );
          })}
        </div>
        {lojasSemChave.length > 0 && (
          <p className="mt-2 text-xs text-fogo">
            {lojasSemChave.map((l) => LOJAS.find((x) => x.id === l)?.nome).join(" e ")} sem chave da API.{" "}
            <Link href="/marcas" className="underline">
              Configurar em Afiliados
            </Link>
          </p>
        )}
      </div>

      <div className="space-y-3 text-[15px] text-tinta">
        <label className="flex flex-wrap items-center gap-2">
          Só com desconto de pelo menos
          <input
            type="number" min={0} max={99} inputMode="numeric" placeholder="0"
            value={b.desconto_min || ""}
            onChange={(e) => setB({ ...b, desconto_min: numero(e.target.value) })}
            className="campo !h-11 !w-20 text-center text-[15px]"
          />
          %
        </label>
        <label className="flex flex-wrap items-center gap-2">
          Preço entre R$
          <input
            type="number" min={0} inputMode="decimal" placeholder="0"
            value={b.preco_min || ""}
            onChange={(e) => setB({ ...b, preco_min: numero(e.target.value) })}
            className="campo !h-11 !w-24 text-center text-[15px]"
          />
          e R$
          <input
            type="number" min={0} inputMode="decimal" placeholder="sem limite"
            value={b.preco_max || ""}
            onChange={(e) => setB({ ...b, preco_max: numero(e.target.value) })}
            className="campo !h-11 !w-28 text-center text-[15px]"
          />
        </label>
        <label className="flex flex-wrap items-center gap-2">
          Pelo menos
          <input
            type="number" min={0} inputMode="numeric" placeholder="0"
            value={b.vendas_min || ""}
            onChange={(e) => setB({ ...b, vendas_min: numero(e.target.value) })}
            className="campo !h-11 !w-24 text-center text-[15px]"
          />
          vendas e nota
          <input
            type="number" min={0} max={5} step={0.1} inputMode="decimal" placeholder="0"
            value={b.avaliacao_min || ""}
            onChange={(e) => setB({ ...b, avaliacao_min: Math.min(5, numero(e.target.value)) })}
            className="campo !h-11 !w-20 text-center text-[15px]"
          />
          de 5
        </label>
        <p className="text-xs text-tinta-3">Vendas e nota só filtram quando a loja informa esses dados.</p>
        <label className="flex flex-wrap items-center gap-2">
          Buscar cada termo a cada
          <input
            type="number" min={1} max={48} inputMode="numeric"
            value={b.intervalo_horas || ""}
            onChange={(e) => setB({ ...b, intervalo_horas: Math.max(1, numero(e.target.value)) })}
            className="campo !h-11 !w-20 text-center text-[15px]"
          />
          hora(s), até
          <input
            type="number" min={1} max={3} inputMode="numeric"
            value={b.paginas || ""}
            onChange={(e) => setB({ ...b, paginas: Math.min(3, Math.max(1, numero(e.target.value))) })}
            className="campo !h-11 !w-16 text-center text-[15px]"
          />
          página(s) de
          <input
            type="number" min={1} max={50} inputMode="numeric"
            value={b.por_pagina || ""}
            onChange={(e) => setB({ ...b, por_pagina: Math.min(50, Math.max(1, numero(e.target.value))) })}
            className="campo !h-11 !w-20 text-center text-[15px]"
          />
          produtos
        </label>
        <p className="text-xs text-tinta-3">
          Cada termo espera o intervalo mais até 1 hora antes de buscar de novo, para não gastar a cota das APIs.
        </p>
      </div>

      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-ok" : "text-fogo"}`}>
          {msg.texto}
        </p>
      )}
      <button
        type="button"
        onClick={salvar}
        disabled={salvando}
        className="h-12 w-full rounded-full border border-tinta text-base font-bold text-tinta hover:bg-rebaixo disabled:opacity-50"
      >
        {salvando ? "Salvando..." : "Salvar busca por termos"}
      </button>
    </fieldset>
  );
}
