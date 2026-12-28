"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import { ComCaminho } from "@/components/ui/com-caminho";

export interface Assunto {
  id: string;
  nome: string;
  /** Como esta agora, numa linha. */
  agora?: ReactNode;
  icone?: LucideIcon;
  /** No lugar do icone: a foto do produto, o logo da loja. */
  figura?: ReactNode;
  /** Quantos precisam de atencao. */
  conta?: number;
}

/** O assunto aberto fica no endereco (#assunto): da para voltar com o botao do navegador e chegar direto por um link. "" = nenhum. */
export function useAssunto(): [string, (id: string) => void] {
  const [id, setId] = useState("");
  useEffect(() => {
    const ler = () => setId(decodeURIComponent(location.hash.slice(1)));
    ler();
    window.addEventListener("popstate", ler);
    window.addEventListener("hashchange", ler);
    return () => {
      window.removeEventListener("popstate", ler);
      window.removeEventListener("hashchange", ler);
    };
  }, []);
  return [
    id,
    (novo) => {
      window.history.pushState(null, "", novo ? `#${encodeURIComponent(novo)}` : location.pathname + location.search);
      setId(novo);
    },
  ];
}

/**
 * A caixa unica da tela: os assuntos na lista, um aberto do lado. No celular, um de cada vez.
 * `escolhido` e o que esta no endereco; `aberto`, o que aparece (sem escolha, o computador mostra o primeiro).
 */
export function Balcao({
  nome,
  assuntos,
  aberto,
  escolhido,
  abrir,
  titulo,
  topo,
  vazio,
  acoes,
  erro,
  largo,
  solto,
  children,
}: {
  nome: string;
  assuntos: Assunto[];
  aberto: string;
  escolhido: string;
  abrir: (id: string) => void;
  /** Quando o nome do assunto nao serve de titulo. */
  titulo?: string;
  /** Em cima da lista: busca, filtro, botao de novo. */
  topo?: ReactNode;
  /** Lista sem nada. */
  vazio?: ReactNode;
  /** Botoes a direita do titulo. */
  acoes?: ReactNode;
  erro?: string;
  /** Conteudo que usa a largura toda, como tabela e grafico. */
  largo?: boolean;
  /** O conteudo cuida da propria rolagem. */
  solto?: boolean;
  children: ReactNode;
}) {
  const cabeca = titulo ?? assuntos.find((a) => a.id === aberto)?.nome ?? "";
  return (
    <div className={escolhido ? "is-aberta" : undefined}>
      <div className="balcao">
        <nav className="balcao-lista" aria-label={nome}>
          {topo && <div className="balcao-topo">{topo}</div>}
          <div className="balcao-itens">
            {assuntos.map(({ id, icone: Icone, ...a }) => (
              <button key={id} type="button" aria-current={aberto === id || undefined} onClick={() => abrir(id)}>
                {a.figura ?? (
                  <i>{Icone && <Icone className="h-5 w-5" aria-hidden />}</i>
                )}
                <span className="balcao-diz">
                  <b>{a.nome}</b>
                  {a.agora && <em>{a.agora}</em>}
                </span>
                {Boolean(a.conta) && <strong className="num">{a.conta}</strong>}
              </button>
            ))}
            {assuntos.length === 0 && vazio && <p className="balcao-vazio">{vazio}</p>}
          </div>
        </nav>
        <section className="balcao-aberta" aria-label={cabeca || nome}>
          <header>
            <button type="button" className="balcao-volta" aria-label="Voltar" onClick={() => abrir("")}>
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h2>{cabeca}</h2>
            {acoes && <div className="balcao-acoes">{acoes}</div>}
          </header>
          {erro && (
            <p role="status" className="balcao-erro">
              {typeof erro === "string" ? <ComCaminho texto={erro} /> : erro}
            </p>
          )}
          {solto ? (
            children
          ) : (
            <div key={aberto} className={`balcao-corpo ${largo ? "is-largo" : ""}`}>
              {children}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
