"use client";

import { useCallback, useEffect, useState } from "react";
import { FlaskConical, KeyRound, Palette, Plus, SlidersHorizontal, Type } from "lucide-react";
import { useAssunto } from "@/components/galpao/balcao";
import { Folha } from "@/components/galpao/folha";
import { AbaArte } from "@/components/redes/aba-arte";
import { AbaCanais } from "@/components/redes/aba-canais";
import { AbaContas, FormChave } from "@/components/redes/aba-contas";
import { AbaPosts } from "@/components/redes/aba-posts";
import { AbaRegras } from "@/components/redes/aba-regras";
import { AbaTextos } from "@/components/redes/aba-textos";
import { SeloRede, type Destino, type Estado, type Modelo } from "@/components/redes/comum";
import { Aviso } from "@/components/ui/aviso";

export default function OutrasRedesPage() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [modelo, setModelo] = useState<Modelo | null>(null);
  const [escolhido, abrir] = useAssunto();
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
    carregar();
  }, [carregar]);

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
          ? "Modo teste ligado. Nada sai de verdade."
          : "Modo teste desligado. O que está no automático já sai de verdade.",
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

  const comErro = estado?.contas.filter((c) => c.erro).length || 0;
  const NOMES: Record<string, string> = { canais: "Canais", arte: "Arte do story", textos: "Textos", regras: "Regras", contas: "Contas do Buffer", teste: "Modo teste" };
  const aberto = estado && modelo && (estado.configurado || escolhido === "regras") && NOMES[escolhido] ? escolhido : "";
  const porCanal = new Map(estado?.canais.map((c) => [c.id, c]));

  return (
    <>
      <Aviso texto={aviso?.texto ?? null} ok={aviso?.ok} aoFechar={() => setAviso(null)} />
      <div className="tela">
        {!estado ? null : !estado.configurado ? (
          <section className="rd-ligar">
            <h2>Ligue suas redes pelo Buffer</h2>
            <ol className="passos !mb-8">
              <li>
                <span>Em buffer.com, crie uma conta grátis e conecte suas redes. O Instagram precisa ser conta Profissional.</span>
              </li>
              <li>
                <span>Em Settings, abra API e gere a chave, com a permissão de enviar imagens (assets).</span>
              </li>
              <li>
                <span>Cole a chave aqui.</span>
              </li>
            </ol>
            <FormChave acao={acao} ocupado={ocupado} botao="Conectar Buffer" />
            <div className="botoes">
              <button type="button" className="fn-bot" onClick={() => abrir("regras")}>
                <SlidersHorizontal className="h-4 w-4" /> Regras
              </button>
            </div>
          </section>
        ) : (
          <>
            <ul className="rd-perfis">
              {estado.destinos.map((d) => {
                const c = porCanal.get(d.canal_id);
                return (
                  <li key={d.canal_id}>
                    <button type="button" onClick={() => abrir("canais")} className={d.automatico ? "is-auto" : ""} title={d.automatico ? "No automático" : "Só quando você manda"}>
                      <SeloRede rede={d.rede} avatar={c?.avatar} tamanho={78} />
                      <b>{c?.nome || d.nome}</b>
                      <small className={`num ${d.erros_hoje ? "text-erro" : ""}`}>{d.erros_hoje ? `${d.erros_hoje} com erro` : `${d.hoje} hoje`}</small>
                    </button>
                  </li>
                );
              })}
              <li>
                <button type="button" onClick={() => abrir("canais")}>
                  <i>
                    <Plus className="h-7 w-7" />
                  </i>
                  <b>Canais</b>
                  <small className="num">{`${estado.destinos.length} de ${estado.canais.filter((c) => c.suportado).length}`}</small>
                </button>
              </li>
            </ul>
            <div className="tela-topo">
              <button type="button" className="fn-bot" onClick={() => abrir("arte")}>
                <Palette className="h-4 w-4" /> {JSON.stringify(modelo) === JSON.stringify(estado.modelo) ? "Arte do story" : "Arte do story, falta salvar"}
              </button>
              <button type="button" className="fn-bot" onClick={() => abrir("textos")}>
                <Type className="h-4 w-4" /> Textos
              </button>
              <button type="button" className="fn-bot" onClick={() => abrir("regras")}>
                <SlidersHorizontal className="h-4 w-4" /> Regras
              </button>
              <button type="button" className={`fn-bot ${comErro ? "is-perigo" : ""}`} onClick={() => abrir("contas")}>
                <KeyRound className="h-4 w-4" /> {comErro ? "Conta com erro" : "Contas"}
              </button>
              <button type="button" className="fn-bot" onClick={() => abrir("teste")}>
                <FlaskConical className="h-4 w-4" /> {estado.modo_teste ? "Modo teste ligado" : "Modo teste"}
              </button>
            </div>
            <AbaPosts estado={estado} recarregar={versaoPosts} />
          </>
        )}
      </div>

      {aberto && estado && modelo && (
        <Folha titulo={NOMES[aberto]} larga={aberto === "arte" || aberto === "regras" || aberto === "canais"} fechar={() => abrir("")}>
          {aberto === "canais" ? (
            <>
              <AbaCanais estado={estado} acao={acao} ocupado={ocupado} ajustarDestino={ajustarDestino} />
              <div className="botoes">
                <button type="button" className="fn-bot" onClick={atualizarCanais} disabled={atualizando}>
                  {atualizando ? "Atualizando" : "Atualizar canais"}
                </button>
              </div>
            </>
          ) : aberto === "arte" ? (
            <AbaArte estado={estado} modelo={modelo} setModelo={setModelo} acao={acao} ocupado={ocupado} avisar={(texto) => setAviso({ ok: false, texto })} />
          ) : aberto === "textos" ? (
            <AbaTextos estado={estado} />
          ) : aberto === "regras" ? (
            <AbaRegras avisar={(texto, ok = true) => setAviso({ ok, texto })} />
          ) : aberto === "contas" ? (
            <AbaContas estado={estado} acao={acao} ocupado={ocupado} />
          ) : estado.modo_teste ? (
          <div className="balcao-vazio">
            <p>{confirmarReal ? "Vale para o painel inteiro: WhatsApp e redes passam a publicar de verdade." : "Tudo é só simulado: nada sai no WhatsApp nem nas redes."}</p>
            <div className="botoes">
              {confirmarReal && (
                <button type="button" className="fn-bot" onClick={() => setConfirmarReal(false)}>
                  Cancelar
                </button>
              )}
              <button type="button" className={`fn-bot ${confirmarReal ? "is-forte" : ""}`} disabled={ocupado === "modo_teste"} onClick={() => (confirmarReal ? trocarModoTeste(false) : setConfirmarReal(true))}>
                {confirmarReal ? "Publicar de verdade" : "Desligar o modo teste"}
              </button>
            </div>
          </div>
        ) : (
          <div className="balcao-vazio">
            <p>O que está no automático sai de verdade, no WhatsApp e nas redes.</p>
            <div className="botoes">
              <button type="button" className="fn-bot is-forte" disabled={ocupado === "modo_teste"} onClick={() => trocarModoTeste(true)}>
                Ligar o modo teste
              </button>
            </div>
          </div>
          )}
        </Folha>
      )}
    </>
  );
}
