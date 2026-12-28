import { NextResponse } from "next/server";
import { buscarAgora } from "@/lib/coleta";

export const dynamic = "force-dynamic";

/** "Buscar novas": o resto sai sozinho, no relogio do servidor. */
export async function POST() {
  return NextResponse.json(await buscarAgora());
}
