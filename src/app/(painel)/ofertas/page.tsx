import { TelaOfertas } from "@/components/ofertas/tela";
import { estadoDoPainel } from "@/lib/estado-painel";
import { exigirLogin } from "@/lib/exigir-login";
import { NICHOS } from "@/lib/nichos";

export const dynamic = "force-dynamic";

export default async function OfertasPage({ searchParams }: { searchParams: Promise<{ colar?: string | string[]; oferta?: string | string[] }> }) {
  await exigirLogin();
  const { colar, oferta } = await searchParams;
  const e = await estadoDoPainel();
  return (
    <TelaOfertas
      nichos={NICHOS.map((n) => ({ id: n.id, nome: n.nome }))}
      canais={e.canais}
      buscaAtivaInicial={e.buscaAtiva}
      colarInicial={(typeof colar === "string" ? colar : "").slice(0, 4000)}
      ofertaInicial={typeof oferta === "string" ? oferta.slice(0, 80) : ""}
    />
  );
}
