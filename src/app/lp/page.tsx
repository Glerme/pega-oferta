import { redirect } from "next/navigation";
import { getLandingAtiva, renderLanding } from "@/lib/landing";

export const dynamic = "force-dynamic";

export default function LandingPublica() {
  const landing = getLandingAtiva();
  if (!landing) redirect("/vitrine");
  return <div dangerouslySetInnerHTML={{ __html: renderLanding(landing.html, landing) }} />;
}
