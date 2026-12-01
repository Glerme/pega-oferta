import type { Metadata } from "next";
import Link from "next/link";
import { getConfigOperacao, getDb, type Oferta } from "@/lib/db";
import { getDestino, getLandingAtiva, PROMO_NINJA_WHATSAPP_PADRAO } from "@/lib/landing";
import { formatarMoeda, NOMES_LOJAS, type LojaDetectada } from "@/lib/afiliado";
import { limparTituloOferta } from "@/lib/mensagem-oferta";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Promo Ninja [Geral] — Grupo Gratuito de Ofertas",
  description:
    "Ofertas rápidas. Economia sempre. Entre no grupo gratuito do Promo Ninja no WhatsApp para receber quedas reais da Amazon, Mercado Livre e Shopee.",
  icons: {
    icon: "/logos/promo-ninja.webp",
  },
  openGraph: {
    title: "Promo Ninja [Geral] — Grupo Gratuito de Ofertas",
    description:
      "Quedas reais na Amazon e no Mercado Livre direto no WhatsApp. 100% gratuito.",
    images: ["/logos/promo-ninja.png"],
    locale: "pt_BR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Promo Ninja [Geral] — Grupo Gratuito de Ofertas",
    description:
      "Quedas reais na Amazon e no Mercado Livre direto no WhatsApp. 100% gratuito.",
    images: ["/logos/promo-ninja.png"],
  },
};

type OfertaResumo = {
  id: string;
  nome: string;
  loja: string;
  descontoPct: number | null;
  precoAntigo: number | null;
  preco: number;
};

const EXEMPLOS_FALLBACK: OfertaResumo[] = [
  {
    id: "ex-1",
    nome: "Interruptor Wi-Fi 3 Botões Alexa",
    loja: "MERCADO LIVRE",
    descontoPct: 67,
    precoAntigo: 150,
    preco: 50,
  },
  {
    id: "ex-2",
    nome: "Kit 10 Cuecas Boxer Lupo Algodão",
    loja: "MERCADO LIVRE",
    descontoPct: 66,
    precoAntigo: 399,
    preco: 134,
  },
  {
    id: "ex-3",
    nome: "Kit Eudora Siàge Shampoo + Cond.",
    loja: "AMAZON",
    descontoPct: 48,
    precoAntigo: 89,
    preco: 46.49,
  },
];

