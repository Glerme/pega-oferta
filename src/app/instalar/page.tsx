import { redirect } from "next/navigation";
import { CriarConta } from "@/components/comeco/conta";
import { Esteira, Moldura, PASSOS } from "@/components/comeco/moldura";
import { estaInstalado, usuarioAtual } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Instalar() {
  if (estaInstalado()) redirect((await usuarioAtual()) ? "/instalar/whatsapp" : "/entrar");
  return (
    <Moldura esteira={<Esteira passos={PASSOS.map((p) => p.nome)} atual={0} />} sair={<a href="/">Pular por agora</a>}>
      <CriarConta />
    </Moldura>
  );
}
