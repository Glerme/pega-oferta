"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Facebook, Linkedin } from "lucide-react";

export type Posicao = "esquerda" | "centro" | "direita";
export type Layout = "achado" | "cartao" | "vitrine" | "etiqueta";

export interface Modelo {
  layout: Layout;
  tema: "claro" | "escuro";
  cor: string;
  logo: string;
  logo_posicao: Posicao;
  logo_altura: number;
  arroba: string;
  nome_perfil: string;
  chamada: string;
  subchamada: string;
}

export interface Canal {
  id: string;
  nome: string;
  rede: string;
  tipo: string;
  avatar: string;
  conta_id: string;
  suportado: boolean;
  so_lembrete: boolean;
  bloqueado: boolean;
}

export interface Destino {
  canal_id: string;
  jid: string;
  nome: string;
  rede: string;
  automatico: boolean;
  intervalo_min: number;
  hoje: number;
  erros_hoje: number;
  ultimo: string | null;
  fila: number;
}

export interface Conta {
  id: string;
  nome: string;
  chave: string;
  criado_em: string;
  canais: number;
  erro: string;
}

export interface Exemplo {
  id: string;
  titulo: string;
  loja: string;
  preco: number;
  desconto_pct: number | null;
  cupom: string;
  url_afiliado: string;
  imagem_url: string;
  mensagem: string;
}

export interface Estado {
  configurado: boolean;
  contas: Conta[];
  canais: Canal[];
  destinos: Destino[];
  resumo: { hoje: number; erros_24h: number; total: number };
  exemplos: Exemplo[];
  modelo: Modelo;
  modo_teste: boolean;
}

export type Acao = (nome: string, corpo: Record<string, unknown>, sucesso: string) => Promise<boolean>;

/** Cara de cada rede: cor da marca, simbolo e o que o pega publica la. */
export const REDES: Record<string, { nome: string; formato: string; fundo: string; simbolo: ReactNode }> = {
  instagram: {
    nome: "Instagram",
    formato: "Story com a arte",
    fundo: "#d62976",
    simbolo: (
      <svg viewBox="0 0 24 24" className="h-[55%] w-[55%]" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
      </svg>
    ),
  },
  twitter: { nome: "X", formato: "Post com foto e link", fundo: "#0f0f0f", simbolo: <span className="font-black">𝕏</span> },
  threads: { nome: "Threads", formato: "Post com foto e link", fundo: "#0f0f0f", simbolo: <span className="font-black">@</span> },
  bluesky: {
    nome: "Bluesky",
    formato: "Post com foto e link",
    fundo: "#1185fe",
    simbolo: (
      <svg viewBox="0 0 24 24" className="h-[55%] w-[55%]" fill="currentColor" aria-hidden>
        <path d="M6.3 3.8C8.6 5.5 11.1 9 12 10.9c.9-1.9 3.4-5.4 5.7-7.1 1.7-1.2 4.3-2.2 4.3.8 0 .6-.3 5-.5 5.7-.7 2.5-3.2 3.1-5.5 2.7 4 .7 5 2.9 2.8 5.2-4.2 4.3-6-1.1-6.5-2.5l-.3-.8-.3.8c-.5 1.4-2.3 6.8-6.5 2.5-2.2-2.3-1.2-4.5 2.8-5.2-2.3.4-4.8-.2-5.5-2.7C2.3 9.6 2 5.2 2 4.6c0-3 2.6-2 4.3-.8z" />
      </svg>
    ),
  },
  mastodon: { nome: "Mastodon", formato: "Post com foto e link", fundo: "#6364ff", simbolo: <span className="font-black">M</span> },
  facebook: { nome: "Facebook", formato: "Post na página", fundo: "#1877f2", simbolo: <Facebook className="h-[55%] w-[55%]" /> },
  linkedin: { nome: "LinkedIn", formato: "Post com foto e link", fundo: "#0a66c2", simbolo: <Linkedin className="h-[55%] w-[55%]" /> },
};

export const botao =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta transition hover:bg-rebaixo active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";
export const botaoForte =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-acao px-3 text-xs font-semibold text-acao-texto transition hover:bg-acao-forte active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

