import type { NextConfig } from "next";

// O Next.js manda estatistica anonima de uso para a empresa dele. Aqui nao sai nada.
process.env.NEXT_TELEMETRY_DISABLED = "1";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Foto e video mandados pela tela Conversas passam pelo middleware
  experimental: { middlewareClientMaxBodySize: "30mb" },
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["node:sqlite"],
  // Telas unificadas ou reorganizadas na 2.0
  redirects: async () => [
    { source: "/funil", destination: "/ofertas", permanent: false },
    { source: "/fila", destination: "/whatsapp", permanent: false },
    { source: "/fila/redes", destination: "/redes/contas#regras", permanent: false },
    { source: "/redes/regras", destination: "/redes/contas#regras", permanent: false },
    { source: "/landing", destination: "/cascata", permanent: false },
    { source: "/pedagio", destination: "/ofertas", permanent: false },
  ],
};

export default nextConfig;
