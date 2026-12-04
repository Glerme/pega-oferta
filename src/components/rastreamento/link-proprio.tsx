"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { Segmentos, botao, botaoForte, quando } from "@/components/redes/comum";

export type ModoLinkProprio = "nenhum" | "tunel" | "vps";

export interface LinkProprio {
  modo: ModoLinkProprio;
  url: string;
  lojas: string[];
  testado_em: string;
  teste_ok: boolean;
  ativo: boolean;
}

const LOJAS = [
  { id: "shopee", nome: "Shopee" },
  { id: "aliexpress", nome: "AliExpress" },
  { id: "mercadolivre", nome: "Mercado Livre" },
  { id: "awin", nome: "Awin" },
];

function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`${botao} shrink-0`}
      aria-label={rotulo}
      onClick={async () => {
        await navigator.clipboard.writeText(texto).catch(() => undefined);
        setOk(true);
        setTimeout(() => setOk(false), 1500);
      }}
    >
      {ok ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />} {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

function configTunel(url: string, porta: string) {
  let host = "oferta.seudominio.com";
  try {
    if (url) host = new URL(url).host;
  } catch {
    /* fica o exemplo */
  }
  return `tunnel: pega
credentials-file: /Users/SEU-USUARIO/.cloudflared/ID-DO-TUNEL.json
ingress:
  # So o link curto e a pagina da bio saem para a internet
  - hostname: ${host}
    path: ^/(l/[A-Za-z0-9]{4,16}|bio)$
    service: http://127.0.0.1:${porta}
  - service: http_status:404`;
}

export function CartaoLinkProprio({
  config,
  dias,
  aoMudar,
}: {
  config: LinkProprio;
  dias: number;
  aoMudar: (novo: { teste?: { ok: boolean; detalhe: string } | null } & Record<string, unknown>) => void;
}) {
  const [modo, setModo] = useState<ModoLinkProprio>(config.modo);
  const [url, setUrl] = useState(config.url);
  const [lojas, setLojas] = useState<string[]>(config.lojas);
  const [ocupado, setOcupado] = useState<"" | "salvar" | "testar">("");
  const [erro, setErro] = useState("");
  const [porta, setPorta] = useState("3000");

  useEffect(() => {
    setPorta(window.location.port || "3000");
  }, []);

  const mudou = modo !== config.modo || url.trim() !== config.url || lojas.slice().sort().join() !== config.lojas.slice().sort().join();

  async function enviar(acao: "salvar_link_proprio" | "testar_link_proprio", corpo: Record<string, unknown> = {}) {
    setOcupado(acao === "salvar_link_proprio" ? "salvar" : "testar");
    setErro("");
    try {
      const r = await fetch("/api/rastreamento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, dias, ...corpo }),
      });
      const d = await r.json();
      if (!r.ok) return setErro(d.erro || "Não deu para salvar.");
      aoMudar(d);
    } finally {
      setOcupado("");
    }
  }

  const status = config.modo === "nenhum" ? null : config.ativo ? "ok" : config.testado_em ? "erro" : "pendente";

  return (
    <section className="caixa p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-tinta">Link próprio</h2>
        {status && (
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
              status === "ok" ? "bg-ok-suave text-ok" : status === "erro" ? "bg-erro-suave text-erro" : "bg-alerta-suave text-alerta"
            }`}
          >
            {status === "ok" ? "Ligado e contando" : status === "erro" ? "Endereço não abriu" : "Falta testar"}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-tinta-3">
        Um link curto no seu endereço conta cada clique e leva para a loja. A Amazon nunca passa por ele: ela tira a comissão de compra redirecionada.
      </p>

      <div className="mt-4">
        <Segmentos
          rotulo="Como o link abre na internet"
          valor={modo}
          onChange={(v) => {
            setModo(v);
            setErro("");
            if (v === "nenhum" && config.modo !== "nenhum") enviar("salvar_link_proprio", { modo: "nenhum", url, lojas });
          }}
          opcoes={[
            { id: "nenhum", nome: "Sem link próprio" },
            { id: "tunel", nome: "Cloudflare Tunnel" },
            { id: "vps", nome: "VPS" },
          ]}
        />
      </div>

      {modo === "nenhum" ? (
        <p className="mt-4 text-sm text-tinta-2">
          Sem link no meio: as vendas continuam separadas por canal pela tag, etiqueta e sub-ID. Só não há contagem de clique nem página de link na bio.
        </p>
      ) : (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            enviar("salvar_link_proprio", { modo, url, lojas });
          }}
        >
          <label className="block">
            <span className="text-[13px] font-semibold text-tinta">Endereço público</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://oferta.seudominio.com"
              inputMode="url"
              autoComplete="off"
              className="campo mt-1.5 h-10 w-full font-mono text-xs"
            />
          </label>

          <fieldset>
            <legend className="text-[13px] font-semibold text-tinta">Lojas que passam pelo link curto</legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {LOJAS.map((l) => {
                const on = lojas.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setLojas(on ? lojas.filter((x) => x !== l.id) : [...lojas, l.id])}
                    className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition ${
                      on ? "border-transparent bg-acao text-acao-texto" : "border-linha-forte text-tinta-2 hover:bg-rebaixo"
                    }`}
                  >
                    {on && <Check className="h-3 w-3" />} {l.nome}
                  </button>
                );
              })}
              <span className="inline-flex h-8 cursor-not-allowed items-center rounded-full border border-dashed border-linha-forte px-3 text-xs font-semibold text-tinta-3" title="A Amazon desqualifica compra que passa por redirecionamento">
                Amazon nunca
              </span>
            </div>
            {lojas.includes("mercadolivre") && (
              <p className="mt-2 text-[11px] text-alerta">Antes de ligar no Mercado Livre, confira as regras do programa de afiliados sobre links encurtados.</p>
            )}
          </fieldset>

          {erro && (
            <p role="alert" className="text-xs font-medium text-erro">
              {erro}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={botaoForte} disabled={Boolean(ocupado) || !url.trim()}>
              {ocupado === "salvar" ? "Salvando e testando..." : mudou ? "Salvar e testar" : "Salvar"}
            </button>
            {config.modo !== "nenhum" && config.url && !mudou && (
              <button type="button" className={botao} disabled={Boolean(ocupado)} onClick={() => enviar("testar_link_proprio")}>
                {ocupado === "testar" ? "Testando..." : "Testar de novo"}
              </button>
            )}
            {config.testado_em && !mudou && <span className="text-[11px] text-tinta-3">{`Testado ${quando(config.testado_em)}`}</span>}
          </div>

          {config.url && config.modo !== "nenhum" && !mudou && (
            <div className="rounded-[12px] bg-rebaixo p-3">
              <p className="text-[13px] font-semibold text-tinta">Link na bio</p>
              <p className="mt-0.5 text-[11px] text-tinta-3">Coloque na bio do Instagram: mostra as ofertas que passaram nos stories e conta cada visita e clique.</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="num min-w-0 flex-1 truncate rounded-[8px] bg-superficie px-2.5 py-2 text-xs text-tinta">{`${config.url}/bio`}</code>
                <Copiar texto={`${config.url}/bio`} rotulo="Copiar link na bio" />
                <a href="/bio" target="_blank" rel="noopener" className={`${botao} w-9 shrink-0 px-0`} aria-label="Ver a página da bio">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}

          <details className="group rounded-[12px] border border-linha">
            <summary className="cursor-pointer list-none px-3 py-2.5 text-[13px] font-semibold text-tinta marker:hidden">
              {modo === "tunel" ? "Como ligar o Cloudflare Tunnel (grátis)" : "Como fica na VPS"}
              <span className="float-right text-tinta-3 transition group-open:rotate-90">›</span>
            </summary>
            {modo === "tunel" ? (
              <div className="space-y-3 border-t border-linha px-3 py-3 text-xs text-tinta-2">
                <ol className="list-decimal space-y-1.5 pl-4">
                  <li>
                    Tenha um domínio na Cloudflare (conta grátis). Instale o túnel: <code className="text-tinta">brew install cloudflared</code> no Mac ou{" "}
                    <code className="text-tinta">winget install Cloudflare.cloudflared</code> no Windows.
                  </li>
                  <li>
                    <code className="text-tinta">cloudflared tunnel login</code> e escolha o domínio.
                  </li>
                  <li>
                    <code className="text-tinta">cloudflared tunnel create pega</code> (anote o caminho do arquivo .json que ele mostra).
                  </li>
                  <li>
                    <code className="text-tinta">{`cloudflared tunnel route dns pega ${(() => {
                      try {
                        return url ? new URL(url.includes("://") ? url : `https://${url}`).host : "oferta.seudominio.com";
                      } catch {
                        return "oferta.seudominio.com";
                      }
                    })()}`}</code>
                  </li>
                  <li>
                    Salve o arquivo abaixo em <code className="text-tinta">~/.cloudflared/config.yml</code>, trocando o caminho do .json, e rode{" "}
                    <code className="text-tinta">cloudflared tunnel run pega</code>.
                  </li>
                </ol>
                <div className="relative">
                  <pre className="overflow-x-auto rounded-[10px] bg-rebaixo p-3 font-mono text-[11px] leading-relaxed text-tinta">{configTunel(url, porta)}</pre>
                  <div className="absolute right-2 top-2">
                    <Copiar texto={configTunel(url, porta)} rotulo="Copiar config do túnel" />
                  </div>
                </div>
                <p>
                  Só <code className="text-tinta">/l/</code> e <code className="text-tinta">/bio</code> passam pelo túnel; o painel continua fechado. Se o computador desligar, os links curtos param de abrir até ele voltar.
                </p>
              </div>
            ) : (
              <div className="space-y-2 border-t border-linha px-3 py-3 text-xs text-tinta-2">
                <p>Na VPS o pega já abre pelo seu domínio com HTTPS (o README mostra como). Use esse mesmo endereço aqui.</p>
                <p>
                  <code className="text-tinta">/l/</code> e <code className="text-tinta">/bio</code> abrem sem login; o resto do painel continua pedindo a senha. Como a VPS fica ligada o tempo todo, o link nunca cai.
                </p>
              </div>
            )}
          </details>
        </form>
      )}
    </section>
  );
}
