import { NextResponse } from "next/server";
import { getConfigOperacao, salvarConfigOperacao, type ConfigOperacao } from "@/lib/db";
import { ehMascara, mascararSegredo } from "@/lib/segredo-interno";

/** O token da Awin nunca volta inteiro para o navegador. */
function semSegredo(config: ConfigOperacao) {
  return { ...config, awin_api_token: mascararSegredo(config.awin_api_token) };
}

export async function GET() {
  return NextResponse.json({ config: semSegredo(getConfigOperacao()) });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as Partial<ConfigOperacao>;
  // Valor mascarado = o usuario nao mexeu no campo: mantem o token salvo
  if (ehMascara(body.awin_api_token)) delete body.awin_api_token;
  const config = salvarConfigOperacao(body);
  return NextResponse.json({ config: semSegredo(config) });
}
