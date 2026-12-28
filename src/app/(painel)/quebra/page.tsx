import { TelaQuebra } from "@/components/quebra/tela";
import { exigirLogin } from "@/lib/exigir-login";

export const dynamic = "force-dynamic";

export default async function PaginaQuebra() {
  await exigirLogin();
  return <TelaQuebra />;
}
