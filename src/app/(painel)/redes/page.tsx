"use client";

import { useCallback, useEffect, useState } from "react";
import { FlaskConical, RefreshCw, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { REDES, SeloRede, botao, type Destino, type Estado, type Modelo } from "@/components/redes/comum";
import { AbaCanais } from "@/components/redes/aba-canais";
import { AbaArte } from "@/components/redes/aba-arte";
import { AbaTextos } from "@/components/redes/aba-textos";
import { AbaPosts } from "@/components/redes/aba-posts";
import { AbaContas, FormChave } from "@/components/redes/aba-contas";

type Aba = "canais" | "arte" | "textos" | "posts" | "contas";
const ABAS: Aba[] = ["canais", "arte", "textos", "posts", "contas"];

export default function OutrasRedesPage() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [modelo, setModelo] = useState<Modelo | null>(null);
  const [aba, setAba] = useState<Aba>("canais");
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const [versaoPosts, setVersaoPosts] = useState(0);
  const [confirmarReal, setConfirmarReal] = useState(false);

  const aplicar = useCallback((d: Estado) => {
    setEstado(d);
    setModelo((atual) => atual ?? d.modelo);
  }, []);

  const carregar = useCallback(
    async (atualizar = false) => {
      const r = await fetch(`/api/buffer${atualizar ? "?atualizar=1" : ""}`);
      if (r.ok) aplicar(await r.json());
    },
    [aplicar]
  );

  useEffect(() => {
    const pedida = new URLSearchParams(window.location.search).get("aba") as Aba | null;
    if (pedida && ABAS.includes(pedida)) setAba(pedida);
    carregar();
  }, [carregar]);

  // O aviso some sozinho depois de um tempo
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.ok ? 4000 : 9000);
    return () => clearTimeout(t);
  }, [aviso]);

  function irPara(a: Aba) {
    setAba(a);
    const url = new URL(window.location.href);
    url.searchParams.set("aba", a);
    window.history.replaceState(null, "", url);
  }

  async function acao(nome: string, corpo: Record<string, unknown>, sucesso: string) {
    setOcupado(nome + String(corpo.canal_id || ""));
    setAviso(null);
    try {
      const r = await fetch("/api/buffer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: nome, ...corpo }),
      });
      const d = await r.json();
      if (!r.ok) {
        setAviso({ ok: false, texto: d.erro || "Não deu certo." });
        return false;
      }
      aplicar(d);
      if (nome === "salvar_modelo") setModelo(d.modelo);
      setAviso({ ok: true, texto: sucesso });
      return true;
    } catch {
      setAviso({ ok: false, texto: "Sem resposta do painel. Ele está rodando?" });
      return false;
    } finally {
      setOcupado("");
    }
  }

  async function ajustarDestino(d: Destino, campos: Record<string, unknown>) {
    setOcupado(`auto${d.canal_id}`);
    try {
      await fetch("/api/grupos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jid: d.jid, ...campos }),
      });
      await carregar();
    } finally {
      setOcupado("");
    }
  }

  async function trocarModoTeste(ligar: boolean) {
    setOcupado("modo_teste");
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modo_teste: ligar }),
      });
      await carregar();
      setConfirmarReal(false);
      setAviso({
        ok: true,
        texto: ligar
          ? "Modo teste ligado. Nada sai de verdade até você desligar."
          : "Modo teste desligado. Canal no automático já publica de verdade (WhatsApp e redes).",
      });
    } finally {
      setOcupado("");
    }
  }

  async function atualizarCanais() {
    setAtualizando(true);
    try {
      await carregar(true);
      setVersaoPosts((v) => v + 1);
    } finally {
      setAtualizando(false);
    }
  }

  if (!estado || !modelo) {
    return (
      <div className="space-y-4" aria-busy>
        <div className="h-5 w-2/3 animate-pulse rounded-full bg-rebaixo" />
        <div className="h-24 animate-pulse rounded-[18px] bg-rebaixo" />
        <div className="h-72 animate-pulse rounded-[18px] bg-rebaixo" />
      </div>
    );
  }

  const subtitulo =
    "Instagram, X, Threads, Bluesky, Facebook e LinkedIn pela API oficial do Buffer. Cada canal ganha fila e ritmo próprios na Esteira, com as mesmas travas do WhatsApp.";
  const suportados = estado.canais.filter((c) => c.suportado).length;
  const automaticos = estado.destinos.filter((d) => d.automatico).length;
  const contasComErro = estado.contas.filter((c) => c.erro).length;
  const modeloMudou = JSON.stringify(modelo) !== JSON.stringify(estado.modelo);

  const avisoBox = aviso && (
    <div
      role={aviso.ok ? "status" : "alert"}
      className={`rounded-[12px] px-4 py-3 text-sm font-medium ${aviso.ok ? "bg-ok-suave text-ok" : "bg-erro-suave text-erro"}`}
    >
      {aviso.texto}
    </div>
  );

  // SEM CONTA: PRIMEIROS PASSOS
  if (!estado.configurado) {
    return (
      <div className="space-y-6">
        <PageHeader subtitulo={subtitulo} />
        {avisoBox}
        <section className="caixa overflow-hidden">
          <div className="grid md:grid-cols-[1.15fr_1fr]">
            <div className="p-6 sm:p-8">
              <h2 className="text-2xl font-extrabold tracking-tight text-tinta">Ligue suas redes em 3 passos</h2>
              <ol className="mt-6 space-y-5 text-sm text-tinta-2">
                {[
                  ["Crie uma conta grátis no Buffer", "Em buffer.com, conecte o Instagram (conta Profissional), X, Threads e as outras redes que quiser."],
                  ["Gere a chave da API", "No Buffer, abra Settings e depois API. Marque a permissão de enviar imagens (assets)."],
                  ["Cole a chave aqui", "O pega confere na hora e lista seus canais. Tem mais de 3 redes? Some outra conta grátis depois."],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-3">
                    <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--sec-redes-bg)] text-xs font-bold text-[var(--sec-redes-fg)]">
                      {i + 1}
                    </span>
                    <span>
                      <strong className="block text-tinta">{t}</strong>
                      {d}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="mt-7">
                <FormChave acao={acao} ocupado={ocupado} rotuloBotao="Conectar Buffer" />
              </div>
            </div>
            <div className="relative hidden items-center justify-center overflow-hidden bg-rebaixo p-8 md:flex">
              <div className="grid grid-cols-3 gap-5">
                {["instagram", "twitter", "threads", "facebook", "linkedin", "bluesky"].map((r, i) => (
                  <span key={r} className="flex flex-col items-center gap-2" style={{ transform: `translateY(${i % 2 ? 14 : -14}px)` }}>
                    <SeloRede rede={r} tamanho={64} />
                    <span className="text-xs font-semibold text-tinta-2">{REDES[r].nome}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* A arte (temas e download em Ofertas) funciona sem o Buffer */}
        <section aria-labelledby="arte-sem-buffer" className="space-y-3">
          <div>
            <h2 id="arte-sem-buffer" className="text-lg font-extrabold tracking-tight text-tinta">
              Arte dos stories e posts
            </h2>
            <p className="text-sm text-tinta-2">Monte o modelo e os temas aqui e baixe as artes em Ofertas. Com o Buffer ligado, o story sai sozinho com o tema padrão.</p>
          </div>
          <AbaArte estado={estado} modelo={modelo} setModelo={setModelo} acao={acao} ocupado={ocupado} avisar={(texto) => setAviso({ ok: false, texto })} />
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        subtitulo={subtitulo}
        acoes={
          <button type="button" className={botao} onClick={atualizarCanais} disabled={atualizando}>
            <RefreshCw className={`h-3.5 w-3.5 ${atualizando ? "animate-spin" : ""}`} /> {atualizando ? "Atualizando..." : "Atualizar canais"}
          </button>
        }
      />

      {/* RESUMO + MODO TESTE */}
      <section aria-label="Resumo" className="caixa flex flex-col overflow-hidden lg:flex-row lg:items-stretch">
        <dl className="grid flex-1 grid-cols-2 sm:grid-cols-4">
          {(
            [
              ["Na Esteira", `${estado.destinos.length}`, `de ${suportados} canais`, ""],
              ["No automático", `${automaticos}`, automaticos ? "publicando sozinhos" : "nenhum ainda", ""],
              ["Posts hoje", `${estado.resumo.hoje}`, `${estado.resumo.total} no total`, ""],
              ["Erros em 24h", `${estado.resumo.erros_24h}`, estado.resumo.erros_24h ? "veja em Posts" : "tudo certo", estado.resumo.erros_24h ? "text-erro" : ""],
            ] as const
          ).map(([rotulo, valor, nota, cor]) => (
            <div key={rotulo} className="px-5 py-4">
              <dt className="text-xs font-semibold text-tinta-3">{rotulo}</dt>
              <dd className={`num mt-1 text-[28px] font-bold leading-none tracking-tight text-tinta ${cor}`}>{valor}</dd>
              <dd className="mt-1.5 text-xs text-tinta-3">{nota}</dd>
            </div>
          ))}
        </dl>
        {estado.modo_teste ? (
          <div className="flex flex-col justify-center gap-2.5 border-t border-linha bg-alerta-suave px-5 py-4 text-alerta lg:max-w-[320px] lg:border-l lg:border-t-0">
            <p className="flex items-start gap-3 text-xs leading-relaxed">
              <FlaskConical className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                <strong className="block text-sm">Modo teste ligado</strong>
                {confirmarReal
                  ? "Vale para o pega inteiro: WhatsApp e redes passam a publicar de verdade."
                  : "Os posts ficam só simulados. Nada sai nas redes."}
              </span>
            </p>
            {confirmarReal ? (
              <span className="flex gap-2">
                <button
                  type="button"
                  className={`${botao} border-erro/40 text-erro`}
                  disabled={ocupado === "modo_teste"}
                  onClick={() => trocarModoTeste(false)}
                >
                  Sim, publicar de verdade
                </button>
                <button type="button" className={botao} onClick={() => setConfirmarReal(false)}>
                  Cancelar
                </button>
              </span>
            ) : (
              <button type="button" className={`${botao} self-start`} onClick={() => setConfirmarReal(true)}>
                Desligar modo teste
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col justify-center gap-2.5 border-t border-linha bg-erro-suave px-5 py-4 text-erro lg:max-w-[300px] lg:border-l lg:border-t-0">
            <p className="flex items-start gap-3 text-xs leading-relaxed">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                <strong className="block text-sm">Publicando de verdade</strong>
                Canal no automático posta nas redes.
              </span>
            </p>
            <button type="button" className={`${botao} self-start`} disabled={ocupado === "modo_teste"} onClick={() => trocarModoTeste(true)}>
              <FlaskConical className="h-3.5 w-3.5" /> Ligar modo teste
            </button>
          </div>
        )}
      </section>

      {/* ABAS */}
      <div role="tablist" aria-label="Outras Redes" className="-mx-4 flex gap-1 overflow-x-auto border-b border-linha px-4 sm:mx-0 sm:px-0">
        {(
          [
            ["canais", "Canais", estado.canais.length, false],
            ["arte", "Artes e temas", null, modeloMudou],
            ["textos", "Textos", null, false],
            ["posts", "Posts", estado.resumo.total, estado.resumo.erros_24h > 0],
            ["contas", "Contas Buffer", estado.contas.length, contasComErro > 0],
          ] as const
        ).map(([id, nome, n, ponto]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`aba-${id}`}
            aria-selected={aba === id}
            aria-controls={`painel-${id}`}
            onClick={() => irPara(id)}
            className={`relative -mb-px inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors ${
              aba === id ? "border-tinta text-tinta" : "border-transparent text-tinta-3 hover:text-tinta"
            }`}
          >
            {nome}
            {n !== null && <span className="num rounded-full bg-rebaixo px-1.5 py-0.5 text-[11px] text-tinta-2">{n}</span>}
            {ponto && <span className={`h-1.5 w-1.5 rounded-full ${id === "arte" ? "bg-alerta" : "bg-erro"}`} aria-label="precisa de atenção" />}
          </button>
        ))}
      </div>

      {avisoBox}

      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`} key={aba} className="aba-entra">
        {aba === "canais" && <AbaCanais estado={estado} acao={acao} ocupado={ocupado} ajustarDestino={ajustarDestino} />}
        {aba === "arte" && (
          <AbaArte
            estado={estado}
            modelo={modelo}
            setModelo={setModelo}
            acao={acao}
            ocupado={ocupado}
            avisar={(texto) => setAviso({ ok: false, texto })}
          />
        )}
        {aba === "textos" && <AbaTextos estado={estado} />}
        {aba === "posts" && <AbaPosts estado={estado} recarregar={versaoPosts} />}
        {aba === "contas" && <AbaContas estado={estado} acao={acao} ocupado={ocupado} />}
      </div>
    </div>
  );
}
