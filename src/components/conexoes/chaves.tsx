"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { pedir } from "@/components/funil/comum";
import type { listarTokensApi, Nivel } from "@/lib/api-tokens";
import { ComCaminho } from "@/components/ui/com-caminho";

const NIVEIS: Array<{ id: Nivel; nome: string; faz: string }> = [
  { id: "ler", nome: "Só ver", faz: "Vê ofertas, notas, filas e vendas. Não muda nada." },
  { id: "fila", nome: "Mexer na fila", faz: "Também cola ofertas, põe e tira da fila e segura os envios." },
  { id: "enviar", nome: "Enviar", faz: "Também posta na hora, dentro do seu horário e dos seus limites." },
];
const PROGRAMAS = [
  { id: "claude", nome: "Claude", onde: "Cole no terminal:", texto: (u: string, k: string) => `claude mcp add --transport http pega-oferta ${u} --header "Authorization: Bearer ${k}"` },
  { id: "chatgpt", nome: "ChatGPT", onde: "Cole no fim do arquivo ~/.codex/config.toml. Vale para o app do ChatGPT e para o Codex:", texto: (u: string, k: string) => `[mcp_servers.pega-oferta]\nurl = "${u}"\nhttp_headers = { Authorization = "Bearer ${k}" }` },
  { id: "grok", nome: "Grok", onde: "Cole no terminal:", texto: (u: string, k: string) => `grok mcp add --transport http pega-oferta ${u} --header "Authorization: Bearer ${k}"` },
  { id: "outro", nome: "Outro", onde: "Programa que aceita MCP por HTTP usa este endereço e esta chave:", texto: (u: string, k: string) => `${u}\nAuthorization: Bearer ${k}` },
] as const;

type Chave = ReturnType<typeof listarTokensApi>[number];

/** Chaves para outros programas: o que cada uma pode e como ligar. */
export function Chaves() {
  const [chaves, setChaves] = useState<Chave[]>([]);
  const [nome, setNome] = useState("");
  const [nivel, setNivel] = useState<Nivel>("ler");
  const [nova, setNova] = useState("");
  const [programa, setPrograma] = useState<(typeof PROGRAMAS)[number]["id"]>("claude");
  const [indo, setIndo] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const r = await pedir("/api/tokens", "GET");
    if (Array.isArray(r.tokens)) setChaves(r.tokens as Chave[]);
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function gerar(e: React.FormEvent) {
    e.preventDefault();
    setIndo(true);
    setErro("");
    const r = await pedir("/api/tokens", "POST", { nome, nivel });
    setIndo(false);
    if (r.erro) return setErro(String(r.erro));
    setNova((r.token as { token: string }).token);
    setNome("");
    carregar();
  }
  async function apagar(id: string) {
    const r = await pedir(`/api/tokens?id=${encodeURIComponent(id)}`, "DELETE");
    if (r.erro) setErro(String(r.erro));
    carregar();
  }
  function copiar(texto: string) {
    navigator.clipboard.writeText(texto).then(
      () => {
        setCopiado(true);
        window.setTimeout(() => setCopiado(false), 2000);
      },
      () => setErro("Não consegui copiar. Selecione o texto e copie.")
    );
  }

  const p = PROGRAMAS.find((x) => x.id === programa)!;
  const comando = p.texto(`${window.location.origin}/api/mcp`, nova || "SUA_CHAVE");
  return (
    <div className="linhas chaves">
      <form onSubmit={gerar}>
        <div className="troca" role="radiogroup" aria-label="O que a chave pode">
          {NIVEIS.map((n) => (
            <button key={n.id} type="button" role="radio" aria-checked={nivel === n.id} onClick={() => setNivel(n.id)}>
              {n.nome}
            </button>
          ))}
        </div>
        <p className="cr-faz">{NIVEIS.find((n) => n.id === nivel)!.faz}</p>
        <div className="lado">
          <input value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} placeholder="Nome, como Claude" aria-label="Nome da chave" className="campo is-inteiro" />
          <button type="submit" disabled={indo} className="fn-bot is-forte">
            {indo ? "Gerando" : "Gerar chave"}
          </button>
        </div>
      </form>
      {erro && <p className="balcao-erro"><ComCaminho texto={erro} /></p>}

      <h3>Ligar em</h3>
      <div className="troca" role="radiogroup" aria-label="Programa">
        {PROGRAMAS.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={programa === x.id} onClick={() => setPrograma(x.id)}>
            {x.nome}
          </button>
        ))}
      </div>
      <p className="cr-faz">{p.onde}</p>
      <pre className="codigo is-quebra">{comando}</pre>
      {nova ? (
        <>
          <button type="button" onClick={() => copiar(comando)} className="fn-bot is-forte">
            {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado ? "Copiado" : "Copiar"}
          </button>
          <p className="cr-faz">Copie agora: a chave não aparece inteira de novo.</p>
        </>
      ) : (
        <p className="cr-faz">Gere uma chave e ela entra no lugar de SUA_CHAVE.</p>
      )}

      {chaves.length > 0 && (
        <>
          <h3>Suas chaves</h3>
          <ul>
            {chaves.map((t) => (
              <li key={t.id}>
                <span>
                  <b>{t.nome}</b>
                  <small>{`${NIVEIS.find((n) => n.id === t.nivel)!.nome}, ${t.prefixo}, ${t.ultimo_uso ? `usada em ${new Date(t.ultimo_uso).toLocaleString("pt-BR")}` : "nunca usada"}`}</small>
                </span>
                <span className="linhas-fim">
                  <button type="button" onClick={() => apagar(t.id)} className="is-perigo">
                    Apagar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
