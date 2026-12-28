"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Hammer, Search, SlidersHorizontal, Sparkle } from "lucide-react";
import { Foto } from "@/components/funil/cartao";
import { pedir } from "@/components/funil/comum";
import { useAssunto } from "@/components/galpao/balcao";
import { Folha } from "@/components/galpao/folha";
import { Aviso } from "@/components/ui/aviso";
import type { QuandoAcabar } from "@/lib/acabou";
import type { AbaQuebra, ItemQuebra, RaioX as DadosRaioX, TelaQuebra as Dados } from "@/lib/quebra-tela";
import type { Rigor } from "@/lib/veredito";
import { RaioX, type AcaoQuebra } from "./raio-x";

const ABAS: Array<{ id: AbaQuebra; nome: string; vazio: string }> = [
  { id: "olhar", nome: "Para olhar", vazio: "Nenhuma oferta com dúvida." },
  { id: "boa", nome: "Boas", vazio: "Nenhuma conferida ainda." },
  { id: "sem_conferir", nome: "Não conferidas", vazio: "Todas foram conferidas." },
  { id: "lixo", nome: "Lixo", vazio: "Nada no lixo." },
  { id: "acabaram", nome: "Postadas que já acabaram", vazio: "Nenhuma postada acabou." },
  { id: "espera", nome: "Quebrando", vazio: "Nada esperando." },
];
const RIGOR: Array<{ id: Rigor; nome: string }> = [
  { id: "desligado", nome: "Desligado (não conferir)" },
  { id: "boas", nome: "Só as boas" },
  { id: "normal", nome: "Boas e não conferidas" },
  { id: "tudo", nome: "Tudo menos lixo" },
];
const ACABAR: Array<{ id: QuandoAcabar; nome: string }> = [
  { id: "nada", nome: "Deixar como está" },
  { id: "avisa", nome: "Responder avisando" },
  { id: "apaga", nome: "Apagar do grupo" },
];
const PARTES = [
  { id: "boa", nome: "boas" },
  { id: "duvidosa", nome: "duvidosas" },
  { id: "lixo", nome: "lixo" },
  { id: "sem_conferir", nome: "não conferidas" },
] as const;

const temLink = (t: string) => /https?:\/\/|\b[a-z0-9-]+\.[a-z]{2,}\/\S/i.test(t);

let guardado: Dados | null = null;

