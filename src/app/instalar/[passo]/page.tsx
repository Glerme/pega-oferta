import { redirect } from "next/navigation";
import { Passo, type PassoId } from "@/components/comeco/passo";
import { usuarioAtual } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function PassoDaInstalacao({ params }: { params: Promise<{ passo: string }> }) {
  if (!(await usuarioAtual())) redirect("/instalar");
  const { passo } = await params;
  if (!["whatsapp", "afiliados", "fontes", "pronto"].includes(passo)) redirect("/instalar/whatsapp");
  return <Passo key={passo} passo={passo as PassoId} />;
}
