"use client";

import { usePathname } from "next/navigation";
import { CenaDoLugar } from "@/components/galpao/cenario";
import { CENAS } from "@/components/galpao/cenas";
import { nomeDaTela } from "./telas";

/** Topo da tela: o lugar do galpao onde ela acontece. O funil, a IA e as conversas desenham o deles. */
export function BarraTopo() {
  const caminho = usePathname();
  return CENAS[caminho] ? <CenaDoLugar key={caminho} titulo={nomeDaTela(caminho)} {...CENAS[caminho]} /> : null;
}
