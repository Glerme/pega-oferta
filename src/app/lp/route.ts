import { registrarVisitaLanding } from "@/lib/ad-analytics";
import { comMetaPixel, getLandingAtiva, renderLanding } from "@/lib/landing";
import { dimensoesUtm, parametrosUtm } from "@/lib/utm";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const utms = parametrosUtm(new URL(request.url).searchParams);
  if (request.method === "GET") registrarVisitaLanding(dimensoesUtm(utms));
  const landing = getLandingAtiva();
  if (!landing) return Response.redirect(new URL("/vitrine", process.env.NEXT_PUBLIC_APP_URL || request.url), 302);

  return new Response(comMetaPixel(renderLanding(landing.html, landing, undefined, utms), request), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation",
    },
  });
}
