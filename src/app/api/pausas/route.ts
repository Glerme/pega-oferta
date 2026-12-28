import { NextResponse } from "next/server";
import { canalValido, nomeDoCanal } from "@/lib/canais";
import { lerCorpo } from "@/lib/corpo";
import { oQueEstaSeguro, segurar, soltar } from "@/lib/pausas";

export const dynamic = "force-dynamic";

/** Segura ou solta um canal inteiro. O "segurar tudo" continua mandando por cima e so se solta em Sua IA. */
export async function POST(req: Request) {
  const b = await lerCorpo<{ canal?: string; segurar?: boolean }>(req, "canal");
  const canal = canalValido(b.canal);
  if (!canal || typeof b.segurar !== "boolean") return NextResponse.json({ erro: "Escolha o canal." }, { status: 400 });
  if (b.segurar) segurar(`canal:${canal}`, nomeDoCanal(canal), "");
  else soltar(`canal:${canal}`);
  const seguro = oQueEstaSeguro();
  return NextResponse.json({ ok: true, seguro: seguro.canais.has(canal), tudo: seguro.tudo });
}
