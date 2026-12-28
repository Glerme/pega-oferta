import { BarraTopo } from "@/components/layout/barra-topo";
import { Sidebar } from "@/components/layout/sidebar";
import { enderecoDaLogo } from "@/lib/db";
import { estadoDoPainel } from "@/lib/estado-painel";
import { exigirLogin } from "@/lib/exigir-login";
import pacote from "../../../package.json";

export const dynamic = "force-dynamic";

export default async function PainelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await exigirLogin();
  const e = await estadoDoPainel();

  return (
    <div className="min-h-[100svh]">
      <Sidebar
        operacao={e.config.nome_vitrine}
        logoUrl={enderecoDaLogo(e.config.logo_data_url)}
        whatsapp={e.whatsapp}
        canais={e.canais}
        pedidos={e.pedidos}
        precos={e.precos}
        duvidosas={e.duvidosas}
        conversas={e.conversas}
        quebraLigada={e.quebraLigada}
        conversasLigadas={Boolean(e.conversasLigadas)}
        iaLigada={e.iaLigada}
        modoTeste={e.config.modo_teste}
        versao={pacote.version}
      />
      <div className="conteudo-painel flex min-h-[100svh] flex-col">
        <main className="pagina-entra mx-auto w-full flex-1 max-w-[1280px] px-4 pb-16 pt-5 sm:px-8 sm:pt-7">
          <BarraTopo />
          {children}
        </main>
      </div>
    </div>
  );
}
