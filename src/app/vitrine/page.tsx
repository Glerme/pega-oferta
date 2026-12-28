import type { Metadata } from "next";
import { Vitrine } from "@/components/vitrine/vitrine";
import { formatarMoeda, NOMES_LOJAS, type LojaDetectada } from "@/lib/afiliado";
import { usuarioAtual } from "@/lib/auth";
import { enderecoDaLogo, getConfigOperacao, type Oferta } from "@/lib/db";
import { getDbV3, isMenorPrecoHistorico, type Cupom } from "@/lib/db-v3";
import { getDbQuebra } from "@/lib/quebra";
import { chaveDoProduto } from "@/lib/quebra-banco";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const c = getConfigOperacao();
  return { title: c.nome_vitrine || "Ofertas", description: c.subtitulo_vitrine };
}

export default async function PaginaVitrine() {
  const config = getConfigOperacao();
  const ofertas = getDbQuebra()
    .prepare(
      `SELECT o.*, (q.veredito = 'lixo' AND q.problema_link = 0) AS acabou FROM ofertas o LEFT JOIN quebra q ON q.oferta_id = o.id
       WHERE o.status = 'enviada' AND o.exemplo = 0 ORDER BY COALESCE(o.enviada_em, o.criado_em) DESC LIMIT 120`
    )
    .all() as unknown as Array<Oferta & { acabou: number | null }>;
  const cupons = getDbV3().prepare("SELECT * FROM cupons WHERE status IN ('ativo', 'acabando') ORDER BY criado_em DESC LIMIT 12").all() as unknown as Cupom[];

  return (
    <Vitrine
      nome={config.nome_vitrine || "Ofertas"}
      frase={config.subtitulo_vitrine}
      arroba={config.arroba_marca}
      logo={enderecoDaLogo(config.logo_data_url)}
      dono={Boolean(await usuarioAtual())}
      cupons={cupons.map(({ id, codigo, loja, descricao, status }) => ({ id, codigo, loja, descricao, status }))}
      ofertas={ofertas.map((o) => ({
        id: o.id,
        titulo: o.titulo,
        loja: o.loja,
        nomeLoja: NOMES_LOJAS[o.loja as LojaDetectada] || o.loja,
        foto: o.imagem_url,
        preco: o.preco > 0 ? formatarMoeda(o.preco) : "",
        antes: o.preco_antigo && o.preco_antigo > o.preco ? formatarMoeda(o.preco_antigo) : "",
        desconto: o.desconto_pct || 0,
        cupom: o.cupom,
        menor: isMenorPrecoHistorico(chaveDoProduto(o), o.preco),
        acabou: Boolean(o.acabou),
      }))}
    />
  );
}