function lerOfertasRecentes(): { itens: OfertaResumo[]; reais: boolean } {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM ofertas
         WHERE status = 'enviada' AND exemplo = 0 AND preco > 0
         ORDER BY COALESCE(enviada_em, criado_em) DESC
         LIMIT 3`
      )
      .all() as unknown as Oferta[];

    if (rows.length > 0) {
      return {
        reais: true,
        itens: rows.map((o) => {
          const lojaNome =
            NOMES_LOJAS[(o.loja as LojaDetectada) || "outra"] || o.loja || "Loja";
          const nomeLimpo = limparTituloOferta(o.nome_produto || o.titulo) || o.titulo;
          const desconto =
            o.desconto_pct && o.desconto_pct > 0
              ? Math.round(o.desconto_pct)
              : o.preco_antigo && o.preco_antigo > o.preco
                ? Math.round(((o.preco_antigo - o.preco) / o.preco_antigo) * 100)
                : null;
          return {
            id: o.id,
            nome: nomeLimpo,
            loja: lojaNome.toUpperCase(),
            descontoPct: desconto && desconto > 0 ? desconto : null,
            precoAntigo:
              o.preco_antigo && o.preco_antigo > o.preco ? o.preco_antigo : null,
            preco: o.preco,
          };
        }),
      };
    }
  } catch {
    // Fallback seguro caso o banco ainda não esteja populado
  }
  return { itens: EXEMPLOS_FALLBACK, reais: false };
}

function resolverCtaHref(params: {
  campanha?: string;
  c?: string;
  utm_source?: string;
}): string {
  const slug = (params.campanha || params.c || "").trim();
  const utm = (params.utm_source || "").trim().slice(0, 40);

  if (slug && /^[a-zA-Z0-9_-]{1,64}$/.test(slug)) {
    const qs = utm ? `?utm_source=${encodeURIComponent(utm)}` : "";
    return `/entrar/${encodeURIComponent(slug)}${qs}`;
  }

  try {
    const landingAtiva = getLandingAtiva();
    if (landingAtiva?.whatsapp_ativo && getDestino(landingAtiva, "whatsapp")) {
      const qs = utm ? `?utm_source=${encodeURIComponent(utm)}` : "";
      return `/lp/ir/whatsapp${qs}`;
    }
  } catch {
    // Fallback direto para o convite oficial do grupo
  }

  return PROMO_NINJA_WHATSAPP_PADRAO;
}

export default async function GrupoPage({
  searchParams,
}: {
  searchParams: Promise<{ campanha?: string; c?: string; utm_source?: string }>;
}) {
  const params = await searchParams;
  const config = getConfigOperacao();

  const nomeMarca = config.nome_vitrine?.trim() || "Promo Ninja";
  const tituloGrupo = nomeMarca.includes("[") ? nomeMarca : `${nomeMarca} [Geral]`;
  const arroba = config.arroba_marca?.trim() || "@promoninja";
  const subtitulo = config.subtitulo_vitrine?.trim() || "Ofertas rápidas. Economia sempre.";
  const logoSrc = config.logo_data_url || "/logos/promo-ninja.webp";

  const ctaHref = resolverCtaHref(params);
  const { itens: ofertas, reais } = lerOfertasRecentes();

  return (
    <div
      className="flex min-h-dvh items-center justify-center px-4 py-5 text-[#eceef2]"
      style={{
        backgroundColor: "#0d0f12",
        backgroundImage:
          "repeating-linear-gradient(135deg, rgba(255,255,255,0.025) 0 1px, transparent 1px 20px)",
      }}
    >
      <main className="w-full max-w-[420px] rounded-[24px] border border-[#262b33] bg-[#15181d] px-[22px] py-[26px] shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
        <div className="mb-[18px] flex items-center gap-3.5">
          <img
            src={logoSrc}
            alt={nomeMarca}
            width={60}
            height={60}
            className="h-[60px] w-[60px] shrink-0 rounded-[15px] border border-[#303642] bg-[#07080a] object-cover"
          />
          <div className="min-w-0">
            <span className="block text-[11.5px] font-bold uppercase tracking-[0.04em] text-[#4ade80]">
              Grupo Oficial · 100% Gratuito
            </span>
            <strong className="block truncate text-[19px] font-extrabold leading-tight text-[#eceef2]">
              {tituloGrupo}
            </strong>
            <small className="block truncate font-mono text-[12px] text-[#939ba8]">
              {arroba} · {subtitulo}
            </small>
          </div>
        </div>

        <h1 className="mb-2.5 text-[24px] font-extrabold leading-[1.2] tracking-[-0.02em] text-[#eceef2]">
          Quedas reais na Amazon e no Mercado Livre direto no WhatsApp.
        </h1>
        <p className="mb-[18px] text-[14.5px] leading-[1.45] text-[#939ba8]">
          Entre de graça para receber ofertas verificadas e cupons ativos antes de esgotarem.
        </p>

        <a
          href={ctaHref}
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2.5 rounded-[14px] bg-[#22c55e] px-[18px] py-4 text-[16.5px] font-extrabold text-[#08110b] transition duration-150 hover:brightness-105 active:translate-y-[-1px]"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
            className="shrink-0"
          >
            <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.82 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.83-.11-.42-.13-.96-.31-1.66-.61-2.92-1.26-4.83-4.21-4.97-4.4-.15-.2-1.19-1.58-1.19-3.02 0-1.43.75-2.14 1.02-2.43.27-.29.59-.36.79-.36.2 0 .4.01.57.01.18.01.43-.07.67.51.25.6.84 2.06.91 2.21.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.35 1.46.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.15.27.1 1.71.81 2 .95.29.15.49.22.56.34.07.12.07.7-.17 1.38z" />
          </svg>
          Entrar no Grupo do WhatsApp
        </a>

        <ul className="my-[18px] grid gap-2 text-[13.5px] leading-[1.45] text-[#cfd5df]">
          <li className="flex gap-2">
            <span className="font-extrabold text-[#4ade80]">✓</span>
            <span>Grupo fechado: só os admins postam ofertas (zero conversa paralela)</span>
          </li>
          <li className="flex gap-2">
            <span className="font-extrabold text-[#4ade80]">✓</span>
            <span>Só links oficiais de lojas confiáveis com preço conferido</span>
          </li>
          <li className="flex gap-2">
            <span className="font-extrabold text-[#4ade80]">✓</span>
            <span>100% gratuito — saia quando quiser</span>
          </li>
        </ul>

        <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#939ba8]">
          {reais
            ? "Ofertas reais que saíram no grupo"
            : "Exemplos de ofertas que saem no grupo"}
        </p>

        <div className="grid gap-2">
          {ofertas.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2.5 rounded-[12px] border border-[#20252d] bg-[#101317] px-3 py-2.5 text-[13px]"
            >
              <div className="min-w-0">
                <div className="line-clamp-2 font-semibold leading-snug text-[#eceef2]">
                  {item.nome}
                </div>
                <span className="mt-1 inline-block rounded-full bg-[#18203a] px-2 py-0.5 font-mono text-[10.5px] text-[#8ea6ff]">
                  {item.loja}
                  {item.descontoPct ? ` · -${item.descontoPct}%` : ""}
                </span>
              </div>
              <div className="shrink-0 text-right">
                {item.precoAntigo && (
                  <s className="block text-[11.5px] text-[#939ba8]">
                    {formatarMoeda(item.precoAntigo)}
                  </s>
                )}
                <strong className="text-[15px] font-extrabold text-[#4ade80]">
                  {formatarMoeda(item.preco)}
                </strong>
              </div>
            </div>
          ))}
        </div>

        <footer className="mt-4 text-center text-[12px] text-[#939ba8]">
          <p>Ao tocar no botão, o convite abre direto no seu WhatsApp.</p>
          <p className="mt-1.5">
            <Link
              href="/vitrine"
              className="text-[#cbd5e1] underline underline-offset-2 hover:text-white"
            >
              Ver vitrine de ofertas
            </Link>
          </p>
        </footer>
      </main>
    </div>
  );
}
