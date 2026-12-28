import { TelaTelegram } from "@/components/telegram/tela";
import { exigirLogin } from "@/lib/exigir-login";

export const dynamic = "force-dynamic";

export default async function PaginaCanaisDoTelegram() {
  await exigirLogin();
  return <TelaTelegram />;
}
