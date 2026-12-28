"use client";

import { useCallback, useEffect, useState } from "react";
import { useAssunto } from "@/components/galpao/balcao";
import { Chaves } from "@/components/conexoes/chaves";
import { Folha } from "@/components/galpao/folha";
import { Aviso } from "@/components/ui/aviso";
import { Check, Plug, Plus, Terminal } from "lucide-react";

interface Conexao {
  id: string;
  tipo: "whatsapp_baileys" | "whatsapp_evolution" | "whatsapp_wuzapi" | "whatsapp_zapi" | "webhook";
  nome: string;
  destino: string;
  endpoint: string;
  token: string;
  instancia: string;
  ativa: number;
  ultimo_status: string;
}

interface InstanciaBaileys {
  id: string;
  nome: string;
  estado: string;
  qr: string | null;
  numero: string | null;
  grupos_count?: number;
  ultima_queda?: string;
}

interface StatusBaileys {
  online: boolean;
  estado: string;
  qr: string | null;
  numero: string | null;
  instancias?: InstanciaBaileys[];
}

const LABELS_TIPO: Record<Conexao["tipo"], string> = {
  whatsapp_baileys: "WhatsApp por QR Code",
  whatsapp_evolution: "WhatsApp, Evolution API",
  whatsapp_wuzapi: "WhatsApp (Wuzapi)",
  whatsapp_zapi: "WhatsApp, Z-API",
  webhook: "Webhook, n8n ou Make",
};

