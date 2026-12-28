import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** O vigia (scripts/tudo.mjs) pergunta aqui se o painel responde e se o banco abre. */
export async function GET() {
  getDb().prepare("SELECT 1").get();
  return new Response("ok");
}
