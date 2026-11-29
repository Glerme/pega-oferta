// Sobe o Piloto Automatico junto com o servidor (npm run dev, npm start ou npm run tudo).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