export function TelaQuebra() {
  const [dados, setDados] = useState<Dados | null>(guardado);
  const [aba, setAba] = useState<AbaQuebra>("olhar");
  const [texto, setTexto] = useState("");
  /** Oferta escolhida, "regras" ou "link" (a colada agora). */
  const [escolhido, abrir] = useAssunto();
  const [raio, setRaio] = useState<DadosRaioX | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; ok: boolean } | null>(null);
  const versao = useRef("");
  const pedido = useRef(0);

  /** O que a IA escolheu para o pedido escrito. */
  const [achadas, setAchadas] = useState<ItemQuebra[] | null>(null);

  useEffect(() => {
    const pedida = new URLSearchParams(window.location.search).get("aba");
    if (ABAS.some((a) => a.id === pedida)) setAba(pedida as AbaQuebra);
  }, []);

  const link = temLink(texto);
  const busca = link ? "" : texto.trim();
  const solta = raio?.solta ? raio : null;

  const carregar = useCallback(async () => {
    const vez = ++pedido.current;
    const r = await pedir(`/api/quebra?${new URLSearchParams({ aba, q: busca })}`, "GET");
    if (vez !== pedido.current) return;
    if (!r.total) return setAviso({ texto: String(r.erro || "Não consegui abrir a sala."), ok: false });
    const esta = `${r.versao}|${aba}|${busca}`;
    if (r.versao && versao.current === esta) return;
    versao.current = esta;
    const novo = r as unknown as Dados;
    setDados(novo);
    if (!busca && aba === "olhar") guardado = novo;
  }, [aba, busca]);

  useEffect(() => {
    const espera = window.setTimeout(carregar, busca ? 250 : 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && carregar(), 6_000);
    return () => {
      window.clearTimeout(espera);
      window.clearInterval(id);
    };
  }, [carregar, busca]);

  // Sempre tem uma aberta: a que voce escolheu ou a primeira da lista
  const itens = achadas ?? dados?.itens ?? [];
  const atual = itens.find((i) => i.id === escolhido) || itens[0];
  const marca = atual ? `${atual.id}|${atual.veredito}|${atual.decisao}|${atual.preco}|${atual.repetidas}` : "";
  useEffect(() => {
    if (solta) return;
    const id = marca.split("|")[0];
    if (!id) return setRaio(null);
    let vale = true;
    pedir(`/api/quebra?oferta=${encodeURIComponent(id)}`, "GET").then((r) => vale && setRaio(r.id ? (r as unknown as DadosRaioX) : null));
    return () => {
      vale = false;
    };
  }, [marca, solta]);

  async function quebrarAgora() {
    setOcupado("abrir");
    const r = await pedir("/api/quebra", "POST", { acao: "abrir", texto });
    setOcupado("");
    if (!r.caminho) return setAviso({ texto: String(r.erro || "Não consegui abrir esse link."), ok: false });
    setRaio(r as unknown as DadosRaioX);
    abrir("link");
  }

  function limpar() {
    setTexto("");
    setAchadas(null);
    setRaio(null);
    abrir("");
  }

  async function pedirParaIa() {
    setOcupado("procurar");
    const r = await pedir("/api/quebra", "POST", { acao: "procurar", texto: busca });
    setOcupado("");
    if (!r.itens) return setAviso({ texto: String(r.erro || "A IA não respondeu."), ok: false });
    setAchadas(r.itens as ItemQuebra[]);
  }

  async function agir(acao: AcaoQuebra) {
    if (!raio) return;
    setOcupado(acao);
    if (acao === "guardar") {
      const r = await pedir("/api/ofertas", "POST", { texto, aprovar: true });
      setAviso(r.oferta ? { texto: "Guardada e liberada.", ok: true } : { texto: String(r.erro || "Não consegui guardar."), ok: false });
      if (r.oferta) limpar();
    } else {
      // Decidiu: a proxima da lista abre sozinha
      const i = itens.findIndex((x) => x.id === raio.id);
      const r = await pedir("/api/quebra", "POST", { acao, id: raio.id });
      if (!r.ok) setAviso({ texto: String(r.erro || "Não deu certo. Tente de novo."), ok: false });
      else if (acao === "conferir" || acao === "desfazer") setRaio(r.oferta as DadosRaioX);
      else {
        setAviso({ texto: acao === "fora" ? "Jogada fora." : "Liberada.", ok: true });
        if (aba === "olhar" && !busca) abrir(itens[i + 1]?.id || "");
      }
    }
    await carregar();
    setOcupado("");
  }

  async function mudarRigor(rigor: Rigor) {
    setDados((d) => d && { ...d, rigor });
    const r = await pedir("/api/quebra", "POST", { acao: "rigor", rigor });
    if (!r.ok) setAviso({ texto: String(r.erro || "Não consegui mudar."), ok: false });
    carregar();
  }

  async function mudarAcabar(modo: QuandoAcabar) {
    setDados((d) => d && { ...d, acabar: modo });
    const r = await pedir("/api/quebra", "POST", { acao: "acabar", modo });
    if (!r.ok) setAviso({ texto: String(r.erro || "Não consegui mudar."), ok: false });
    carregar();
  }

  const escolha = <T extends string>(titulo: string, opcoes: Array<{ id: T; nome: string }>, valor: T | undefined, mudar: (v: T) => void) => (
    <li>
      <span>{titulo}</span>
      <select value={valor} onChange={(e) => mudar(e.target.value as T)} aria-label={titulo} className="campo is-lista">
        {opcoes.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nome}
          </option>
        ))}
      </select>
    </li>
  );

  return (
    <>
      <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok} aoFechar={() => setAviso(null)} />
      <div className="tela qb">
        <div className="tela-topo">
          <form
            className="busca"
            onSubmit={(e) => {
              e.preventDefault();
              if (link) quebrarAgora();
            }}
          >
            <Search className="h-4 w-4" aria-hidden />
            <input
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                setAchadas(null);
                if (solta) setRaio(null);
              }}
              aria-label="Colar um link ou procurar um produto"
              placeholder="Cole um link ou procure"
            />
          </form>
          {link ? (
            <button type="button" onClick={quebrarAgora} disabled={ocupado === "abrir"} className="fn-bot is-forte">
              <Hammer className={`h-4 w-4 ${ocupado === "abrir" ? "qb-bate" : ""}`} /> {ocupado === "abrir" ? "Quebrando" : "Quebrar"}
            </button>
          ) : busca && dados?.ia ? (
            <button type="button" disabled={ocupado === "procurar"} className="fn-bot" onClick={pedirParaIa}>
              <Sparkle className={`h-4 w-4 ${ocupado === "procurar" ? "animate-pulse" : ""}`} /> {ocupado === "procurar" ? "Procurando" : "Pedir para a IA"}
            </button>
          ) : null}
          {!busca && (
            <select
              value={aba}
              onChange={(e) => {
                setAba(e.target.value as AbaQuebra);
                if (escolhido) abrir("");
              }}
              aria-label="Quais ofertas mostrar"
              className="campo"
            >
              {ABAS.map((a) => (
                <option key={a.id} value={a.id}>{`${a.nome} (${dados ? dados.total[a.id].toLocaleString("pt-BR") : "…"})`}</option>
              ))}
            </select>
          )}
          <button type="button" onClick={() => abrir("regras")} className="fn-bot">
            <SlidersHorizontal className="h-4 w-4" /> Regras
          </button>
          {aba === "sem_conferir" &&
            !busca &&
            dados?.faltam.map((f) => (
              <Link key={f.loja} href="/marcas" className="qb-falta">
                {f.texto}
              </Link>
            ))}
        </div>

        {dados?.rigor === "desligado" && (
          <div className="estado-desligado" role="status">
            <span className="estado-desligado-selo">
              <i aria-hidden /> Desligado por padrão · Seguro
            </span>
            <strong className="text-[17px] font-bold text-tinta">Conferência de preço desligada</strong>
            <p className="text-[14px] text-tinta-2">
              Enquanto estiver desligada, nenhuma oferta é segurada, nenhum preço é corrigido e nenhuma loja é consultada. Você liga quando quiser.
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              <button type="button" className="fn-bot is-forte" onClick={() => mudarRigor("normal")}>
                Ligar conferência de preço
              </button>
              <button type="button" className="fn-bot" onClick={() => abrir("regras")}>
                Escolher regra antes
              </button>
            </div>
          </div>
        )}

        {itens.length > 1 && !solta && (
          <ul className="qb-fila" aria-label="Na fila">
            {itens.map((i) => (
              <li key={i.id}>
                <button type="button" aria-current={atual?.id === i.id || undefined} aria-label={i.titulo} title={i.titulo} onClick={() => abrir(i.id)}>
                  <Foto src={i.imagem_url} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {raio ? (
          <RaioX key={raio.id} o={raio} ocupado={ocupado} aoAgir={agir} />
        ) : (
          dados && itens.length === 0 && <p className="vazio">{busca ? (achadas ? "A IA não achou nada que combine." : "Nada com esse nome.") : ABAS.find((a) => a.id === aba)!.vazio}</p>
        )}
      </div>
      {escolhido === "regras" && dados && (
        <Folha titulo="O que a sala decide sozinha" fechar={() => abrir("")}>
            <div className="linhas">
              <ul>
                {escolha("Vai para a fila sozinha", RIGOR, dados.rigor, mudarRigor)}
                {escolha("Quando acabar depois de postada", ACABAR, dados.acabar, mudarAcabar)}
              </ul>
            </div>
            {dados.fontes.length > 0 && (
              <section className="qb-fontes">
                <h3>Quem manda o quê</h3>
                <p className="qb-legenda">
                  {PARTES.map((p) => (
                    <span key={p.id} className={`is-${p.id}`}>
                      {p.nome}
                    </span>
                  ))}
                </p>
                <ul>
                  {dados.fontes.map((f) => (
                    <li key={f.origem}>
                      <span>{f.origem}</span>
                      <span className="qb-tira" role="img" aria-label={PARTES.map((p) => `${f[p.id]} ${p.nome}`).join(", ")} title={PARTES.map((p) => `${f[p.id]} ${p.nome}`).join(", ")}>
                        {PARTES.map((p) => f[p.id] > 0 && <i key={p.id} className={`is-${p.id}`} style={{ flexGrow: f[p.id] }} />)}
                      </span>
                      <b className="num">{f.total.toLocaleString("pt-BR")}</b>
                    </li>
                  ))}
                </ul>
              </section>
            )}
        </Folha>
      )}
    </>
  );
}
