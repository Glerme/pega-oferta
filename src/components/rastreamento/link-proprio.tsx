"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { quando } from "@/components/redes/comum";
import { Opcoes } from "@/components/ui/opcoes";
import { ComCaminho } from "@/components/ui/com-caminho";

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
      className="fn-bot"
      aria-label={rotulo}
      onClick={async () => {
        await navigator.clipboard.writeText(texto).catch(() => undefined);
        setOk(true);
        setTimeout(() => setOk(false), 1500);
      }}
    >
      {ok ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

function configTunel(host: string, porta: string) {
  return `tunnel: pega
credentials-file: /Users/SEU-USUARIO/.cloudflared/ID-DO-TUNEL.json
ingress:
  # So o link curto e a pagina da bio saem para a internet
  - hostname: ${host}
    path: ^/(l/[A-Za-z0-9]{4,16}|bio)$
    service: http://127.0.0.1:${porta}
  - service: http_status:404`;
}

export function LigarLinkProprio({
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

  let host = "oferta.seudominio.com";
  try {
    if (url) host = new URL(url.includes("://") ? url : `https://${url}`).host;
  } catch {
    /* fica o exemplo */
  }

  return (
    <div className="text-center">
      <p className="dica">Um link curto no seu endereço conta cada clique e leva para a loja. A Amazon fica de fora: ela corta a comissão de link redirecionado.</p>
      <div role="radiogroup" aria-label="Como o link abre na internet" className="troca my-6">
        {(
          [
            ["nenhum", "Desligado"],
            ["tunel", "Cloudflare, grátis"],
            ["vps", "VPS"],
          ] as const
        ).map(([id, nome]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={modo === id}
            onClick={() => {
              setModo(id);
              setErro("");
              if (id === "nenhum" && config.modo !== "nenhum") enviar("salvar_link_proprio", { modo: "nenhum", url, lojas });
            }}
          >
            {nome}
          </button>
        ))}
      </div>

      {modo !== "nenhum" && (
        <>
          <form
            className="formu text-left"
            onSubmit={(e) => {
              e.preventDefault();
              enviar("salvar_link_proprio", { modo, url, lojas });
            }}
          >
            <label>
              Seu endereço
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://oferta.seudominio.com" inputMode="url" autoComplete="off" className="campo" />
            </label>
            <Opcoes rotulo="Lojas que passam pelo link curto" opcoes={LOJAS} ligada={(id) => lojas.includes(id)} trocar={(id) => setLojas(lojas.includes(id) ? lojas.filter((x) => x !== id) : [...lojas, id])} />
            {lojas.includes("mercadolivre") && <p className="dica">Confira antes as regras do programa do Mercado Livre sobre link encurtado.</p>}
            {erro && (
              <p role="alert" className="dica is-erro">
                <ComCaminho texto={erro} />
              </p>
            )}
            <button type="submit" className="fn-bot is-forte" disabled={Boolean(ocupado) || !url.trim()}>
              {ocupado === "salvar" ? "Testando" : "Salvar e testar"}
            </button>
            {config.modo !== "nenhum" && config.url && !mudou && (
              <button type="button" className="fn-bot !mt-0" disabled={Boolean(ocupado)} onClick={() => enviar("testar_link_proprio")}>
                {ocupado === "testar" ? "Testando" : config.testado_em ? `Testar de novo, testado ${quando(config.testado_em)}` : "Testar"}
              </button>
            )}
          </form>

          {config.url && config.modo !== "nenhum" && !mudou && (
            <>
              <h3>Link para a bio do Instagram</h3>
              <div className="chave-nova mt-4 !bg-rebaixo">
                <code className="truncate">{`${config.url}/bio`}</code>
                <Copiar texto={`${config.url}/bio`} rotulo="Copiar link da bio" />
                <a href="/bio" target="_blank" rel="noopener" className="fn-bot">
                  <ExternalLink className="h-4 w-4" /> Abrir
                </a>
              </div>
            </>
          )}

          <h3>Como ligar</h3>
          {modo === "vps" ? (
            <p className="mt-3 text-[16px]">O painel já abre pelo seu domínio na VPS: use o mesmo endereço aqui. Só o link curto e a página da bio abrem sem senha.</p>
          ) : (
            <>
              <ol className="passos text-left">
                <li>
                  <span>
                    Tenha um domínio na Cloudflare e instale o túnel: <code>brew install cloudflared</code> no Mac, <code>winget install Cloudflare.cloudflared</code> no Windows.
                  </span>
                </li>
                <li>
                  <span>
                    Rode <code>cloudflared tunnel login</code> e escolha o domínio.
                  </span>
                </li>
                <li>
                  <span>
                    Rode <code>cloudflared tunnel create pega</code> e anote o caminho do arquivo .json.
                  </span>
                </li>
                <li>
                  <span>
                    Rode <code>{`cloudflared tunnel route dns pega ${host}`}</code>
                  </span>
                </li>
                <li>
                  <span>
                    Salve o texto abaixo em <code>~/.cloudflared/config.yml</code>, trocando o caminho do .json, e rode <code>cloudflared tunnel run pega</code>.
                  </span>
                </li>
              </ol>
              <pre className="codigo">{configTunel(host, porta)}</pre>
              <div className="botoes !mt-4">
                <Copiar texto={configTunel(host, porta)} rotulo="Copiar o texto do túnel" />
              </div>
              <p className="dica mt-5">Só o link curto e a bio passam pelo túnel. Com o computador desligado, os links param de abrir.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
