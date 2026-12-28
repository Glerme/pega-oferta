import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Caixa, type TipoCaixa } from "@/components/galpao/caixas";
import { CenaViva } from "@/components/galpao/cena-viva";
import { Braco, CorpoRobo } from "@/components/galpao/robo";
import { AvatarLogo } from "@/components/ui/avatar-logo";

/** Os passos da primeira conta. O id e o endereco em /instalar. */
export const PASSOS = [
  { id: "conta", nome: "Sua conta" },
  { id: "whatsapp", nome: "WhatsApp" },
  { id: "afiliados", nome: "Afiliado" },
  { id: "fontes", nome: "Fontes" },
  { id: "pronto", nome: "Pronto" },
];

/** A esteira: o robo leva a caixa ate o passo de agora. */
export function Esteira({ passos, atual }: { passos: string[]; atual: number }) {
  const pc = (i: number) => (passos.length > 1 ? (i / (passos.length - 1)) * 100 : 0);
  return (
    <ol className="co-esteira" style={{ "--ate": `${pc(atual)}%`, "--de": `${pc(Math.max(0, atual - 1))}%` } as CSSProperties} aria-label="Passos">
      {passos.map((p, i) => (
        <li key={p} className={i < atual ? "is-feito" : ""} style={{ left: `${pc(i)}%` }} aria-current={i === atual ? "step" : undefined}>
          <span className="sr-only">{p}</span>
        </li>
      ))}
      <span key={atual} className="co-anda" aria-hidden>
        <svg viewBox="-34 -126 96 126">
          <CorpoRobo />
          <Caixa tipo="laranja" x={38} y={-32} />
          <Braco d="M18-46 26-34" mao={[27, -33]} />
        </svg>
      </span>
    </ol>
  );
}

/** Titulo que sobe palavra por palavra. */
export function Titulo({ children }: { children: string }) {
  return (
    <h1 className="co-titulo">
      {children.split(" ").map((p, i) => (
        <Fragment key={`${p}${i}`}>
          {i > 0 && " "}
          <span>
            <span style={{ "--i": i } as CSSProperties}>{p}</span>
          </span>
        </Fragment>
      ))}
    </h1>
  );
}

/** Etiquetas de preco voando: estouram de um ponto ou chovem na tela inteira. */
export function Etiquetas({ chuva = false }: { chuva?: boolean }) {
  return (
    <span className={chuva ? "co-chuva" : "co-estouro"} aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <i
          key={i}
          style={
            chuva
              ? ({ left: `${(i * 37 + 4) % 100}%`, "--g": `${((i * 83) % 540) - 270}deg`, "--t": `${20 + ((i * 7) % 22)}px`, animationDelay: `${(i * 131) % 800}ms` } as CSSProperties)
              : ({ "--a": `${(i * 360) / 28}deg`, "--d": `${110 + ((i * 53) % 130)}px`, "--g": `${((i * 97) % 540) - 270}deg`, "--t": `${13 + ((i * 5) % 13)}px` } as CSSProperties)
          }
        />
      ))}
    </span>
  );
}

const CARGA: TipoCaixa[] = ["papelao", "sacola", "alta", "laranja", "envelope", "papelao", "alta", "laranja", "papelao", "sacola"];

/** Um passo por tela, com a esteira em cima e o galpao trabalhando embaixo. */
export function Moldura({ esteira, sair, saindo = false, children }: { esteira?: ReactNode; sair?: ReactNode; saindo?: boolean; children: ReactNode }) {
  return (
    <main className="co">
      <header>
        <span className="co-marca">
          <AvatarLogo size={38} />
          <b>pega-oferta</b>
        </span>
        {esteira}
        <div>{sair}</div>
      </header>
      <section data-saindo={saindo || undefined}>{children}</section>
      <CenaViva className="co-chao">
        <div>
          {[0, 1].map((vez) => (
            <svg key={vez} viewBox="0 0 1200 56" preserveAspectRatio="xMinYMax meet">
              {CARGA.map((t, i) => (
                <Caixa key={i} tipo={t} x={60 + i * 120} y={56} />
              ))}
            </svg>
          ))}
        </div>
      </CenaViva>
    </main>
  );
}
