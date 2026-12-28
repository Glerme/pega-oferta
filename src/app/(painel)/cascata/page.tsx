import { TelaGrupos } from "@/components/central-grupos";
import { exigirLogin } from "@/lib/exigir-login";

export const dynamic = "force-dynamic";

export default async function PaginaGrupos() {
  await exigirLogin();
  return <TelaGrupos />;
}
