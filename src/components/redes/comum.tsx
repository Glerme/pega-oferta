"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Facebook, Linkedin } from "lucide-react";

export type Posicao = "esquerda" | "centro" | "direita";
export type Layout = "cartao" | "vitrine" | "etiqueta" | "achado";

export const botao = "fn-bot";
export const botaoForte = "fn-bot is-forte";

export interface Modelo {
  layout: Layout;
  tema: "claro" | "escuro";
  cor: string;
  logo: string;
  logo_posicao: Posicao;
  logo_altura: number;
  nome_perfil?: string;
  arroba: string;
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

export function Paginacao({ pagina, paginas, onChange, total, rotulo }: { pagina: number; paginas: number; onChange: (p: number) => void; total: number; rotulo: string }) {
  return (
    <nav aria-label="Páginas" className="num paginas">
      {paginas > 1 && (
        <button type="button" className="fn-bot is-icone" disabled={pagina <= 1} onClick={() => onChange(pagina - 1)} aria-label="Página anterior">
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}
      {`${total} ${rotulo}${paginas > 1 ? `, página ${pagina} de ${paginas}` : ""}`}
      {paginas > 1 && (
        <button type="button" className="fn-bot is-icone" disabled={pagina >= paginas} onClick={() => onChange(pagina + 1)} aria-label="Próxima página">
          <ChevronRight className="h-4 w-4" />
        </button>
      )}
    </nav>
  );
}

/** Troca a oferta que serve de exemplo. */
export function TrocarExemplo({ exemplos, indice, trocar }: { exemplos: Exemplo[]; indice: number; trocar: (i: number) => void }) {
  const e = exemplos[indice];
  return (
    <div className="exemplo">
      <button type="button" className="fn-bot is-icone" disabled={indice <= 0} onClick={() => trocar(indice - 1)} aria-label="Oferta anterior">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span>
        <b>{e?.titulo || "Oferta de exemplo"}</b>
        {e && <small className="num">{reais(e.preco)}</small>}
      </span>
      <button type="button" className="fn-bot is-icone" disabled={indice >= exemplos.length - 1} onClick={() => trocar(indice + 1)} aria-label="Próxima oferta">
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
