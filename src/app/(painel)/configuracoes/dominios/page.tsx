"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Copy, Globe2, Plus } from "lucide-react";
import { Gaveta } from "@/components/ui/gaveta";
import { GuiaDominios } from "@/components/guia-dominios";
import type { listarDominios } from "@/lib/dominios";

type Dominio = ReturnType<typeof listarDominios>[number];
type Painel = { dominios: Dominio[]; origem_padrao: string; ips_padrao: string[] };
type Acao = "cadastrar" | "verificar" | "pausar" | "reativar";

const rotulos = { ativo: "Ativo", pendente: "Pendente", indisponivel: "Indisponível", pausado: "Pausado" };
const etapas = [
  { chave: "controle", rotulo: "Controle do domínio" },
  { chave: "dns", rotulo: "Apontamento DNS" },
  { chave: "https", rotulo: "HTTPS" },
] as const;
const estadosEtapa = { pendente: "Pendente", ok: "Confirmado", erro: "Precisa de atenção" };
const botao = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border border-linha-forte px-3 text-sm font-semibold text-tinta hover:bg-rebaixo disabled:opacity-50";
const botaoPrincipal = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50";

export default function DominiosPage() {
  const [painel, setPainel] = useState<Painel>();
  const [aberta, setAberta] = useState(false);
  const [host, setHost] = useState("");
  const [ocupado, setOcupado] = useState<{ host: string; acao: Acao }>();
  const [erro, setErro] = useState("");
  const [erroCadastro, setErroCadastro] = useState("");
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    fetch("/api/dominios")
      .then(async (res) => {
        if (!res.ok) throw new Error();
        setPainel(await res.json());
      })
      .catch(() => setErro("Não foi possível carregar os domínios."));
  }, []);

  async function executar(acao: Acao, host: string) {
    setOcupado({ acao, host });
    setErro("");
    setErroCadastro("");
    setAviso("");
    try {
      const res = await fetch("/api/dominios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, host }),
      });
      const dados = await res.json();
      if (!res.ok) throw new Error(dados.erro || "Não foi possível atualizar o domínio.");
      setPainel(dados);
      if (acao === "cadastrar") {
        setAberta(false);
        setHost("");
        setAviso("Domínio adicionado. Configure os registros e verifique quando estiver pronto.");
      } else {
        const dominio = dados.dominios.find((d: Dominio) => d.host === host);
        setAviso(acao === "pausar" ? `${host} pausado.` : `${host}. ${dominio.etapas.detalhe}`);
      }
    } catch (e) {
      const texto = e instanceof Error ? e.message : "Não foi possível atualizar o domínio.";
      if (acao === "cadastrar") setErroCadastro(texto);
      else setErro(texto);
    } finally {
      setOcupado(undefined);
    }
  }

  async function copiar(valor: string, rotulo: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setAviso(`${rotulo} copiado.`);
    } catch {
      setAviso("O navegador não liberou a cópia. Selecione e copie o registro.");
    }
  }

  return (
    <div className="tela">
      <div className="mb-3">
        <Link href="/rastreamento" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-tinta-2 hover:text-tinta">
          <ArrowLeft className="h-4 w-4" /> Voltar para Vendas
        </Link>
      </div>
      <div className="tela-topo mb-5 justify-between">
        <div>
          <h1 className="display text-[26px] font-extrabold text-tinta">Domínios e links curtos</h1>
          <p className="mt-0.5 text-[14px] text-tinta-2">
            Use seus domínios nos links curtos dos grupos. Amazon sai com link direto no WhatsApp e <code>/ir</code> no Buffer e na vitrine.
          </p>
        </div>
        <button
          type="button"
          className="fn-bot is-forte"
          disabled={!painel?.origem_padrao}
          onClick={() => {
            setErroCadastro("");
            setAberta(true);
          }}
        >
          <Plus className="h-4 w-4" /> Adicionar domínio
        </button>
      </div>
      {painel && <p className="mb-5 text-sm text-tinta-2">
        Domínio padrão dos links. <strong className="break-all text-tinta">{painel.origem_padrao ? new URL(painel.origem_padrao).hostname : "Configure uma URL HTTPS para o painel"}</strong>
      </p>}
      <GuiaDominios />
      <p role="status" className={aviso || ocupado?.acao === "verificar" || ocupado?.acao === "reativar" ? "mb-4 text-sm text-tinta" : "sr-only"}>
        {ocupado?.acao === "verificar" || ocupado?.acao === "reativar" ? `Verificando ${ocupado.host}…` : aviso}
      </p>
      {erro && <p role="alert" className="mb-4 text-sm text-fogo">{erro}</p>}
      {!painel && !erro && <p role="status" className="text-sm text-tinta-2">Carregando domínios…</p>}
      {painel?.dominios.length === 0 && (
        <div className="caixa px-5 py-10 text-center">
          <Globe2 className="mx-auto mb-3 h-6 w-6 text-tinta-3" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-tinta">Nenhum domínio cadastrado</h2>
          <p className="mt-1 text-sm text-tinta-2">Os grupos usam o endereço padrão dos links.</p>
        </div>
      )}
      <ul className="space-y-4">
        {painel?.dominios.map((d) => (
          <li key={d.host} className="caixa min-w-0 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-all font-display text-lg font-bold text-tinta">{d.host}</h2>
                <span className={`selo ${d.estado === "ativo" ? "selo-ok" : "text-tinta-2"}`}>{rotulos[d.estado]}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {d.estado === "pausado" ? (
                  <button type="button" className={botao} disabled={Boolean(ocupado)} onClick={() => executar("reativar", d.host)}>Reativar e verificar</button>
                ) : (
                  <>
                    <button type="button" className={botao} disabled={Boolean(ocupado)} onClick={() => executar("pausar", d.host)}>Pausar</button>
                    <button type="button" className={botaoPrincipal} disabled={Boolean(ocupado)} onClick={() => executar("verificar", d.host)}>Verificar agora</button>
                  </>
                )}
              </div>
            </div>
            <ol className="mt-4 space-y-3">
              {etapas.map(({ chave, rotulo }) => (
                <li key={chave} className="min-w-0 rounded-[10px] border border-linha bg-fundo/50 p-3">
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
                    <h3 className="font-semibold text-tinta">{rotulo}</h3>
                    <span className={d.etapas[chave] === "ok" ? "font-semibold text-ok" : "text-tinta-2"}>{estadosEtapa[d.etapas[chave]]}</span>
                  </div>
                  {d.etapas[chave] === "erro" && <p className="mt-1 text-sm text-fogo">{d.etapas.detalhe}</p>}
                  {chave === "controle" && (
                    <div className="mt-2 space-y-2">
                      <Registro rotulo="Nome do TXT" valor={`_pega-oferta.${d.host}`} copiar={copiar} />
                      <Registro rotulo="Valor do TXT" valor={`pega-oferta=${d.token}`} copiar={copiar} />
                    </div>
                  )}
                  {chave === "dns" && painel.origem_padrao && (
                    <div className="mt-2 space-y-2">
                      <p className="text-sm text-tinta-2">Aponte o domínio para o mesmo proxy do painel. Para o domínio raiz, use A/AAAA ou o equivalente a CNAME do seu provedor.</p>
                      <Registro rotulo="Destino para CNAME" valor={new URL(painel.origem_padrao).hostname} copiar={copiar} />
                      {painel.ips_padrao.map((ip) => <Registro key={ip} rotulo="IP para A (domínio raiz)" valor={ip} copiar={copiar} />)}
                    </div>
                  )}
                  {chave === "https" && <p className="mt-1 text-sm text-tinta-2">Configure o certificado no proxy e encaminhe o host <strong className="break-all">{d.host}</strong> para o mesmo serviço.</p>}
                </li>
              ))}
            </ol>
            {d.verificado_em && <p className="mt-3 text-xs text-tinta-3">Última verificação {new Date(d.verificado_em).toLocaleString("pt-BR")}</p>}
          </li>
        ))}
      </ul>

      <Gaveta aberta={aberta} aoFechar={() => setAberta(false)} titulo="Adicionar domínio">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void executar("cadastrar", host); }}>
          <div>
            <label htmlFor="dominio" className="mb-1 block text-sm font-semibold text-tinta">Domínio</label>
            <input id="dominio" autoFocus required maxLength={254} className="campo" placeholder="meudominio.com.br"
              value={host} onChange={(e) => { setHost(e.target.value); setErroCadastro(""); }}
              autoCapitalize="none" autoComplete="off" spellCheck={false} aria-invalid={Boolean(erroCadastro)}
              aria-describedby={erroCadastro ? "dominio-ajuda dominio-erro" : "dominio-ajuda"} />
            <p id="dominio-ajuda" className="mt-1 text-sm text-tinta-2">Informe o domínio ou subdomínio que você controla.</p>
            {erroCadastro && <p id="dominio-erro" role="alert" className="mt-1 text-sm text-fogo">{erroCadastro}</p>}
          </div>
          <button type="submit" className={`w-full ${botaoPrincipal}`} disabled={Boolean(ocupado)}>
            {ocupado?.acao === "cadastrar" ? "Adicionando…" : "Adicionar domínio"}
          </button>
        </form>
      </Gaveta>
    </div>
  );
}

function Registro({ rotulo, valor, copiar }: { rotulo: string; valor: string; copiar: (valor: string, rotulo: string) => void }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs text-tinta-2">{rotulo}</p>
        <code className="break-all text-sm text-tinta">{valor}</code>
      </div>
      <button type="button" className={botao} aria-label={`Copiar ${rotulo}`} onClick={() => copiar(valor, rotulo)}>
        <Copy className="h-4 w-4" aria-hidden="true" /> Copiar
      </button>
    </div>
  );
}
