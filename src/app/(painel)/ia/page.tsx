import { TelaIa } from "@/components/ia/tela";
import { exigirLogin } from "@/lib/exigir-login";

export const dynamic = "force-dynamic";

export default async function PaginaIa() {
  await exigirLogin();
  return <TelaIa />;
}