export default function ConexoesPage() {
  const [conexoes, setConexoes] = useState<Conexao[]>([]);
  const [escolhido, abrir] = useAssunto();
  const [nomeNovoWa, setNomeNovoWa] = useState("");
  const [baileys, setBaileys] = useState<StatusBaileys>({
    online: false,
    estado: "offline",
    qr: null,
    numero: null,
    instancias: [],
  });
  const [tipo, setTipo] = useState<Conexao["tipo"]>("whatsapp_evolution");
  const [nome, setNome] = useState("");
  const [destino, setDestino] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [token, setToken] = useState("");
  const [instancia, setInstancia] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [testandoId, setTestandoId] = useState<string | null>(null);
  const [acaoWaId, setAcaoWaId] = useState<string | null>(null);


  const carregar = useCallback(async () => {
    const [cnxRes, waRes] = await Promise.all([
      fetch("/api/conexoes"),
      fetch("/api/whatsapp/baileys").catch(() => null),
    ]);
    const data = (await cnxRes.json()) as { conexoes: Conexao[] };
    setConexoes(data.conexoes || []);
    if (waRes && waRes.ok) {
      setBaileys((await waRes.json()) as StatusBaileys);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Atualiza automaticamente a cada 3s enquanto alguma instancia estiver aguardando QR ou reconectando
  useEffect(() => {
    const aguardando = (baileys.instancias || []).some(
      (i) => i.estado === "aguardando_qr" || i.estado === "reconectando"
    );
    if (!aguardando) return;
    const t = window.setInterval(() => {
      carregar().catch(() => {});
    }, 3000);
    return () => window.clearInterval(t);
  }, [baileys.instancias, carregar]);

  async function acaoBaileys(acao: "conectar" | "desconectar", instanciaId = "principal") {
    setAcaoWaId(instanciaId);
    setAviso(null);
    try {
      const res = await fetch("/api/whatsapp/baileys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, instancia: instanciaId }),
      });
      const data = (await res.json()) as { erro?: string };
      if (!res.ok && data.erro) setAviso(data.erro);
      else
        setAviso(
          acao === "conectar"
            ? "Gerando o QR Code."
            : "WhatsApp desligado."
        );
      await carregar();
    } finally {
      setAcaoWaId(null);
    }
  }

  async function criarNovoWhatsapp(e: React.FormEvent) {
    e.preventDefault();
    setAcaoWaId("nova");
    setAviso(null);
    try {
      const res = await fetch("/api/whatsapp/baileys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "conectar",
          nova: true,
          nome: nomeNovoWa.trim() || `WhatsApp ${(baileys.instancias?.length || 1) + 1}`,
        }),
      });
      const data = (await res.json()) as { erro?: string };
      if (!res.ok && data.erro) {
        setAviso(data.erro);
      } else {
        setNomeNovoWa("");
        abrir("");
      }
      await carregar();
    } finally {
      setAcaoWaId(null);
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    const res = await fetch("/api/conexoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo, nome, destino, endpoint, token, instancia }),
    });
    if (!res.ok) return setAviso(((await res.json().catch(() => ({}))) as { erro?: string }).erro || "Não consegui salvar.");
    setNome("");
    setDestino("");
    setEndpoint("");
    setToken("");
    setInstancia("");
    abrir("");
    setAviso("Salvo. Ele já aparece em Grupos e canais.");
    await carregar();
  }

  async function testar(id: string) {
    setTestandoId(id);
    setAviso(null);
    try {
      const res = await fetch("/api/conexoes/testar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await res.json()) as { ok: boolean; detalhe: string };
      setAviso(data.detalhe);
      await carregar();
    } finally {
      setTestandoId(null);
    }
  }

  async function remover(id: string) {
    await fetch(`/api/conexoes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    abrir("");
    await carregar();
  }

  const instanciasWa: InstanciaBaileys[] =
    baileys.instancias && baileys.instancias.length > 0
      ? baileys.instancias
      : [
          {
            id: "principal",
            nome: "WhatsApp Principal",
            estado: baileys.estado,
            qr: baileys.qr,
            numero: baileys.numero,
          },
        ];

  const comoEsta = (i: InstanciaBaileys) =>
    i.estado === "conectado" ? i.numero || "Ligado" : !baileys.online ? "O serviço do WhatsApp está parado" : i.estado === "reconectando" ? "Voltando sozinho" : i.qr ? "Esperando ler o QR Code" : "Desligado";
  const canal = conexoes.find((c) => c.id === escolhido);

  return (
    <>
      <Aviso texto={aviso} aoFechar={() => setAviso(null)} />
      <div className="tela cx">
        <ul className="cx-celulares">
          {instanciasWa.map((i) => {
            const ligado = i.estado === "conectado";
            return (
              <li key={i.id}>
                <div className={`cx-celular ${ligado ? "is-ligado" : ""}`}>
                  {ligado ? (
                    <>
                      <i>
                        <Check className="h-9 w-9" strokeWidth={3} />
                      </i>
                      <strong className="num">{i.numero || "Ligado"}</strong>
                      {typeof i.grupos_count === "number" && <span className="num">{i.grupos_count === 1 ? "1 grupo" : `${i.grupos_count} grupos`}</span>}
                    </>
                  ) : i.qr ? (
                    <>
                      <img src={i.qr} alt={`QR Code de ${i.nome}`} />
                      <span>No seu celular: Aparelhos conectados, Conectar um aparelho.</span>
                    </>
                  ) : (
                    <>
                      <strong>{comoEsta(i)}</strong>
                      {i.ultima_queda && <span className="num">{`Última queda: ${i.ultima_queda}`}</span>}
                    </>
                  )}
                </div>
                <h2>{i.nome}</h2>
                <button type="button" disabled={acaoWaId === i.id} onClick={() => acaoBaileys(ligado ? "desconectar" : "conectar", i.id)} className={`fn-bot ${ligado ? "is-perigo" : "is-forte"}`}>
                  {ligado ? "Desconectar" : acaoWaId === i.id ? "Gerando" : "Ligar por QR Code"}
                </button>
              </li>
            );
          })}
          <li>
            <button type="button" className="cx-celular is-novo" onClick={() => abrir("novo-whatsapp")}>
              <Plus className="h-10 w-10" />
              <strong>Outro WhatsApp</strong>
            </button>
          </li>
        </ul>

        <section>
          <h2>Por fora do QR Code</h2>
          <div className="cx-canais">
            {conexoes.map((c) => (
              <button key={c.id} type="button" onClick={() => abrir(c.id)} className="fn-bot">
                <Plug className="h-4 w-4" /> {c.nome}
                {c.ultimo_status === "erro" && <span className="text-erro">falhou</span>}
              </button>
            ))}
            <button type="button" onClick={() => abrir("novo-canal")} className="fn-bot">
              <Plus className="h-4 w-4" /> Evolution, Z-API, Wuzapi ou webhook
            </button>
            <button type="button" onClick={() => abrir("api")} className="fn-bot">
              <Terminal className="h-4 w-4" /> Claude, ChatGPT, Grok e API
            </button>
          </div>
        </section>
      </div>

      {canal && (
        <Folha titulo={canal.nome} fechar={() => abrir("")}>
          <div className="linhas">
            <ul>
              {(
                [
                  ["Tipo", LABELS_TIPO[canal.tipo]],
                  ["Destino", canal.destino],
                  ["Endereço", canal.endpoint],
                  ["Último teste", canal.ultimo_status],
                ] as const
              ).map(([nomeLinha, valor]) =>
                valor ? (
                  <li key={nomeLinha}>
                    <span>{nomeLinha}</span>
                    <b className={`min-w-0 [overflow-wrap:anywhere] ${valor === "erro" ? "is-perigo" : ""}`}>{valor}</b>
                  </li>
                ) : null
              )}
            </ul>
            <div className="botoes">
              <button type="button" onClick={() => testar(canal.id)} disabled={testandoId === canal.id} className="fn-bot is-forte">
                {testandoId === canal.id ? "Testando" : "Testar"}
              </button>
              <button type="button" onClick={() => remover(canal.id)} className="fn-bot is-perigo">
                Tirar
              </button>
            </div>
          </div>
        </Folha>
      )}
      {escolhido === "novo-whatsapp" && (
        <Folha titulo="Outro WhatsApp" fechar={() => abrir("")}>
          <form onSubmit={criarNovoWhatsapp} className="formu">
            <label>
              Nome deste WhatsApp
              <input required value={nomeNovoWa} onChange={(e) => setNomeNovoWa(e.target.value)} placeholder="WhatsApp das ofertas" className="campo" />
            </label>
            <button type="submit" disabled={acaoWaId === "nova"} className="fn-bot is-forte">
              {acaoWaId === "nova" ? "Criando" : "Gerar QR Code"}
            </button>
          </form>
        </Folha>
      )}
      {escolhido === "novo-canal" && (
        <Folha titulo="Outra ligação" fechar={() => abrir("")}>
          <form onSubmit={salvar} className="formu">
            <label>
              Tipo
              <select value={tipo} onChange={(e) => setTipo(e.target.value as Conexao["tipo"])} className="campo">
                {(["whatsapp_evolution", "whatsapp_wuzapi", "whatsapp_zapi", "webhook"] as const).map((t) => (
                  <option key={t} value={t}>
                    {LABELS_TIPO[t]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nome
              <input required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Grupo das ofertas" className="campo" />
            </label>
            <label>
              Grupo ou número
              <input required value={destino} onChange={(e) => setDestino(e.target.value)} placeholder={tipo === "whatsapp_wuzapi" ? "1203630...@g.us ou 5511900000000" : "1203630...@g.us"} className="campo" />
            </label>
            <label>
              Endereço do servidor
              <input type="url" required value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder={tipo === "whatsapp_wuzapi" ? "https://wuzapi.exemplo.com" : "https://sua-evolution.com"} className="campo" />
            </label>
            {tipo === "whatsapp_evolution" && (
              <label>
                Instância
                <input required value={instancia} onChange={(e) => setInstancia(e.target.value)} placeholder="ofertas-01" className="campo" />
              </label>
            )}
            <label>
              {tipo === "whatsapp_wuzapi" ? "Token do usuário (Wuzapi)" : "Chave de acesso"}
              <input type="password" required={tipo === "whatsapp_wuzapi"} value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" className="campo" />
            </label>
            <button type="submit" className="fn-bot is-forte">
              Salvar
            </button>
          </form>
        </Folha>
      )}
      {escolhido === "api" && (
        <Folha titulo="Ligar outros programas" fechar={() => abrir("")}>
          <Chaves />
          <div className="linhas">
            <h3>Endereços</h3>
            <ul className="enderecos">
              {(
                [
                  ["GET", "/api/v1/status", "Como está o painel"],
                  ["GET", "/api/v1/grupos", "Números e grupos"],
                  ["POST", "/api/v1/ofertas", "Criar oferta"],
                  ["POST", "/api/v1/disparar", "Mandar nos grupos"],
                  ["GET e POST", "/api/v1/cupons", "Ver ou salvar cupom"],
                ] as const
              ).map(([metodo, caminho, faz]) => (
                <li key={caminho}>
                  <span>{faz}</span>
                  <code>{`${metodo} ${caminho}`}</code>
                </li>
              ))}
            </ul>
            <pre className="codigo">
              {`curl -X POST http://localhost:3000/api/v1/ofertas \\
  -H "Authorization: Bearer SUA_CHAVE" \\
  -H "Content-Type: application/json" \\
  -d '{"texto": "SSD 1TB R$ 349 https://www.amazon.com.br/dp/B0BBWH1R8H", "disparar": true}'`}
            </pre>
          </div>
        </Folha>
      )}
    </>
  );
}
