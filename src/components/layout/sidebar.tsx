"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Menu as MenuIcon, Moon, PanelLeftClose, Pin, Sun } from "lucide-react";
import { AvatarLogo } from "@/components/ui/avatar-logo";
import { RoboMenu } from "./robo-menu";
import { aplicarTema, useTema } from "./tema";
import { CANAIS, type Canal } from "@/lib/canais";
import { MENU, RODAPE, telaDe, type Tela } from "./telas";

interface SidebarProps {
  operacao: string;
  logoUrl: string;
  whatsapp: { conectado: boolean; numero: string };
  canais: Record<Canal, boolean>;
  pedidos: number;
  precos: number;
  duvidosas: number;
  conversas: number;
  quebraLigada: boolean;
  conversasLigadas: boolean;
  iaLigada: boolean;
  modoTeste: boolean;
  versao: string;
}

function formatarNumero(num: string): string {
  const d = num.replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) return `(${d.slice(2, 4)}) ${d.slice(4, -4)}-${d.slice(-4)}`;
  return d ? `+${d}` : "WhatsApp ligado";
}

function BotaoTema({ className }: { className: string }) {
  const escuro = useTema() === "escuro";
  return (
    <button
      type="button"
      onClick={() => aplicarTema(escuro ? "claro" : "escuro")}
      aria-label={escuro ? "Mudar para tema claro" : "Mudar para tema escuro"}
      title={escuro ? "Tema claro" : "Tema escuro"}
      className={className}
    >
      {escuro ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );
}

function Aba({
  tela,
  href = tela.href,
  atual,
  conta,
  desligado = false,
  modulo = false,
  aoEscolher,
}: {
  tela: Tela;
  href?: string;
  atual: boolean;
  conta: number;
  desligado?: boolean;
  modulo?: boolean;
  aoEscolher: () => void;
}) {
  const Icone = tela.icone;
  return (
    <Link href={href} aria-current={atual ? "page" : undefined} className={`mn-aba ${modulo ? "is-grupo" : ""}`} onClick={aoEscolher}>
      <i>
        <Icone className="h-[19px] w-[19px]" />
        {conta > 0 && <em aria-hidden />}
      </i>
      <span className="mn-nome">{tela.nome}</span>
      {desligado && !atual ? <span className="mn-desligado mn-nome">Desligado</span> : conta > 0 ? <b className="mn-nome">{conta}</b> : null}
    </Link>
  );
}

/** O menu nao recarrega ao trocar de tela: pergunta sozinho, so com a janela na frente. */
function useAoVivo(
  inicio: Pick<SidebarProps, "whatsapp" | "canais" | "conversas" | "quebraLigada" | "conversasLigadas" | "iaLigada" | "modoTeste">,
  caminho: string
) {
  const [vivo, setVivo] = useState(inicio);
  useEffect(() => {
    let fora = false;
    const ler = async () => {
      if (document.hidden) return;
      const r = await fetch("/api/menu").catch(() => null);
      const novo = r?.ok ? await r.json().catch(() => null) : null;
      if (!fora && novo?.whatsapp) setVivo(novo);
    };
    ler();
    const relogio = setInterval(ler, 10_000);
    document.addEventListener("visibilitychange", ler);
    return () => {
      fora = true;
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", ler);
    };
  }, [caminho]);
  return vivo;
}

/** Mesmo miolo no computador e no celular. `alternar` so existe onde da para recolher. */
function Miolo({
  operacao,
  logoUrl,
  whatsapp,
  canais,
  pedidos,
  precos,
  duvidosas,
  conversas,
  quebraLigada,
  conversasLigadas,
  iaLigada,
  modoTeste,
  versao,
  caminho,
  solto = false,
  aVista = true,
  alternar,
  abrirMenu,
  aoEscolher,
}: SidebarProps & { caminho: string; solto?: boolean; aVista?: boolean; alternar?: () => void; abrirMenu?: () => void; aoEscolher: () => void }) {
  const router = useRouter();
  const aqui = telaDe(caminho)?.href;
  const doAtivo = MENU.find((g) => g.telas?.some((t) => t.href === aqui))?.nome;
  const [aberto, setAberto] = useState(doAtivo ?? "Ofertas");
  const contas: Record<string, number> = { "/crm": pedidos, "/monitor": precos, "/quebra": duvidosas, "/conversas": conversas };
  const desligados: Record<string, boolean> = {
    "/quebra": !quebraLigada,
    "/conversas": !conversasLigadas,
    "/ia": !iaLigada,
  };

  // Entrou numa tela: o grupo dela abre
  useEffect(() => {
    if (doAtivo) setAberto(doAtivo);
  }, [caminho, doAtivo]);

  return (
    <nav className="mn-in" aria-label="Menu principal">
      <div className="mn-marca">
        <Link href="/" onClick={aoEscolher} title={`versão ${versao}`}>
          <span className="mn-logo">{logoUrl ? <img src={logoUrl} alt="" /> : <AvatarLogo size={36} />}</span>
          <strong className="mn-nome">{operacao || "pega-oferta"}</strong>
        </Link>
        {alternar && (
          <button type="button" className="mn-bot mn-nome" onClick={alternar} aria-label={solto ? "Deixar o menu sempre aberto" : "Recolher o menu"} title={solto ? "Deixar sempre aberto (⌘B)" : "Recolher (⌘B)"}>
            {solto ? <Pin className="h-[17px] w-[17px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
          </button>
        )}
      </div>

      <div className="mn-rola">
        <div className="mn-lista">
          <RoboMenu chave={`${caminho}|${aberto}`} />
          {MENU.map((g) => {
            const ligar = g.canal && !canais[g.canal] ? CANAIS.find((c) => c.id === g.canal)!.ligar : "";
            if (!g.telas || ligar) {
              return (
                <div key={g.nome} className="mn-grupo">
                  <Aba tela={g} href={ligar || g.href} atual={ligar ? doAtivo === g.nome : aqui === g.href} conta={0} desligado={Boolean(desligados[g.href])} modulo aoEscolher={aoEscolher} />
                </div>
              );
            }
            const on = aberto === g.nome;
            const pendentes = on ? 0 : g.telas.reduce((n, t) => n + (contas[t.href] || 0), 0);
            const Icone = g.icone;
            return (
              <div key={g.nome} className="mn-grupo">
                <button
                  type="button"
                  className="mn-aba is-grupo"
                  aria-expanded={on}
                  onClick={() => {
                    abrirMenu?.();
                    // Na faixa de icones o primeiro toque so abre o menu
                    if (on) return aVista ? setAberto("") : undefined;
                    setAberto(g.nome);
                    // Abrir uma parte ja mostra a primeira tela dela, menos quando voce ja esta la dentro
                    if (doAtivo !== g.nome) router.push(g.href);
                  }}
                >
                  <i>
                    <Icone className="h-[20px] w-[20px]" />
                    {pendentes > 0 && <em aria-hidden />}
                  </i>
                  <span className="mn-nome">{g.nome}</span>
                  {pendentes > 0 && <b className="mn-nome">{pendentes}</b>}
                  <ChevronDown className="mn-seta mn-nome h-4 w-4" aria-hidden />
                </button>
                <div className={`mn-ramo ${on ? "is-on" : ""}`} inert={!on}>
                  <div>
                    {g.telas.map((t) => (
                      <Aba key={t.href} tela={t} atual={aqui === t.href} conta={contas[t.href] || 0} desligado={Boolean(desligados[t.href])} aoEscolher={aoEscolher} />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mn-pe">
        <div className="mn-linha">
          <Link href="/conexoes" onClick={aoEscolher} className={`mn-zap ${whatsapp.conectado ? "is-on" : ""}`} title={whatsapp.conectado ? "WhatsApp ligado" : "WhatsApp desligado"}>
            <s aria-hidden />
            <span className="num mn-nome">{whatsapp.conectado ? formatarNumero(whatsapp.numero) : "WhatsApp desligado"}</span>
          </Link>
          {modoTeste && <span className="mn-simulacao mn-nome">Simulação</span>}
          <BotaoTema className="mn-bot mn-nome" />
        </div>
        <div className="mn-pes">
          {RODAPE.map((t) => {
            const Icone = t.icone;
            return (
              <Link key={t.href} href={t.href} target={t.href === "/vitrine" ? "_blank" : undefined} aria-current={aqui === t.href ? "page" : undefined} onClick={aoEscolher}>
                <Icone className="h-[17px] w-[17px] shrink-0" />
                <span className="mn-nome">{t.nome}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

/** Preso, fica aberto ao lado da tela. Solto, vira uma faixa de icones e abre por cima quando o mouse passa. */
export function Sidebar(daPagina: SidebarProps) {
  const caminho = usePathname();
  const props = { ...daPagina, ...useAoVivo(daPagina, caminho) };
  const [gaveta, setGaveta] = useState(false);
  const [solto, setSolto] = useState(false);
  const [sobre, setSobre] = useState(false);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Clicou numa tela com o menu solto: ele sai da frente ate o mouse sair e voltar. */
  const travado = useRef(false);

  useEffect(() => {
    setSolto(document.documentElement.dataset.menu === "recolhido");
    return () => clearTimeout(espera.current);
  }, []);
  useEffect(() => setGaveta(false), [caminho]);

  const alternar = useCallback(() => {
    const novo = document.documentElement.dataset.menu !== "recolhido";
    document.documentElement.dataset.menu = novo ? "recolhido" : "aberto";
    setSolto(novo);
    setSobre(false);
    try {
      localStorage.setItem("pega-oferta:menu", novo ? "recolhido" : "aberto");
    } catch {
      /* sem storage */
    }
  }, []);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        alternar();
      }
      if (e.key === "Escape") setGaveta(false);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [alternar]);

  const abrir = (v: boolean, ms: number) => {
    clearTimeout(espera.current);
    espera.current = setTimeout(() => setSobre(v), ms);
  };

  return (
    <>
      <aside
        className={`mn ${sobre ? "is-sobre" : ""}`}
        aria-label="Menu lateral"
        onPointerEnter={(e) => solto && e.pointerType !== "touch" && !travado.current && abrir(true, 90)}
        onPointerLeave={() => {
          travado.current = false;
          abrir(false, 220);
        }}
        onFocus={(e) => solto && e.target.matches(":focus-visible") && abrir(true, 0)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(":hover") && abrir(false, 80)}
      >
        <Miolo
          {...props}
          caminho={caminho}
          solto={solto}
          aVista={!solto || sobre}
          alternar={alternar}
          abrirMenu={() => solto && abrir(true, 0)}
          aoEscolher={() => {
            if (!solto) return;
            travado.current = true;
            abrir(false, 0);
          }}
        />
      </aside>

      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-linha bg-superficie px-4 lg:hidden">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <AvatarLogo size={30} className="shrink-0" />
          <span className="display truncate text-[17px] font-extrabold text-tinta">{props.operacao || "pega-oferta"}</span>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5">
          {props.modoTeste && <span className="mn-simulacao">Simulação</span>}
          <BotaoTema className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] text-tinta-2" />
          <button type="button" onClick={() => setGaveta(true)} aria-label="Abrir menu" aria-expanded={gaveta} className="grid h-10 w-10 place-items-center rounded-[11px] bg-rebaixo text-tinta">
            <MenuIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      {gaveta && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Fechar menu" onClick={() => setGaveta(false)} className="absolute inset-0 bg-black/45" />
          <aside aria-label="Menu" className="mn mn-gaveta">
            <Miolo {...props} caminho={caminho} aoEscolher={() => setGaveta(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
