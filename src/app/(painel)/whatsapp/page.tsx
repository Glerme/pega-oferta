import { PaginaFunil } from "@/components/funil/pagina";
import { exigirLogin } from "@/lib/exigir-login";

export const dynamic = "force-dynamic";

export default async function Page() {
  await exigirLogin();
  return <PaginaFunil canal="whatsapp" />;
}
