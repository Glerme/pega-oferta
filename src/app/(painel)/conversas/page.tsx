import { TelaConversas } from "@/components/conversas/tela";
import { estadoDoPainel } from "@/lib/estado-painel";
import { exigirLogin } from "@/lib/exigir-login";
import { iaLigada } from "@/lib/ia/config";

export const dynamic = "force-dynamic";

export default async function PaginaConversas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirLogin();
  const p = await searchParams;
  const um = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 120) : "");
  const { whatsapp } = await estadoDoPainel();
  return <TelaConversas inicial={um(p.id)} telefone={um(p.telefone)} nome={um(p.nome)} whatsapp={whatsapp.conectado} ia={iaLigada()} />;
}