/** Simbolo da rede. Com a foto do perfil (quando o Buffer manda), a rede vira um selinho no canto. */
export function SeloRede({ rede, avatar = "", tamanho = 36 }: { rede: string; avatar?: string; tamanho?: number }) {
  const r = REDES[rede];
  const fonte = Math.round(tamanho * 0.45);
  if (avatar) {
    const mini = Math.max(14, Math.round(tamanho * 0.42));
    return (
      <span className="relative shrink-0" style={{ width: tamanho, height: tamanho }}>
        <img src={avatar} alt="" className="h-full w-full rounded-full bg-rebaixo object-cover" loading="lazy" />
        <span
          className="absolute -bottom-0.5 -right-0.5 grid place-items-center rounded-full text-white ring-2 ring-superficie"
          style={{ width: mini, height: mini, background: r?.fundo || "#57524b", fontSize: Math.round(mini * 0.5) }}
        >
          {r?.simbolo}
        </span>
      </span>
    );
  }
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full text-white"
      style={{ width: tamanho, height: tamanho, background: r?.fundo || "#57524b", fontSize: fonte }}
      aria-label={r?.nome || rede}
    >
      {r?.simbolo || <span className="font-bold">{rede.slice(0, 1).toUpperCase()}</span>}
    </span>
  );
}

/** Nome da rede para a tela (as que o pega nao conhece saem com a primeira letra maiuscula). */
export function nomeRede(rede: string) {
  return REDES[rede]?.nome || rede.charAt(0).toUpperCase() + rede.slice(1);
}

/** Select pequeno para dentro de linhas de lista (o .campo e alto demais ali). */
export const seletorPequeno =
  "h-8 w-full rounded-[9px] border border-linha-forte bg-superficie px-2 text-xs text-tinta outline-none transition focus:border-fogo";

export function quando(iso: string | null) {
  if (!iso) return "—";
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function reais(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function Interruptor({
  ligado,
  onChange,
  rotulo,
  desativado,
}: {
  ligado: boolean;
  onChange: (v: boolean) => void;
  rotulo: string;
  desativado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={desativado}
      onClick={() => onChange(!ligado)}
      className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${ligado ? "bg-ok" : "bg-linha-forte"}`}
    >
      <span
        className={`absolute left-0 top-[3px] h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${ligado ? "translate-x-[19px]" : "translate-x-[3px]"}`}
      />
    </button>
  );
}

/** Segmentos com contagem (filtros de status). */
export function Segmentos<T extends string>({
  valor,
  opcoes,
  onChange,
  rotulo,
}: {
  valor: T;
  opcoes: Array<{ id: T; nome: string; n?: number }>;
  onChange: (v: T) => void;
  rotulo: string;
}) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="inline-flex flex-wrap gap-1 rounded-[12px] bg-rebaixo p-1">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={valor === o.id}
          onClick={() => onChange(o.id)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-[9px] px-3 text-xs font-semibold transition ${
            valor === o.id ? "bg-superficie text-tinta shadow-sm" : "text-tinta-3 hover:text-tinta"
          }`}
        >
          {o.nome}
          {o.n !== undefined && <span className="num text-tinta-3">{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

export function Paginacao({ pagina, paginas, onChange, total, rotulo }: { pagina: number; paginas: number; onChange: (p: number) => void; total: number; rotulo: string }) {
  if (paginas <= 1) return <p className="px-5 py-3 text-xs text-tinta-3">{`${total} ${rotulo}`}</p>;
  // Primeira, ultima e as vizinhas da atual
  const numeros = Array.from(new Set([1, pagina - 1, pagina, pagina + 1, paginas]))
    .filter((n) => n >= 1 && n <= paginas)
    .sort((a, b) => a - b);
  return (
    <nav aria-label="Páginas" className="flex items-center justify-between gap-3 px-5 py-3">
      <span className="num text-xs text-tinta-3">{`${total} ${rotulo}`}</span>
      <span className="flex items-center gap-1">
        <button type="button" className={`${botao} w-9 px-0`} disabled={pagina <= 1} onClick={() => onChange(pagina - 1)} aria-label="Página anterior">
          <ChevronLeft className="h-4 w-4" />
        </button>
        {numeros.map((n, i) => (
          <span key={n} className="flex items-center gap-1">
            {i > 0 && n - numeros[i - 1] > 1 && <span className="px-1 text-xs text-tinta-3">…</span>}
            <button
              type="button"
              onClick={() => onChange(n)}
              aria-current={n === pagina ? "page" : undefined}
              className={`num h-9 min-w-9 rounded-[10px] px-2 text-xs font-semibold transition ${
                n === pagina ? "bg-acao text-acao-texto" : "text-tinta-2 hover:bg-rebaixo"
              }`}
            >
              {n}
            </button>
          </span>
        ))}
        <button type="button" className={`${botao} w-9 px-0`} disabled={pagina >= paginas} onClick={() => onChange(pagina + 1)} aria-label="Próxima página">
          <ChevronRight className="h-4 w-4" />
        </button>
      </span>
    </nav>
  );
}

export function Vazio({ titulo, texto, acao }: { titulo: string; texto: string; acao?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <h3 className="text-base font-bold text-tinta">{titulo}</h3>
      <p className="mt-1 max-w-sm text-sm text-tinta-3">{texto}</p>
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
