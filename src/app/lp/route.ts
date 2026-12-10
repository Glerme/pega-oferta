import { comMetaPixel, getLandingAtiva, renderLanding } from "@/lib/landing";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const landing = getLandingAtiva();
  if (!landing) return Response.redirect(new URL("/vitrine", process.env.NEXT_PUBLIC_APP_URL || request.url), 302);

  return new Response(comMetaPixel(renderLanding(landing.html, landing)), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation",
    },
  });
}
