import { redirect } from "next/navigation";
import { Entrar } from "@/components/comeco/entrar";
import { Moldura } from "@/components/comeco/moldura";
import { estaInstalado, usuarioAtual } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function PaginaEntrar() {
  if (!estaInstalado()) redirect("/instalar");
  if (await usuarioAtual()) redirect("/");
  return (
    <Moldura>
      <Entrar />
    </Moldura>
  );
}
