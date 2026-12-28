import { LandingPainel } from "@/components/landing-painel";
import { exigirLogin } from "@/lib/exigir-login";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  await exigirLogin();
  return <LandingPainel />;
}
